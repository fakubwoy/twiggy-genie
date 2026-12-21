import type { OrderStatus } from "@/db/schema";

/**
 * Order lifecycle simulator. Status is a pure function of the time since the
 * order was placed, so it works on serverless with no background worker: every
 * read derives the current status and the timestamps it implies.
 *
 *   PLACED            at placed_at
 *   ACCEPTED          +1 min
 *   PREPARING         +2 min after accepted
 *   OUT_FOR_DELIVERY  + prep minutes (slowest item)
 *   DELIVERED         + travel minutes
 *
 * `speed` compresses time for demos (SIMULATOR_SPEED=10 runs 10x faster).
 */
export const ACCEPT_AFTER_MIN = 1;
export const START_PREP_AFTER_MIN = 2;

export interface SimulatedOrder {
  placedAt: Date;
  prepMinutes: number;
  travelMinutes: number;
  cancelledAt: Date | null;
}

export interface Schedule {
  acceptedAt: Date;
  preparingAt: Date;
  outForDeliveryAt: Date;
  deliveredAt: Date;
}

export function simulatorSpeed(): number {
  const speed = Number(process.env.SIMULATOR_SPEED ?? "1");
  return Number.isFinite(speed) && speed > 0 ? speed : 1;
}

export function scheduleFor(order: SimulatedOrder, speed = 1): Schedule {
  const at = (minutesAfterPlaced: number) =>
    new Date(order.placedAt.getTime() + (minutesAfterPlaced * 60_000) / speed);
  const accepted = ACCEPT_AFTER_MIN;
  const preparing = accepted + START_PREP_AFTER_MIN;
  const outForDelivery = preparing + order.prepMinutes;
  const delivered = outForDelivery + order.travelMinutes;
  return {
    acceptedAt: at(accepted),
    preparingAt: at(preparing),
    outForDeliveryAt: at(outForDelivery),
    deliveredAt: at(delivered),
  };
}

export function deriveStatus(order: SimulatedOrder, now: Date, speed = 1): OrderStatus {
  if (order.cancelledAt) return "CANCELLED";
  const s = scheduleFor(order, speed);
  if (now >= s.deliveredAt) return "DELIVERED";
  if (now >= s.outForDeliveryAt) return "OUT_FOR_DELIVERY";
  if (now >= s.preparingAt) return "PREPARING";
  if (now >= s.acceptedAt) return "ACCEPTED";
  return "PLACED";
}

/** Orders can be cancelled until the kitchen starts cooking. */
export const CANCELLABLE: readonly OrderStatus[] = ["PLACED", "ACCEPTED"];

/** When the order next changes stage, or null once it is delivered or cancelled. Live tracking sleeps until then. */
export function nextStageAt(order: SimulatedOrder, now: Date, speed = 1): Date | null {
  if (order.cancelledAt) return null;
  const s = scheduleFor(order, speed);
  return [s.acceptedAt, s.preparingAt, s.outForDeliveryAt, s.deliveredAt].find((at) => at > now) ?? null;
}
