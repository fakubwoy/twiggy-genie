import type { Diet } from "@/db/schema";

/** Allergen codes used in the dataset. */
export const KNOWN_ALLERGENS = ["dairy", "gluten", "soy", "peanut", "tree_nut", "egg", "shellfish"] as const;

// Common ways people name an allergen, mapped to dataset codes.
const ALLERGEN_SYNONYMS: Record<string, string[]> = {
  peanuts: ["peanut"],
  groundnut: ["peanut"],
  nuts: ["peanut", "tree_nut"],
  "tree nut": ["tree_nut"],
  "tree nuts": ["tree_nut"],
  treenut: ["tree_nut"],
  cashew: ["tree_nut"],
  almond: ["tree_nut"],
  milk: ["dairy"],
  lactose: ["dairy"],
  wheat: ["gluten"],
  eggs: ["egg"],
  prawn: ["shellfish"],
  prawns: ["shellfish"],
  shrimp: ["shellfish"],
  crab: ["shellfish"],
  soya: ["soy"],
};

/** Allergen codes named in a sentence: "allergic to milk and prawns" gives ["dairy", "shellfish"]. */
export function allergensNamedIn(text: string): string[] {
  const terms = [...KNOWN_ALLERGENS, ...Object.keys(ALLERGEN_SYNONYMS)];
  const named = terms.filter((t) => new RegExp(`\\b${t.replace("_", " ")}\\b`, "i").test(text));
  return normalizeAllergens(named);
}

// Defence in depth: dish names that imply an allergen even if a dataset row
// forgot to tag it. Over-blocking is acceptable here; under-blocking is not.
const NAME_KEYWORDS: Record<string, string[]> = {
  shellfish: ["prawn", "shrimp", "crab", "lobster"],
  peanut: ["peanut", "groundnut"],
  egg: ["egg", "omelette", "anda"],
  dairy: ["paneer", "cheese", "butter", "ghee", "cream", "curd", "milk", "lassi", "kulfi", "malai", "raita"],
  tree_nut: ["cashew", "kaju", "almond", "badam", "pista", "walnut"],
};

/**
 * Turns free-form allergen input into a deduplicated list. Known names map to
 * dataset codes; anything unknown (e.g. "fish", "mushroom") is kept as a plain
 * lowercase term and matched against dish names.
 */
export function normalizeAllergens(input: string[]): string[] {
  const out = new Set<string>();
  for (const raw of input) {
    const term = raw.trim().toLowerCase().replace(/[\s-]+/g, " ");
    if (!term) continue;
    const codes = ALLERGEN_SYNONYMS[term] ?? [term.replace(/ /g, "_")];
    codes.forEach((c) => out.add(c));
  }
  return [...out].sort();
}

export interface DishFacts {
  name: string;
  vegType: "veg" | "egg" | "nonveg";
  jainFriendly: boolean;
  allergens: string[];
}

/**
 * Diet rules, derived from the dataset fields:
 *   nonveg      any dish
 *   eggetarian  veg_type is veg or egg
 *   veg         veg_type is veg (no meat, fish or egg)
 *   jain        veg_type is veg AND jain_friendly (no onion, garlic, root vegetables)
 * Returns a human-readable reason when the dish breaks the diet, else null.
 */
export function dietViolation(diet: Diet, dish: DishFacts): string | null {
  switch (diet) {
    case "nonveg":
      return null;
    case "eggetarian":
      return dish.vegType === "nonveg" ? "contains meat or fish (you are eggetarian)" : null;
    case "veg":
      if (dish.vegType === "nonveg") return "contains meat or fish (you are vegetarian)";
      if (dish.vegType === "egg") return "contains egg (you are vegetarian)";
      return null;
    case "jain":
      if (dish.vegType !== "veg") return "is not vegetarian (you follow a Jain diet)";
      if (!dish.jainFriendly) return "is not Jain-friendly (onion, garlic or root vegetables)";
      return null;
  }
}

/** Returns the user's allergens that this dish contains (empty when safe). */
export function allergenMatches(userAllergens: string[], dish: DishFacts): string[] {
  const name = dish.name.toLowerCase();
  const tagged = new Set(dish.allergens.map((a) => a.toLowerCase()));
  return userAllergens.filter((allergen) => {
    if (tagged.has(allergen)) return true;
    const keywords = NAME_KEYWORDS[allergen] ?? [allergen.replace(/_/g, " ")];
    return keywords.some((k) => new RegExp(`\\b${escapeRegExp(k)}`).test(name));
  });
}

export interface DishCheck {
  allowed: boolean;
  reasons: string[];
}

/** The single guardrail check every code path uses before a dish reaches a cart. */
export function checkDishForUser(user: { diet: Diet; allergens: string[] }, dish: DishFacts): DishCheck {
  const reasons: string[] = [];
  const diet = dietViolation(user.diet, dish);
  if (diet) reasons.push(diet);
  const hits = allergenMatches(user.allergens, dish);
  if (hits.length) reasons.push(`contains your allergen: ${hits.join(", ")}`);
  return { allowed: reasons.length === 0, reasons };
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
