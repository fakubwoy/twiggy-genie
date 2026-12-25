import { and, desc, eq, inArray } from "drizzle-orm";
import { orderItems, orders, restaurants, type Order, type User } from "@/db/schema";
import type { Db } from "@/db/types";
import { DomainError } from "./errors";
import { CANCELLABLE, deriveStatus, nextStageAt, scheduleFor, simulatorSpeed } from "./simulator";
import { sanitizeText } from "./untrusted";
import type { OrderView } from "./views";

/** Orders are looked up by owner, so the id is all these functions need to know about the user. */
type Owner = Pick<User, "id">;

// Every city Twiggy serves is in India, so there is one time zone.
const IST_CLOCK = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true });

async function findOrder(db: Db, user: Owner, orderId?: string): Promise<Order> {
  const [order] = orderId
    ? await db.select().from(orders).where(and(eq(orders.id, orderId), eq(orders.userId, user.id)))
    : await db.select().from(orders).where(eq(orders.userId, user.id)).orderBy(desc(orders.placedAt)).limit(1);
  if (!order) {
    throw new DomainError("NOT_FOUND", orderId ? `No order with id ${orderId}.` : "You have no orders yet.");
  }
  return order;
}

/**
 * Brings the stored status and stage timestamps in line with the simulator.
 * Writes only when the derived status moved, and only the stages already reached.
 */
async function syncStatus(db: Db, order: Order, now: Date): Promise<Order> {
  const status = deriveStatus(order, now, simulatorSpeed());
  if (status === order.status) return order;
  const s = scheduleFor(order, simulatorSpeed());
  const reached = (at: Date) => (at <= now ? at : null);
  const [updated] = await db
    .update(orders)
    .set({
      status,
      acceptedAt: reached(s.acceptedAt),
      preparingAt: reached(s.preparingAt),
      outForDeliveryAt: reached(s.outForDeliveryAt),
      deliveredAt: reached(s.deliveredAt),
    })
    // Never overwrite a cancellation that landed in between.
    .where(and(eq(orders.id, order.id), inArray(orders.status, ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY"])))
    .returning();
  return updated ?? order;
}

export async function getOrderView(db: Db, user: Owner, orderId: string | undefined, now = new Date()): Promise<OrderView> {
  const order = await syncStatus(db, await findOrder(db, user, orderId), now);
  const items = await db.select().from(orderItems).where(eq(orderItems.orderId, order.id));
  const [restaurant] = await db.select().from(restaurants).where(eq(restaurants.id, order.restaurantId));
  const schedule = scheduleFor(order, simulatorSpeed());

  const timeline = [
    { status: "PLACED", at: order.placedAt },
    { status: "ACCEPTED", at: order.acceptedAt },
    { status: "PREPARING", at: order.preparingAt },
    { status: "OUT_FOR_DELIVERY", at: order.outForDeliveryAt },
    { status: "DELIVERED", at: order.deliveredAt },
    { status: "CANCELLED", at: order.cancelledAt },
  ].flatMap((step) => (step.at ? [{ status: step.status, at: step.at.toISOString() }] : []));

  return {
    order_id: order.id,
    status: order.status,
    restaurant: { restaurant_id: order.restaurantId, name: sanitizeText(restaurant?.name ?? order.restaurantId) },
    items: items.map((i) => ({
      dish_id: i.dishId,
      name: sanitizeText(i.name),
      unit_price: i.unitPrice,
      quantity: i.quantity,
      line_total: i.unitPrice * i.quantity,
    })),
    subtotal: order.subtotal,
    delivery_fee: order.deliveryFee,
    total: order.total,
    delivery_address: order.deliveryAddress,
    placed_at: order.placedAt.toISOString(),
    estimated_delivery_at: order.status === "CANCELLED" ? null : schedule.deliveredAt.toISOString(),
    estimated_delivery_local: order.status === "CANCELLED" ? null : `${IST_CLOCK.format(schedule.deliveredAt)} IST`,
    timeline,
    can_cancel: CANCELLABLE.includes(order.status),
  };
}

/** Track one order, or the user's latest order when no id is given. */
export function trackOrder(db: Db, user: Owner, orderId?: string, now = new Date()): Promise<OrderView> {
  return getOrderView(db, user, orderId, now);
}

/**
 * For live tracking: the order as the user sees it, plus when the simulator will
 * next move it (null once it is delivered or cancelled, so the stream can end).
 */
export async function watchOrder(
  db: Db,
  user: Owner,
  orderId: string,
  now = new Date(),
): Promise<{ view: OrderView; nextAt: Date | null }> {
  const view = await getOrderView(db, user, orderId, now);
  const order = await findOrder(db, user, orderId);
  return { view, nextAt: nextStageAt(order, now, simulatorSpeed()) };
}

/** Cancellation is allowed until the kitchen starts preparing (PLACED or ACCEPTED). */
export async function cancelOrder(db: Db, user: Owner, orderId: string, now = new Date()): Promise<OrderView> {
  const order = await syncStatus(db, await findOrder(db, user, orderId), now);
  if (!CANCELLABLE.includes(order.status)) {
    throw new DomainError(
      "CANNOT_CANCEL",
      order.status === "CANCELLED"
        ? "This order is already cancelled."
        : `This order is ${order.status.replace(/_/g, " ").toLowerCase()} and can no longer be cancelled.`,
      { status: order.status },
    );
  }
  const cancelled = await db
    .update(orders)
    .set({ status: "CANCELLED", cancelledAt: now })
    .where(and(eq(orders.id, order.id), inArray(orders.status, [...CANCELLABLE])))
    .returning({ id: orders.id });
  if (cancelled.length === 0) {
    throw new DomainError("CANNOT_CANCEL", "The order moved on while cancelling. Track it to see its status.");
  }
  return getOrderView(db, user, order.id, now);
}

export async function listOrders(db: Db, user: Owner, now = new Date(), limit = 20): Promise<OrderView[]> {
  const rows = await db
    .select({ id: orders.id })
    .from(orders)
    .where(eq(orders.userId, user.id))
    .orderBy(desc(orders.placedAt))
    .limit(limit);
  return Promise.all(rows.map((r) => getOrderView(db, user, r.id, now)));
}
