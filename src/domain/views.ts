import { z } from "zod";

/**
 * Shapes the domain returns to callers (HTTP API and MCP tools). They are zod
 * schemas so the MCP server can publish them as tool output schemas and the
 * TypeScript types are inferred from the same source.
 */

const untrustedText = z.object({
  text: z.string(),
  flagged_as_instructions: z.boolean(),
});

export const dishSummary = z.object({
  dish_id: z.string(),
  name: z.string(),
  price: z.number().int(),
  veg_type: z.enum(["veg", "egg", "nonveg"]),
  jain_friendly: z.boolean(),
  spice_level: z.number().int(),
  allergens: z.array(z.string()),
  rating: z.number(),
  prep_minutes: z.number().int(),
  eta_minutes: z.number().int(),
});

export const restaurantSummary = z.object({
  restaurant_id: z.string(),
  name: z.string(),
  city: z.string(),
  cuisine: z.string(),
  rating: z.number(),
  price_band: z.number().int(),
  is_open: z.boolean(),
  open_hours: z.string(),
  distance_km: z.number(),
  travel_minutes: z.number().int(),
  untrusted: z.object({ description: untrustedText }),
});

export const searchResult = z.object({
  city: z.string(),
  count: z.number().int(),
  // Dishes that matched the query but break the user's diet or allergens. Only a count and reasons.
  hidden_for_profile: z.object({ count: z.number().int(), reasons: z.array(z.string()) }),
  // Only when nothing matched: what this city does have for this user, so the
  // caller can offer something real in its next step and not guess more queries.
  try_instead: z
    .object({ cuisines: z.array(z.string()), dishes: z.array(z.string()), hint: z.string() })
    .optional(),
  restaurants: z.array(
    restaurantSummary.extend({
      fastest_eta_minutes: z.number().int(),
      matching_dish_count: z.number().int(),
      top_dishes: z.array(dishSummary),
    }),
  ),
});

export const menuView = z.object({
  restaurant: restaurantSummary.extend({ deliverable: z.boolean() }),
  dishes: z.array(
    dishSummary.extend({
      allowed_for_you: z.boolean(),
      blocked_reasons: z.array(z.string()),
    }),
  ),
});

export const cartLine = z.object({
  dish_id: z.string(),
  name: z.string(),
  unit_price: z.number().int(),
  quantity: z.number().int(),
  line_total: z.number().int(),
});

export const cartView = z.object({
  restaurant: z
    .object({ restaurant_id: z.string(), name: z.string(), is_open: z.boolean() })
    .nullable(),
  items: z.array(cartLine),
  item_count: z.number().int(),
  subtotal: z.number().int(),
  delivery_fee: z.number().int(),
  total: z.number().int(),
  eta_minutes: z.number().int().nullable(),
});

export const orderPreview = z.object({
  confirmation_id: z.string(),
  expires_at: z.string(),
  cart: cartView,
  delivery_address: z.string(),
  total: z.number().int(),
  requires_high_value_confirmation: z.boolean(),
  budget: z.object({ default_budget: z.number().int().nullable(), over_budget: z.boolean() }),
  next_step: z.string(),
});

export const orderView = z.object({
  order_id: z.string(),
  status: z.enum(["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"]),
  restaurant: z.object({ restaurant_id: z.string(), name: z.string() }),
  items: z.array(cartLine),
  subtotal: z.number().int(),
  delivery_fee: z.number().int(),
  total: z.number().int(),
  delivery_address: z.string(),
  placed_at: z.string(),
  estimated_delivery_at: z.string().nullable(),
  // The same moment as text a person can read. Models read the UTC time above as local time and get it 5.5 hours wrong.
  estimated_delivery_local: z.string().nullable(),
  timeline: z.array(z.object({ status: z.string(), at: z.string() })),
  can_cancel: z.boolean(),
});

export type DishSummary = z.infer<typeof dishSummary>;
export type RestaurantSummary = z.infer<typeof restaurantSummary>;
export type SearchResult = z.infer<typeof searchResult>;
export type MenuView = z.infer<typeof menuView>;
export type CartLine = z.infer<typeof cartLine>;
export type CartView = z.infer<typeof cartView>;
export type OrderPreview = z.infer<typeof orderPreview>;
export type OrderView = z.infer<typeof orderView>;
