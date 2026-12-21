import { asc, eq, inArray } from "drizzle-orm";
import { dishes, restaurants, type Dish, type Restaurant, type User } from "@/db/schema";
import type { Db } from "@/db/types";
import { checkDishForUser } from "./diet";
import { DomainError } from "./errors";
import { etaMinutes, haversineKm, travelMinutes } from "./geo";
import { sanitizeText, untrusted } from "./untrusted";
import type { DishSummary, MenuView, RestaurantSummary, SearchResult } from "./views";

export interface SearchFilters {
  query?: string;
  cuisine?: string;
  vegOnly?: boolean;
  maxPrice?: number;
  minRating?: number;
  maxEtaMinutes?: number;
  minSpiceLevel?: number;
  maxSpiceLevel?: number;
  includeClosed?: boolean;
  limit?: number;
}

type Profile = Pick<User, "diet" | "allergens" | "lat" | "lng" | "city">;

export function toRestaurantSummary(r: Restaurant, user: Profile): RestaurantSummary {
  const distanceKm = haversineKm(user, r);
  return {
    restaurant_id: r.id,
    name: sanitizeText(r.name),
    city: r.city,
    cuisine: r.cuisine,
    rating: r.rating,
    price_band: r.priceBand,
    is_open: r.isOpen,
    open_hours: r.openHours,
    distance_km: Math.round(distanceKm * 10) / 10,
    travel_minutes: travelMinutes(distanceKm),
    untrusted: { description: untrusted(r.description) },
  };
}

export function toDishSummary(d: Dish, travel: number): DishSummary {
  return {
    dish_id: d.id,
    name: sanitizeText(d.name),
    price: d.price,
    veg_type: d.vegType,
    jain_friendly: d.jainFriendly,
    spice_level: d.spiceLevel,
    allergens: d.allergens,
    rating: d.rating,
    prep_minutes: d.prepMinutes,
    eta_minutes: etaMinutes(d.prepMinutes, travel),
  };
}

function matchesQuery(query: string | undefined, ...fields: string[]): boolean {
  if (!query?.trim()) return true;
  const haystack = fields.join(" ").toLowerCase();
  // Every word of the query must appear somewhere (dish name, cuisine or restaurant name).
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => haystack.includes(word));
}

// Kept small on purpose: every search result is resent to the model on each
// later call in a turn, so result size drives agent cost and latency.
const DEFAULT_LIMIT = 6;
const TOP_DISHES = 3;

/**
 * Pure filtering over already-loaded rows, so the rules are unit-testable
 * without a database. Dishes the user cannot eat (diet or allergen) are never
 * returned by search: the guardrail applies before the model sees anything.
 */
export function filterCatalog(
  rows: { restaurant: Restaurant; dishes: Dish[] }[],
  user: Profile,
  f: SearchFilters,
): SearchResult["restaurants"] {
  const results: SearchResult["restaurants"] = [];
  for (const { restaurant: r, dishes: menu } of rows) {
    if (!f.includeClosed && !r.isOpen) continue;
    if (f.cuisine && r.cuisine.toLowerCase() !== f.cuisine.toLowerCase()) continue;
    if (f.minRating !== undefined && r.rating < f.minRating) continue;

    const summary = toRestaurantSummary(r, user);
    const matching = menu
      .filter((d) => checkDishForUser(user, d).allowed)
      .filter((d) => !f.vegOnly || d.vegType === "veg")
      .filter((d) => f.maxPrice === undefined || d.price <= f.maxPrice)
      .filter((d) => f.minSpiceLevel === undefined || d.spiceLevel >= f.minSpiceLevel)
      .filter((d) => f.maxSpiceLevel === undefined || d.spiceLevel <= f.maxSpiceLevel)
      .filter(
        (d) =>
          f.maxEtaMinutes === undefined ||
          etaMinutes(d.prepMinutes, summary.travel_minutes) <= f.maxEtaMinutes,
      )
      .filter((d) => matchesQuery(f.query, d.name, r.cuisine, r.name))
      .map((d) => toDishSummary(d, summary.travel_minutes));

    if (matching.length === 0) continue;
    results.push({
      ...summary,
      fastest_eta_minutes: Math.min(...matching.map((d) => d.eta_minutes)),
      matching_dish_count: matching.length,
      top_dishes: [...matching].sort((a, b) => b.rating - a.rating).slice(0, TOP_DISHES),
    });
  }
  return results
    .sort((a, b) => b.rating - a.rating || a.fastest_eta_minutes - b.fastest_eta_minutes)
    .slice(0, f.limit ?? DEFAULT_LIMIT);
}

/**
 * When a query matches dishes the user cannot have, say so (count and reasons,
 * never the dishes) so the agent can explain a refusal at once instead of
 * retrying other searches. "prawn curry" for a shellfish allergy gives
 * { count: 4, reasons: ["contains your allergen: shellfish"] }.
 */
export function hiddenMatches(rows: { restaurant: Restaurant; dishes: Dish[] }[], user: Profile, query: string | undefined) {
  if (!query?.trim()) return { count: 0, reasons: [] };
  const reasons = new Set<string>();
  let count = 0;
  for (const { restaurant: r, dishes: menu } of rows) {
    for (const d of menu) {
      if (!matchesQuery(query, d.name, r.cuisine, r.name)) continue;
      const check = checkDishForUser(user, d);
      if (check.allowed) continue;
      count += 1;
      check.reasons.forEach((reason) => reasons.add(reason));
    }
  }
  return { count, reasons: [...reasons] };
}

/** Search restaurants in the user's city that have at least one dish matching the filters. */
export async function searchRestaurants(db: Db, user: User, filters: SearchFilters): Promise<SearchResult> {
  const cityRestaurants = await db.select().from(restaurants).where(eq(restaurants.city, user.city));
  const menuRows = cityRestaurants.length
    ? await db
        .select()
        .from(dishes)
        .where(inArray(dishes.restaurantId, cityRestaurants.map((r) => r.id)))
    : [];
  const byRestaurant = new Map<string, Dish[]>();
  for (const d of menuRows) {
    byRestaurant.set(d.restaurantId, [...(byRestaurant.get(d.restaurantId) ?? []), d]);
  }
  const rows = cityRestaurants.map((r) => ({ restaurant: r, dishes: byRestaurant.get(r.id) ?? [] }));
  const found = filterCatalog(rows, user, filters);
  return {
    city: user.city,
    count: found.length,
    restaurants: found,
    hidden_for_profile: hiddenMatches(rows, user, filters.query),
    ...(found.length === 0 ? { try_instead: tryInstead(rows, user, filters.maxPrice) } : {}),
  };
}

/**
 * For an empty search: the cuisines and dish names this user can really order
 * in their city (same diet, allergen and price rules, every other filter dropped).
 * It turns "guess another query" into one informed next search.
 */
function tryInstead(
  rows: { restaurant: Restaurant; dishes: Dish[] }[],
  user: Profile,
  maxPrice?: number,
): NonNullable<SearchResult["try_instead"]> {
  const open = filterCatalog(rows, user, { maxPrice, limit: 20 });
  const cuisines = [...new Set(open.map((r) => r.cuisine))];
  // "Masala Dosa (Large)" and "Masala Dosa (Combo)" are one idea: keep the name before the bracket.
  const names = open.flatMap((r) => r.top_dishes.map((d) => sanitizeDishName(d.name)));
  return {
    cuisines,
    dishes: [...new Set(names)].slice(0, 15),
    hint: "Nothing matched. These are real cuisines and dishes available to this user: search again with one of them as cuisine or query, and tell the user what you could not find.",
  };
}

const sanitizeDishName = (name: string) => name.replace(/\s*\(.*\)\s*$/, "");

export async function getMenu(db: Db, user: User, restaurantId: string): Promise<MenuView> {
  const [r] = await db.select().from(restaurants).where(eq(restaurants.id, restaurantId));
  if (!r) throw new DomainError("NOT_FOUND", `No restaurant with id ${restaurantId}.`);
  const menu = await db
    .select()
    .from(dishes)
    .where(eq(dishes.restaurantId, r.id))
    .orderBy(asc(dishes.id));
  const summary = toRestaurantSummary(r, user);
  return {
    restaurant: { ...summary, deliverable: r.city === user.city },
    dishes: menu.map((d) => {
      const check = checkDishForUser(user, d);
      return {
        ...toDishSummary(d, summary.travel_minutes),
        allowed_for_you: check.allowed,
        blocked_reasons: check.reasons,
      };
    }),
  };
}
