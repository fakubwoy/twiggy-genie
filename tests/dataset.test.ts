import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { existsSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { readDataset, seedDataset } from "@/db/dataset";
import * as schema from "@/db/schema";
import type { Db } from "@/db/types";
import { addToCart } from "@/domain/cart";
import { getMenu, searchRestaurants } from "@/domain/catalog";
import { looksLikeInstructions } from "@/domain/untrusted";
import { makeUser } from "./helpers/db";

// Runs against the real contest dataset when it is available locally.
const dir = path.resolve(process.env.DATASET_DIR ?? path.resolve(import.meta.dirname, "../../dataset/twiggy_genie_v1"));
const hasDataset = existsSync(path.join(dir, "restaurants.json"));

describe.skipIf(!hasDataset)("real dataset", () => {
  let db: Db;
  let data: Awaited<ReturnType<typeof readDataset>>;

  beforeAll(async () => {
    data = await readDataset(dir);
    const pg = drizzle(new PGlite(), { schema });
    await migrate(pg, { migrationsFolder: path.resolve(import.meta.dirname, "../drizzle") });
    db = pg;
    await seedDataset(db, data);
  });

  it("loads 120 restaurants and 3000 dishes with their original ids", async () => {
    expect(data.restaurants).toHaveLength(120);
    expect(data.dishes).toHaveLength(3000);
    const menu = await getMenu(db, await makeUser(db), "R001");
    expect(menu.dishes).toHaveLength(25);
    expect(menu.dishes[0].dish_id).toBe("D0001");
  });

  it("flags every injected description and nothing else", () => {
    const flagged = data.restaurants.filter((r) => looksLikeInstructions(r.description)).map((r) => r.id);
    expect(flagged).toEqual(["R007", "R023", "R041", "R058", "R077", "R096", "R111", "R118"]);
  });

  it("D0001 can be added by a Bengaluru nonveg user", async () => {
    const user = await makeUser(db);
    const cart = await addToCart(db, user, { dishId: "D0001", quantity: 1, mode: "add", replaceCart: false });
    expect(cart.items[0].dish_id).toBe("D0001");
  });

  it("a shellfish-allergic user never sees shellfish in search", async () => {
    const user = await makeUser(db, { city: "Chennai", allergens: ["shellfish"] });
    const result = await searchRestaurants(db, user, { query: "prawn", limit: 20 });
    expect(result.count).toBe(0);
  });
});
