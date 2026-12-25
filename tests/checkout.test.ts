import { beforeAll, describe, expect, it } from "vitest";
import { orderConfirmations } from "@/db/schema";
import type { Db } from "@/db/types";
import { addToCart } from "@/domain/cart";
import { placeOrder, previewOrder } from "@/domain/checkout";
import { DomainError } from "@/domain/errors";
import { cancelOrder, listOrders, trackOrder, watchOrder } from "@/domain/orders";
import { eq } from "drizzle-orm";
import { createTestDb, makeUser } from "./helpers/db";

let db: Db;
beforeAll(async () => {
  db = await createTestDb();
});

type TestUser = Awaited<ReturnType<typeof makeUser>>;
const t0 = new Date("2026-12-21T12:00:00Z");
const minutes = (n: number) => new Date(t0.getTime() + n * 60_000);

const add = (user: TestUser, dishId: string, quantity = 1) =>
  addToCart(db, user, { dishId, quantity, mode: "add", replaceCart: false });
const place = (user: TestUser, confirmationId: string, now = t0, confirmHighValue = false) =>
  placeOrder(db, user, { confirmationId, confirmHighValue }, now);

async function expectCode(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toSatisfy((e) => e instanceof DomainError && e.code === code);
}

describe("confirmation id rule", () => {
  it("previewing an empty cart is refused", async () => {
    await expectCode(previewOrder(db, await makeUser(db), t0), "CART_EMPTY");
  });

  it("places an order with a fresh confirmation id and clears the cart", async () => {
    const user = await makeUser(db);
    await add(user, "D0001");
    const preview = await previewOrder(db, user, t0);
    expect(preview.confirmation_id).toMatch(/^cnf_/);
    expect(preview.total).toBe(343 + 30);
    expect(preview.delivery_address).toBe("12 Test Street, Bengaluru");
    const order = await place(user, preview.confirmation_id, minutes(1));
    expect(order.status).toBe("PLACED");
    expect(order.total).toBe(373);
    expect(order.delivery_address).toBe(user.address);
  });

  it("refuses a made-up confirmation id", async () => {
    const user = await makeUser(db);
    await add(user, "D0001");
    await expectCode(place(user, "cnf_madeup"), "CONFIRMATION_INVALID");
  });

  it("refuses another user's confirmation id", async () => {
    const owner = await makeUser(db);
    const thief = await makeUser(db);
    await add(owner, "D0001");
    await add(thief, "D0001");
    const preview = await previewOrder(db, owner, t0);
    await expectCode(place(thief, preview.confirmation_id), "CONFIRMATION_INVALID");
  });

  it("refuses an expired confirmation id", async () => {
    const user = await makeUser(db);
    await add(user, "D0001");
    const preview = await previewOrder(db, user, t0);
    await expectCode(place(user, preview.confirmation_id, minutes(11)), "CONFIRMATION_EXPIRED");
  });

  it("refuses to reuse a confirmation id", async () => {
    const user = await makeUser(db);
    await add(user, "D0001");
    const preview = await previewOrder(db, user, t0);
    await place(user, preview.confirmation_id);
    await add(user, "D0001");
    await expectCode(place(user, preview.confirmation_id), "CONFIRMATION_USED");
  });

  it("refuses when the cart changed after the preview", async () => {
    const user = await makeUser(db);
    await add(user, "D0001");
    const preview = await previewOrder(db, user, t0);
    await add(user, "D0003");
    await expectCode(place(user, preview.confirmation_id), "CART_CHANGED");
    // The failed attempt did not burn the id: restoring the cart makes it valid again.
    await addToCart(db, user, { dishId: "D0003", quantity: 0, mode: "set", replaceCart: false });
    await expect(place(user, preview.confirmation_id)).resolves.toMatchObject({ status: "PLACED" });
  });

  it("refuses when the delivery address changed after the preview", async () => {
    const user = await makeUser(db);
    await add(user, "D0001");
    const preview = await previewOrder(db, user, t0);
    const moved = { ...user, address: "221B Baker Street" };
    await expectCode(place(moved, preview.confirmation_id), "CART_CHANGED");
  });

  it("only one of two concurrent attempts with the same id succeeds", async () => {
    const user = await makeUser(db);
    await add(user, "D0001");
    const preview = await previewOrder(db, user, t0);
    const results = await Promise.allSettled([place(user, preview.confirmation_id), place(user, preview.confirmation_id)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });

  it("stores the confirmation with its expiry and marks it used", async () => {
    const user = await makeUser(db);
    await add(user, "D0001");
    const preview = await previewOrder(db, user, t0);
    await place(user, preview.confirmation_id);
    const [row] = await db.select().from(orderConfirmations).where(eq(orderConfirmations.id, preview.confirmation_id));
    expect(row.expiresAt).toEqual(minutes(10));
    expect(row.usedAt).toEqual(t0);
  });
});

describe("high-value orders", () => {
  it("orders above Rs 2000 need confirm_high_value", async () => {
    const user = await makeUser(db);
    await add(user, "D0007", 2); // 2 x 1100
    const preview = await previewOrder(db, user, t0);
    expect(preview.requires_high_value_confirmation).toBe(true);
    await expectCode(place(user, preview.confirmation_id), "HIGH_VALUE_CONFIRMATION_REQUIRED");
    await expect(place(user, preview.confirmation_id, t0, true)).resolves.toMatchObject({ total: 2230 });
  });

  it("orders at or below Rs 2000 do not", async () => {
    const user = await makeUser(db);
    await add(user, "D0001");
    expect((await previewOrder(db, user, t0)).requires_high_value_confirmation).toBe(false);
  });

  it("flags totals over the user's default budget", async () => {
    const user = await makeUser(db, { budget: 300 });
    await add(user, "D0001");
    expect((await previewOrder(db, user, t0)).budget).toEqual({ default_budget: 300, over_budget: true });
  });
});

describe("guardrails are re-checked at checkout", () => {
  it("a profile change after add_to_cart blocks the preview", async () => {
    const user = await makeUser(db);
    await add(user, "D0004"); // peanut dish, fine for now
    const allergic = { ...user, allergens: ["peanut"] };
    await expectCode(previewOrder(db, allergic, t0), "ALLERGEN_CONFLICT");
  });
});

describe("order lifecycle", () => {
  async function placed() {
    const user = await makeUser(db);
    await add(user, "D0001"); // prep 10
    const preview = await previewOrder(db, user, t0);
    const order = await place(user, preview.confirmation_id);
    return { user, order };
  }

  it("moves through statuses with time and persists them", async () => {
    const { user, order } = await placed();
    // t0 is 17:30 in India; the readable time is the same moment as the UTC one.
    const inIndia = new Date(new Date(order.estimated_delivery_at!).getTime() + 330 * 60_000);
    expect(order.estimated_delivery_local).toBe(`${inIndia.getUTCHours() - 12}:${String(inIndia.getUTCMinutes()).padStart(2, "0")} pm IST`);
    const travel = Math.round((new Date(order.estimated_delivery_at!).getTime() - t0.getTime()) / 60_000) - 13;
    expect((await trackOrder(db, user, order.order_id, minutes(2))).status).toBe("ACCEPTED");
    expect((await trackOrder(db, user, order.order_id, minutes(5))).status).toBe("PREPARING");
    expect((await trackOrder(db, user, order.order_id, minutes(13))).status).toBe("OUT_FOR_DELIVERY");
    const done = await trackOrder(db, user, undefined, minutes(13 + travel));
    expect(done.status).toBe("DELIVERED");
    expect(done.timeline.map((s) => s.status)).toEqual(["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"]);
  });

  it("can cancel before preparation starts", async () => {
    const { user, order } = await placed();
    const cancelled = await cancelOrder(db, user, order.order_id, minutes(2));
    expect(cancelled.status).toBe("CANCELLED");
    expect(cancelled.can_cancel).toBe(false);
    expect((await trackOrder(db, user, order.order_id, minutes(60))).status).toBe("CANCELLED");
    await expectCode(cancelOrder(db, user, order.order_id, minutes(3)), "CANNOT_CANCEL");
  });

  it("cannot cancel once the kitchen is preparing", async () => {
    const { user, order } = await placed();
    await expectCode(cancelOrder(db, user, order.order_id, minutes(4)), "CANNOT_CANCEL");
  });

  it("users cannot see or cancel each other's orders", async () => {
    const { order } = await placed();
    const stranger = await makeUser(db);
    await expectCode(trackOrder(db, stranger, order.order_id, t0), "NOT_FOUND");
    await expectCode(cancelOrder(db, stranger, order.order_id, t0), "NOT_FOUND");
    await expectCode(watchOrder(db, stranger, order.order_id, t0), "NOT_FOUND");
  });

  it("live tracking knows when the next stage is due, and stops at the end", async () => {
    const { user, order } = await placed();
    const deliveredAt = new Date(order.estimated_delivery_at!);
    expect((await watchOrder(db, user, order.order_id, t0)).nextAt).toEqual(minutes(1)); // accepted
    expect((await watchOrder(db, user, order.order_id, minutes(2))).nextAt).toEqual(minutes(3)); // preparing
    expect((await watchOrder(db, user, order.order_id, minutes(3))).nextAt).toEqual(minutes(13)); // 10 min prep
    expect((await watchOrder(db, user, order.order_id, minutes(13))).nextAt).toEqual(deliveredAt);
    const done = await watchOrder(db, user, order.order_id, deliveredAt);
    expect(done.view.status).toBe("DELIVERED");
    expect(done.nextAt).toBeNull();
  });

  it("live tracking stops once an order is cancelled", async () => {
    const { user, order } = await placed();
    await cancelOrder(db, user, order.order_id, minutes(0.5));
    const watched = await watchOrder(db, user, order.order_id, minutes(0.6));
    expect(watched.view.status).toBe("CANCELLED");
    expect(watched.nextAt).toBeNull();
  });
});

describe("past orders", () => {
  it("lists only the user's own orders, newest first, with their current status", async () => {
    const [user, other] = [await makeUser(db), await makeUser(db)];
    const order = async (who: TestUser, now: Date) => {
      await add(who, "D0001");
      return (await place(who, (await previewOrder(db, who, now)).confirmation_id, now)).order_id;
    };
    const first = await order(user, t0);
    const second = await order(user, minutes(300));
    await order(other, minutes(301));
    const list = await listOrders(db, user, minutes(301));
    expect(list.map((o) => o.order_id)).toEqual([second, first]);
    expect(list[1].status).toBe("DELIVERED"); // hours have passed since the first one
    expect((await listOrders(db, user, minutes(301), 1)).map((o) => o.order_id)).toEqual([second]);
  });
});
