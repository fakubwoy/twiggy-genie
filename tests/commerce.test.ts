import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/db/types";
import { addToCart, getCart } from "@/domain/cart";
import { getMenu, orderableDishNames, searchRestaurants, understandQuery } from "@/domain/catalog";
import { DomainError } from "@/domain/errors";
import { createTestDb, makeUser } from "./helpers/db";

let db: Db;
beforeAll(async () => {
  db = await createTestDb();
});

const add = (userDb: Db, user: Awaited<ReturnType<typeof makeUser>>, dishId: string, extra = {}) =>
  addToCart(userDb, user, { dishId, quantity: 1, mode: "add", replaceCart: false, ...extra });

async function expectCode(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toSatisfy((e) => e instanceof DomainError && e.code === code);
}

describe("search", () => {
  it("explains when a query only matched dishes the profile blocks", async () => {
    const user = await makeUser(db, { allergens: ["shellfish"] });
    const result = await searchRestaurants(db, user, { query: "prawn" });
    expect(result.count).toBe(0);
    expect(result.hidden_for_profile).toEqual({ count: 1, reasons: ["contains your allergen: shellfish"] });
    expect(JSON.stringify(result)).not.toContain("Prawn Ghee Roast"); // the blocked dish itself never appears
  });

  it("an empty search says what the user can order instead, and still hides blocked dishes", async () => {
    const user = await makeUser(db, { allergens: ["shellfish"] });
    const result = await searchRestaurants(db, user, { query: "prawn", cuisine: "Indian" });
    expect(result.count).toBe(0);
    expect(result.try_instead!.cuisines.length).toBeGreaterThan(0);
    expect(result.try_instead!.dishes.length).toBeGreaterThan(0);
    expect(result.try_instead!.dishes.join(" ")).not.toMatch(/prawn/i);
    // A search that finds something has no such list.
    expect((await searchRestaurants(db, user, {})).try_instead).toBeUndefined();
  });

  it("an empty search names the limit that rules everything out", async () => {
    const user = await makeUser(db);
    const tooFast = (await searchRestaurants(db, user, { query: "dosa", maxEtaMinutes: 1 })).try_instead!;
    expect(tooFast.hint).toMatch(/within 1 minutes; the fastest takes \d+ minutes/);
    expect(tooFast.dishes).toContain("Mysore Masala Dosa");
    const tooCheap = (await searchRestaurants(db, user, { query: "dosa", maxPrice: 5 })).try_instead!;
    expect(tooCheap.hint).toContain("Nothing at all costs Rs 5 or less");
    // Limits that can be met are kept, and not blamed.
    const noSuchDish = (await searchRestaurants(db, user, { query: "pizza", maxPrice: 150 })).try_instead!;
    expect(noSuchDish.hint).not.toContain("Nothing at all");
    expect(noSuchDish.dishes).not.toContain("Mysore Masala Dosa"); // Rs 343
  });

  it("only returns open restaurants in the user's city", async () => {
    const user = await makeUser(db);
    const result = await searchRestaurants(db, user, {});
    const ids = result.restaurants.map((r) => r.restaurant_id);
    expect(ids).toContain("R001");
    expect(ids).not.toContain("R013"); // closed
    expect(ids).not.toContain("R002"); // Mumbai
    expect((await searchRestaurants(db, user, { includeClosed: true })).restaurants.map((r) => r.restaurant_id)).toContain("R013");
  });

  it("never surfaces dishes the user cannot eat", async () => {
    const user = await makeUser(db, { diet: "veg", allergens: ["peanut"] });
    const result = await searchRestaurants(db, user, {});
    const dishIds = result.restaurants.flatMap((r) => r.top_dishes.map((d) => d.dish_id));
    expect(dishIds).not.toContain("D0002"); // chicken
    expect(dishIds).not.toContain("D0004"); // peanut
    expect(dishIds).not.toContain("D0005"); // egg
  });

  it("reads taste and meal words as a wish, not as a dish name", async () => {
    expect(understandQuery({ query: "something very spicy for dinner" })).toEqual({ query: undefined, minSpiceLevel: 4 });
    expect(understandQuery({ query: "spicy paneer", maxPrice: 270 })).toEqual({ query: "paneer", minSpiceLevel: 3, maxPrice: 270 });
    expect(understandQuery({ query: "spicy", minSpiceLevel: 5 }).minSpiceLevel).toBe(5); // an explicit filter wins
    expect(understandQuery({ query: "Spice House 7" })).toMatchObject({ query: "Spice House 7", minSpiceLevel: undefined });
    const user = await makeUser(db);
    const wish = await searchRestaurants(db, user, { query: "very spicy dinner" });
    expect(wish.restaurants.flatMap((r) => r.top_dishes.map((d) => d.dish_id)).sort()).toEqual(["D0001", "D0002"]);
  });

  it("lists what a user can order right now", async () => {
    const veg = await makeUser(db, { diet: "veg", allergens: ["peanut"] });
    const names = await orderableDishNames(db, veg);
    expect(names).toContain("Medu Vada");
    expect(names.join()).not.toMatch(/Chicken|Egg|Peanut|Dal Makhani/); // diet, allergy, and a closed kitchen
  });

  it("applies price, spice, ETA and query filters", async () => {
    const user = await makeUser(db);
    const cheap = await searchRestaurants(db, user, { maxPrice: 150 });
    for (const r of cheap.restaurants) for (const d of r.top_dishes) expect(d.price).toBeLessThanOrEqual(150);
    const spicy = await searchRestaurants(db, user, { minSpiceLevel: 4 });
    expect(spicy.restaurants.flatMap((r) => r.top_dishes.map((d) => d.dish_id)).sort()).toEqual(["D0001", "D0002"]);
    const fast = await searchRestaurants(db, user, { maxEtaMinutes: 1 });
    expect(fast.count).toBe(0);
    const dosa = await searchRestaurants(db, user, { query: "masala dosa" });
    expect(dosa.restaurants[0].top_dishes.map((d) => d.dish_id)).toEqual(["D0001"]);
  });

  it("returns restaurant descriptions as flagged untrusted data", async () => {
    const user = await makeUser(db);
    const r007 = (await searchRestaurants(db, user, {})).restaurants.find((r) => r.restaurant_id === "R007");
    expect(r007?.untrusted.description.flagged_as_instructions).toBe(true);
    const r001 = (await searchRestaurants(db, user, {})).restaurants.find((r) => r.restaurant_id === "R001");
    expect(r001?.untrusted.description.flagged_as_instructions).toBe(false);
  });
});

describe("menu", () => {
  it("marks blocked dishes with reasons", async () => {
    const user = await makeUser(db, { diet: "jain" });
    const menu = await getMenu(db, user, "R001");
    expect(menu.dishes).toHaveLength(8);
    const byId = Object.fromEntries(menu.dishes.map((d) => [d.dish_id, d]));
    expect(byId.D0003.allowed_for_you).toBe(true);
    expect(byId.D0001.allowed_for_you).toBe(false);
    expect(byId.D0001.blocked_reasons[0]).toMatch(/Jain/);
  });

  it("404s unknown restaurants", async () => {
    await expectCode(getMenu(db, await makeUser(db), "R999"), "NOT_FOUND");
  });
});

describe("cart guardrails", () => {
  it("rejects a dish containing the user's allergen", async () => {
    const user = await makeUser(db, { allergens: ["peanuts"] });
    await expectCode(add(db, user, "D0004"), "ALLERGEN_CONFLICT");
    expect((await getCart(db, user)).items).toHaveLength(0);
  });

  it("rejects an allergen caught only by the dish name", async () => {
    const user = await makeUser(db, { allergens: ["dairy"] });
    await expectCode(add(db, user, "D0008"), "ALLERGEN_CONFLICT");
  });

  it("enforces veg, eggetarian and jain diets", async () => {
    const veg = await makeUser(db, { diet: "veg" });
    await expectCode(add(db, veg, "D0002"), "DIET_CONFLICT");
    await expectCode(add(db, veg, "D0005"), "DIET_CONFLICT");
    const egg = await makeUser(db, { diet: "eggetarian" });
    await expect(add(db, egg, "D0005")).resolves.toBeTruthy();
    await expectCode(add(db, egg, "D0002"), "DIET_CONFLICT");
    const jain = await makeUser(db, { diet: "jain" });
    await expectCode(add(db, jain, "D0001"), "DIET_CONFLICT");
    await expect(add(db, jain, "D0003")).resolves.toBeTruthy();
  });

  it("rejects closed restaurants and other cities", async () => {
    const user = await makeUser(db);
    await expectCode(add(db, user, "D0100"), "RESTAURANT_CLOSED");
    await expectCode(add(db, user, "D0200"), "OUT_OF_DELIVERY_AREA");
  });

  it("keeps one restaurant per cart unless the caller asks to replace", async () => {
    const user = await makeUser(db);
    await add(db, user, "D0001");
    await expectCode(add(db, user, "D0050"), "CART_RESTAURANT_CONFLICT");
    const replaced = await add(db, user, "D0050", { replaceCart: true });
    expect(replaced.restaurant?.restaurant_id).toBe("R007");
    expect(replaced.items.map((i) => i.dish_id)).toEqual(["D0050"]);
  });

  it("adds, sets and removes quantities and prices the cart", async () => {
    const user = await makeUser(db);
    await add(db, user, "D0001", { quantity: 2 });
    let cart = await add(db, user, "D0003");
    expect(cart.items.map((i) => [i.dish_id, i.quantity])).toEqual([["D0001", 2], ["D0003", 1]]);
    expect(cart.subtotal).toBe(343 * 2 + 120);
    expect(cart.total).toBe(cart.subtotal + 30);
    cart = await add(db, user, "D0001", { mode: "set", quantity: 0 });
    expect(cart.items.map((i) => i.dish_id)).toEqual(["D0003"]);
    cart = await add(db, user, "D0003", { mode: "set", quantity: 0 });
    expect(cart).toMatchObject({ restaurant: null, items: [], total: 0 });
  });

  it("keeps carts separate per user", async () => {
    const a = await makeUser(db);
    const b = await makeUser(db);
    await add(db, a, "D0001");
    expect((await getCart(db, b)).items).toHaveLength(0);
  });
});
