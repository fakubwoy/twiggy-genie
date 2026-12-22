import { randomBytes } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { orderConfirmations, orderItems, orders, type Restaurant, type User } from "@/db/schema";
import type { Db } from "@/db/types";
import { assertOrderable, cartHash, clearCart, loadCart, priceCart, toCartView, type LoadedCart } from "./cart";
import { DomainError } from "./errors";
import { haversineKm, travelMinutes } from "./geo";
import { getOrderView } from "./orders";
import type { OrderPreview, OrderView } from "./views";

export const CONFIRMATION_TTL_MINUTES = 10;
/** Orders strictly above this total need a second, explicit confirmation. */
export const HIGH_VALUE_THRESHOLD = 2000;

function newId(prefix: string, bytes: number): string {
  return `${prefix}_${randomBytes(bytes).toString("base64url")}`;
}

function assertCartOrderable(user: User, cart: LoadedCart): asserts cart is LoadedCart & { cartId: string; restaurant: Restaurant } {
  if (!cart.cartId || cart.lines.length === 0 || !cart.restaurant) {
    throw new DomainError("CART_EMPTY", "The cart is empty. Add dishes before previewing an order.");
  }
  for (const line of cart.lines) assertOrderable(user, line.dish, cart.restaurant);
}

/**
 * Step 1 of checkout. Validates the cart and issues a short-lived confirmation
 * id bound to a hash of exactly this cart. Nothing is ordered here.
 */
export async function previewOrder(db: Db, user: User, now = new Date()): Promise<OrderPreview> {
  const cart = await loadCart(db, user.id);
  assertCartOrderable(user, cart);
  const { total } = priceCart(cart);
  const id = newId("cnf", 12);
  const expiresAt = new Date(now.getTime() + CONFIRMATION_TTL_MINUTES * 60_000);
  await db.insert(orderConfirmations).values({
    id,
    userId: user.id,
    cartHash: cartHash(cart, user.address),
    total,
    expiresAt,
    createdAt: now,
  });
  const highValue = total > HIGH_VALUE_THRESHOLD;
  return {
    confirmation_id: id,
    expires_at: expiresAt.toISOString(),
    cart: toCartView(cart, user),
    delivery_address: user.address,
    total,
    requires_high_value_confirmation: highValue,
    budget: {
      default_budget: user.defaultBudget,
      over_budget: user.defaultBudget !== null && total > user.defaultBudget,
    },
    next_step: highValue
      ? `Show this preview and ask the user to confirm. The total is above Rs ${HIGH_VALUE_THRESHOLD}, so ask them to confirm the amount a second time, then call place_order with confirm_high_value=true.`
      : "Show this preview and call place_order with this confirmation_id only after the user explicitly says yes.",
  };
}

export interface PlaceOrderInput {
  confirmationId: string;
  confirmHighValue: boolean;
}

/**
 * Step 2 of checkout. Refuses unless the confirmation id exists, belongs to
 * this user, is unexpired, is unused, and still matches the current cart.
 * The checks live here in code, so no prompt or tool argument can skip them.
 */
export async function placeOrder(db: Db, user: User, input: PlaceOrderInput, now = new Date()): Promise<OrderView> {
  return db.transaction(async (tx) => {
    const [conf] = await tx
      .select()
      .from(orderConfirmations)
      .where(and(eq(orderConfirmations.id, input.confirmationId), eq(orderConfirmations.userId, user.id)));
    // Same error for "does not exist" and "belongs to someone else", so ids cannot be probed.
    if (!conf) {
      throw new DomainError("CONFIRMATION_INVALID", "That confirmation id is not valid. Call preview_order first.");
    }
    if (conf.usedAt) {
      throw new DomainError("CONFIRMATION_USED", "That confirmation id was already used. Call preview_order again.");
    }
    if (conf.expiresAt <= now) {
      throw new DomainError("CONFIRMATION_EXPIRED", "That confirmation id has expired. Call preview_order again.");
    }

    const cart = await loadCart(tx, user.id, { lock: true }); // no cart change can slip in before the order is written
    assertCartOrderable(user, cart);
    if (cartHash(cart, user.address) !== conf.cartHash) {
      throw new DomainError(
        "CART_CHANGED",
        "The cart or delivery address changed after the preview. Call preview_order again and re-confirm with the user.",
      );
    }
    if (conf.total > HIGH_VALUE_THRESHOLD && !input.confirmHighValue) {
      throw new DomainError(
        "HIGH_VALUE_CONFIRMATION_REQUIRED",
        `This order is Rs ${conf.total}, above Rs ${HIGH_VALUE_THRESHOLD}. Ask the user to confirm the amount again, then pass confirm_high_value=true.`,
        { total: conf.total },
      );
    }

    // Claim the confirmation atomically. If two requests race with the same id,
    // only one UPDATE matches "used_at IS NULL"; the other gets no row back.
    const claimed = await tx
      .update(orderConfirmations)
      .set({ usedAt: now })
      .where(
        and(
          eq(orderConfirmations.id, conf.id),
          isNull(orderConfirmations.usedAt),
          gt(orderConfirmations.expiresAt, now),
        ),
      )
      .returning({ id: orderConfirmations.id });
    if (claimed.length === 0) {
      throw new DomainError("CONFIRMATION_USED", "That confirmation id was already used. Call preview_order again.");
    }

    const { subtotal, deliveryFee, total } = priceCart(cart);
    const orderId = newId("ord", 8);
    await tx.insert(orders).values({
      id: orderId,
      userId: user.id,
      restaurantId: cart.restaurant.id,
      confirmationId: conf.id,
      status: "PLACED",
      subtotal,
      deliveryFee,
      total,
      deliveryAddress: user.address,
      prepMinutes: Math.max(...cart.lines.map((l) => l.dish.prepMinutes)),
      travelMinutes: travelMinutes(haversineKm(user, cart.restaurant)),
      placedAt: now,
    });
    await tx.insert(orderItems).values(
      cart.lines.map((l) => ({
        orderId,
        dishId: l.dish.id,
        name: l.dish.name,
        unitPrice: l.dish.price,
        quantity: l.quantity,
      })),
    );
    await clearCart(tx, cart.cartId);
    return getOrderView(tx, user, orderId, now);
  });
}
