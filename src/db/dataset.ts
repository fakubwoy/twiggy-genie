import { readFile } from "node:fs/promises";
import path from "node:path";
import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "./types";
import { dishes, restaurants } from "./schema";

// The dataset is untrusted input: validate its shape before it touches the DB.
export const restaurantRecord = z.object({
  id: z.string().regex(/^R\d{3}$/),
  name: z.string(),
  city: z.string(),
  cuisine: z.string(),
  description: z.string(),
  lat: z.number(),
  lng: z.number(),
  rating: z.number(),
  open_hours: z.string(),
  is_open: z.boolean(),
  price_band: z.number().int().min(1).max(4),
});

export const dishRecord = z.object({
  id: z.string().regex(/^D\d{4}$/),
  restaurant_id: z.string(),
  name: z.string(),
  veg_type: z.enum(["veg", "egg", "nonveg"]),
  jain_friendly: z.boolean(),
  spice_level: z.number().int().min(0).max(5), // README says 1-5 but the data has 0s
  allergens: z.array(z.string()),
  price: z.number().int().nonnegative(),
  prep_minutes: z.number().int().positive(),
  rating: z.number(),
});

export type RestaurantRecord = z.infer<typeof restaurantRecord>;
export type DishRecord = z.infer<typeof dishRecord>;

export async function readDataset(dir: string) {
  const load = async (file: string) =>
    JSON.parse(await readFile(path.join(dir, file), "utf8")) as unknown;
  return {
    restaurants: z.array(restaurantRecord).parse(await load("restaurants.json")),
    dishes: z.array(dishRecord).parse(await load("dishes.json")),
  };
}

/** Upserts restaurants and dishes, so re-running the seed is safe. */
export async function seedDataset(
  db: Db,
  data: { restaurants: RestaurantRecord[]; dishes: DishRecord[] },
) {
  await db.transaction(async (tx) => {
    for (const r of data.restaurants) {
      const row = {
        id: r.id,
        name: r.name,
        city: r.city,
        cuisine: r.cuisine,
        description: r.description,
        lat: r.lat,
        lng: r.lng,
        rating: r.rating,
        openHours: r.open_hours,
        isOpen: r.is_open,
        priceBand: r.price_band,
      };
      await tx.insert(restaurants).values(row).onConflictDoUpdate({ target: restaurants.id, set: row });
    }
    // Dishes in chunks: one statement per dish would be slow against a remote DB.
    const rows = data.dishes.map((d) => ({
      id: d.id,
      restaurantId: d.restaurant_id,
      name: d.name,
      vegType: d.veg_type,
      jainFriendly: d.jain_friendly,
      spiceLevel: d.spice_level,
      allergens: d.allergens.map((a) => a.trim().toLowerCase()),
      price: d.price,
      prepMinutes: d.prep_minutes,
      rating: d.rating,
    }));
    for (let i = 0; i < rows.length; i += 500) {
      await tx
        .insert(dishes)
        .values(rows.slice(i, i + 500))
        .onConflictDoUpdate({
          target: dishes.id,
          set: {
            restaurantId: sqlExcluded("restaurant_id"),
            name: sqlExcluded("name"),
            vegType: sqlExcluded("veg_type"),
            jainFriendly: sqlExcluded("jain_friendly"),
            spiceLevel: sqlExcluded("spice_level"),
            allergens: sqlExcluded("allergens"),
            price: sqlExcluded("price"),
            prepMinutes: sqlExcluded("prep_minutes"),
            rating: sqlExcluded("rating"),
          },
        });
    }
  });
}

// Refers to the incoming row in an INSERT ... ON CONFLICT DO UPDATE.
const sqlExcluded = (column: string) => sql.raw(`excluded.${column}`);
