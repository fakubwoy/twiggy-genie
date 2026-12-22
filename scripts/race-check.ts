import { config } from "dotenv";
import { eq, sql } from "drizzle-orm";
import { getDb } from "../src/db/client";
import { orders, users } from "../src/db/schema";
import { addToCart, getCart } from "../src/domain/cart";
import { placeOrder, previewOrder } from "../src/domain/checkout";
import { searchRestaurants } from "../src/domain/catalog";
import { createEvalUser } from "../src/domain/users";

config({ path: ".env.local" });

/**
 * Races real requests against a real Postgres. The unit tests use PGlite,
 * which has a single connection, so they cannot show what happens when two
 * transactions truly overlap. Run: npm run race:check
 */
async function main() {
  const db = getDb();
  const user = await createEvalUser(db, { diet: "veg", allergens: [], city: "Bengaluru", budget: null });
  const dish = (await searchRestaurants(db, user, { maxPrice: 150 })).restaurants[0].top_dishes[0];
  let failed = false;
  const check = (name: string, got: unknown, want: unknown) => {
    const ok = got === want;
    failed ||= !ok;
    console.log(`${ok ? "pass" : "FAIL"}  ${name}: ${got}${ok ? "" : `, expected ${want}`}`);
  };

  await addToCart(db, user, { dishId: dish.dish_id, quantity: 1, mode: "add", replaceCart: false });
  await Promise.all(Array.from({ length: 8 }, () => addToCart(db, user, { dishId: dish.dish_id, quantity: 1, mode: "add", replaceCart: false })));
  check("8 simultaneous adds on top of 1", (await getCart(db, user)).item_count, 9);

  const preview = await previewOrder(db, user);
  const attempts = await Promise.allSettled(
    Array.from({ length: 8 }, () => placeOrder(db, user, { confirmationId: preview.confirmation_id, confirmHighValue: true })),
  );
  check("8 simultaneous orders with one confirmation id", attempts.filter((a) => a.status === "fulfilled").length, 1);
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(orders).where(eq(orders.userId, user.id));
  check("orders in the database", n, 1);

  await db.delete(users).where(eq(users.id, user.id)); // cascades to the cart and the order
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
