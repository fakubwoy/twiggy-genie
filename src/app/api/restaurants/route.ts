import { getDb } from "@/db/client";
import { searchRestaurants } from "@/domain/catalog";
import { searchInput, toSearchFilters } from "@/domain/inputs";
import { json, requireUser, route } from "@/lib/http";

const NUMBER_PARAMS = new Set(["max_price", "min_rating", "max_eta_minutes", "min_spice_level", "max_spice_level", "limit"]);
const BOOLEAN_PARAMS = new Set(["veg_only", "include_closed"]);

// GET /api/restaurants?query=dosa&max_price=300&max_eta_minutes=40
export const GET = route(async (request: Request) => {
  const user = await requireUser(request);
  const params: Record<string, unknown> = {};
  for (const [key, value] of new URL(request.url).searchParams) {
    params[key] = NUMBER_PARAMS.has(key) ? Number(value) : BOOLEAN_PARAMS.has(key) ? value === "true" : value;
  }
  const filters = toSearchFilters(searchInput.parse(params));
  return json(await searchRestaurants(getDb(), user, filters));
});
