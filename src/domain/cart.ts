import { createHash } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import { cartItems, carts, dishes, restaurants, type Dish, type Restaurant, type User } from "@/db/schema";
import type { Db } from "@/db/types";
import { checkDishForUser } from "./diet";
import { DomainError } from "./errors";
import { etaMinutes, haversineKm, travelMinutes } from "./geo";
import { sanitizeText } from "./untrusted";
import type { CartView } from "./views";

export const DELIVERY_FEE = 30;
export const MAX_QUANTITY_PER_DISH = 20;

/**
 * Guardrail: throws unless this user may order this dish right now.
 * Called on add_to_cart AND again at preview and place time, because the
 * profile or the restaurant's open flag can change in between.
 */
export function assertOrderable(user: User, dish: Dish, restaurant: Restaurant): void {
  if (!restaurant.isOpen) {
    throw new DomainError("RESTAURANT_CLOSED", `${sanitizeText(restaurant.name)} is closed and cannot take orders right now.`);
  }
  if (restaurant.city !== user.city) {
    throw new DomainError(
      "OUT_OF_DELIVERY_AREA",
      `${sanitizeText(restaurant.name)} is in ${restaurant.city}; your delivery address is in ${user.city}.`,
    );
  }
  const check = checkDishForUser(user, dish);
  if (!check.allowed) {
    const dietReasons = check.reasons.filter((r) => !r.startsWith("contains your allergen"));
    throw new DomainError(
      dietReasons.length === check.reasons.length ? "DIET_CONFLICT" : "ALLERGEN_CONFLICT",
      `${sanitizeText(dish.name)} ${check.reasons.join(" and ")}, so it cannot be added.`,
      { dish_id: dish.id, reasons: check.reasons },
    );
  }
}

export interface LoadedCart {
  cartId: string | null;
  restaurant: Restaurant | null;
  lines: { dish: Dish; quantity: number }[];
}

/**
 * With lock: true (inside a transaction) the cart row stays locked until the
 * transaction ends, so two changes to one cart run one after the other. Without
 * it, two "add one more" requests could both read 1 and both write 2.
 */
export async function loadCart(db: Db, userId: string, { lock = false } = {}): Promise<LoadedCart> {
  const query = db.select().from(carts).where(eq(carts.userId, userId));
  const [cart] = await (lock ? query.for("update") : query);
  if (!cart) return { cartId: null, restaurant: null, lines: [] };
  const rows = await db
    .select({ dish: dishes, quantity: cartItems.quantity })
    .from(cartItems)
    .innerJoin(dishes, eq(cartItems.dishId, dishes.id))
    .where(eq(cartItems.cartId, cart.id))
    .orderBy(asc(dishes.id));
  const [restaurant] = cart.restaurantId
    ? await db.select().from(restaurants).where(eq(restaurants.id, cart.restaurantId))
    : [];
  return { cartId: cart.id, restaurant: rows.length ? (restaurant ?? null) : null, lines: rows };
}

export function priceCart(cart: LoadedCart) {
  const subtotal = cart.lines.reduce((sum, l) => sum + l.dish.price * l.quantity, 0);
  const deliveryFee = cart.lines.length ? DELIVERY_FEE : 0;
  return { subtotal, deliveryFee, total: subtotal + deliveryFee };
}

export function toCartView(cart: LoadedCart, user: User): CartView {
  const { subtotal, deliveryFee, total } = priceCart(cart);
  const travel = cart.restaurant ? travelMinutes(haversineKm(user, cart.restaurant)) : null;
  const slowestPrep = Math.max(0, ...cart.lines.map((l) => l.dish.prepMinutes));
  return {
    restaurant: cart.restaurant
      ? { restaurant_id: cart.restaurant.id, name: sanitizeText(cart.restaurant.name), is_open: cart.restaurant.isOpen }
      : null,
    items: cart.lines.map((l) => ({
      dish_id: l.dish.id,
      name: sanitizeText(l.dish.name),
      unit_price: l.dish.price,
      quantity: l.quantity,
      line_total: l.dish.price * l.quantity,
    })),
    item_count: cart.lines.reduce((n, l) => n + l.quantity, 0),
    subtotal,
    delivery_fee: deliveryFee,
    total,
    eta_minutes: travel === null || !cart.lines.length ? null : etaMinutes(slowestPrep, travel),
  };
}

/**
 * Fingerprint of everything an order confirmation promises: restaurant,
 * items, quantities, prices and the delivery address. If any of these change
 * after preview_order, the confirmation id no longer matches.
 */
export function cartHash(cart: LoadedCart, deliveryAddress: string): string {
  const canonical = JSON.stringify({
    restaurant: cart.restaurant?.id ?? null,
    items: cart.lines.map((l) => [l.dish.id, l.quantity, l.dish.price]).sort(),
    address: deliveryAddress,
  });
  return createHash("sha256").update(canonical).digest("hex");
}

export async function getCart(db: Db, user: User): Promise<CartView> {
  return toCartView(await loadCart(db, user.id), user);
}

export interface AddToCartInput {
  dishId: string;
  quantity: number;
  /** "add" increases the quantity; "set" replaces it (0 removes the dish). */
  mode: "add" | "set";
  /** Empty a cart that holds another restaurant's dishes before adding. */
  replaceCart: boolean;
}

export async function addToCart(db: Db, user: User, input: AddToCartInput): Promise<CartView> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ dish: dishes, restaurant: restaurants })
      .from(dishes)
      .innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id))
      .where(eq(dishes.id, input.dishId));
    if (!row) throw new DomainError("NOT_FOUND", `No dish with id ${input.dishId}.`);

    await tx.insert(carts).values({ userId: user.id }).onConflictDoNothing();
    const current = await loadCart(tx, user.id, { lock: true });
    const cartId = current.cartId!;
    const existing = current.lines.find((l) => l.dish.id === row.dish.id)?.quantity ?? 0;
    const next = Math.min(
      MAX_QUANTITY_PER_DISH,
      input.mode === "add" ? existing + input.quantity : input.quantity,
    );

    if (next > 0) {
      // Guardrails run on every increase; removing a dish is always allowed.
      assertOrderable(user, row.dish, row.restaurant);
      if (current.restaurant && current.restaurant.id !== row.restaurant.id) {
        if (!input.replaceCart) {
          throw new DomainError(
            "CART_RESTAURANT_CONFLICT",
            `Your cart has items from ${sanitizeText(current.restaurant.name)}. A cart can only hold one restaurant; ask the user before replacing it.`,
            { cart_restaurant_id: current.restaurant.id },
          );
        }
        await tx.delete(cartItems).where(eq(cartItems.cartId, cartId));
      }
      await tx
        .insert(cartItems)
        .values({ cartId, dishId: row.dish.id, quantity: next })
        .onConflictDoUpdate({ target: [cartItems.cartId, cartItems.dishId], set: { quantity: next } });
      await tx
        .update(carts)
        .set({ restaurantId: row.restaurant.id, updatedAt: new Date() })
        .where(eq(carts.id, cartId));
    } else {
      await tx.delete(cartItems).where(and(eq(cartItems.cartId, cartId), eq(cartItems.dishId, row.dish.id)));
      await tx.update(carts).set({ updatedAt: new Date() }).where(eq(carts.id, cartId));
    }
    return toCartView(await loadCart(tx, user.id), user);
  });
}

export async function clearCart(db: Db, cartId: string): Promise<void> {
  await db.delete(cartItems).where(eq(cartItems.cartId, cartId));
  await db.update(carts).set({ restaurantId: null, party: [], updatedAt: new Date() }).where(eq(carts.id, cartId));
}
