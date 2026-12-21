import { getDb } from "@/db/client";
import { watchOrder } from "@/domain/orders";
import type { OrderView } from "@/domain/views";
import { requireUser, route } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";

// Each stream ends after a few minutes and the browser's EventSource reconnects
// by itself, so no single request runs past a host's time limit.
const STREAM_MS = 5 * 60_000;
export const maxDuration = 300;
// A cancel comes from another request, so look at the order at least this often.
const CHECK_MS = 15_000;

/** Waits `ms`, or less if the browser disconnects. */
function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(timer);
      resolve();
    }, { once: true });
  });
}

/**
 * Live order tracking over Server-Sent Events. Sends the order once, then again
 * each time its status changes, and ends when it is delivered or cancelled.
 *
 * Status is a pure function of time (src/domain/simulator.ts), so the server
 * knows when the next stage is due and sleeps until then instead of polling.
 */
export const GET = route(async (request: Request, ctx: RouteContext<"/api/orders/[id]/events">) => {
  const user = await requireUser(request);
  rateLimit(`order-events:${user.id}`, 60, 10 * 60_000);
  const { id } = await ctx.params;
  const db = getDb();
  // Read once before streaming, so an unknown order is a plain 404 (EventSource then stops retrying).
  let { view, nextAt } = await watchOrder(db, user, id);
  const signal = request.signal;
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const write = (text: string) => controller.enqueue(encoder.encode(text));
      const send = (order: OrderView) => write(`event: status\ndata: ${JSON.stringify(order)}\n\n`);
      // Ask the browser to reconnect after 2 s when a stream ends early.
      write("retry: 2000\n\n");
      send(view);
      const deadline = Date.now() + STREAM_MS;
      try {
        while (nextAt && !signal.aborted && Date.now() < deadline) {
          // Wake just after the next stage is due, or sooner to catch a cancel.
          const untilNext = nextAt.getTime() - Date.now() + 250;
          await sleep(Math.max(0, Math.min(untilNext, CHECK_MS, deadline - Date.now())), signal);
          if (signal.aborted) break;
          const before = view.status;
          ({ view, nextAt } = await watchOrder(db, user, id));
          // A comment line keeps proxies from closing a quiet connection.
          if (view.status !== before) send(view);
          else write(": still here\n\n");
        }
      } catch (err) {
        // The browser reconnects; nothing to tell it beyond closing.
        if (!signal.aborted) console.error(err);
      }
      try {
        controller.close();
      } catch {
        // already closed because the browser left
      }
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      // no-transform stops compression from buffering the events.
      "cache-control": "no-store, no-transform",
      "x-accel-buffering": "no",
    },
  });
});
