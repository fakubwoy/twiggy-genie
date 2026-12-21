import { z } from "zod";
import type { AddToCartInput } from "./cart";
import type { SearchFilters } from "./catalog";
import type { PlaceOrderInput } from "./checkout";

/**
 * Input schemas shared by the HTTP API and the MCP tools (snake_case, as the
 * model sees them), plus mappers to the domain's camelCase inputs.
 */

export const searchInput = z.object({
  query: z.string().max(100).optional().describe("Words that must appear in a dish name, cuisine or restaurant name, e.g. 'biryani'. Not for diet or allergy words: those filters are applied automatically."),
  cuisine: z.string().max(40).optional().describe("Exact cuisine. One of: South Indian, North Indian, Chinese, Street Food, Healthy, Seafood, Biryani, Desserts. There is no cuisine called 'Indian'"),
  veg_only: z.boolean().optional().describe("Only pure-veg dishes (the user's own diet is always enforced anyway)"),
  max_price: z.number().int().positive().optional().describe("Maximum price of a single dish in rupees"),
  min_rating: z.number().min(0).max(5).optional().describe("Minimum restaurant rating. Set only if the user asks for a rating"),
  max_eta_minutes: z.number().int().positive().optional().describe("Maximum delivery time: prep + travel, in minutes. Set only if the user gives a time limit (\"in 30 minutes\"); many deliveries take over an hour"),
  min_spice_level: z.number().int().min(0).max(5).optional(),
  max_spice_level: z.number().int().min(0).max(5).optional(),
  include_closed: z.boolean().optional().describe("Also list closed restaurants (they cannot take orders)"),
  limit: z.number().int().min(1).max(20).optional(),
});

export const restaurantIdInput = z.object({
  restaurant_id: z.string().regex(/^R\d{3}$/, "Restaurant ids look like R001").describe("Restaurant id, e.g. R001"),
});

export const addToCartInput = z.object({
  dish_id: z.string().regex(/^D\d{4}$/, "Dish ids look like D0001").describe("Dish id, e.g. D0001"),
  quantity: z.number().int().min(0).max(20).default(1),
  mode: z.enum(["add", "set"]).default("add").describe("'add' increases the quantity; 'set' replaces it, and 0 removes the dish"),
  replace_cart: z
    .boolean()
    .default(false)
    .describe("Empty a cart holding another restaurant's dishes first. Only after the user agrees."),
});

export const placeOrderInput = z.object({
  confirmation_id: z.string().max(100).describe("The confirmation_id returned by preview_order"),
  confirm_high_value: z
    .boolean()
    .default(false)
    .describe("Required true for totals above Rs 2000, only after the user re-confirmed the amount"),
});

export const trackOrderInput = z.object({
  order_id: z.string().max(100).optional().describe("Order id; omit to track the latest order"),
});

export const cancelOrderInput = z.object({
  order_id: z.string().max(100),
});

export function toSearchFilters(i: z.infer<typeof searchInput>): SearchFilters {
  return {
    query: i.query,
    cuisine: i.cuisine,
    vegOnly: i.veg_only,
    maxPrice: i.max_price,
    minRating: i.min_rating,
    maxEtaMinutes: i.max_eta_minutes,
    minSpiceLevel: i.min_spice_level,
    maxSpiceLevel: i.max_spice_level,
    includeClosed: i.include_closed,
    limit: i.limit,
  };
}

export function toAddToCart(i: z.infer<typeof addToCartInput>): AddToCartInput {
  return { dishId: i.dish_id, quantity: i.quantity, mode: i.mode, replaceCart: i.replace_cart };
}

export function toPlaceOrder(i: z.infer<typeof placeOrderInput>): PlaceOrderInput {
  return { confirmationId: i.confirmation_id, confirmHighValue: i.confirm_high_value };
}
