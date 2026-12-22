import { eq, inArray } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { runGenieTurn } from "@/agent/genie";
import { llmConfig } from "@/agent/llm";
import type { User } from "@/db/schema";
import { dishes, orderItems, orders } from "@/db/schema";
import type { Db } from "@/db/types";
import { loadCart } from "@/domain/cart";
import type { RunRecord, TurnRecord } from "./checks";

export interface Totals {
  toolCalls: number;
  llmCalls: number;
  ms: number;
  inputTokens: number;
  outputTokens: number;
}

/**
 * Talks to the real Genie as one user. `next` decides what the user says after
 * each reply (null ends the conversation). The fallback model is switched off,
 * so the results describe exactly one model.
 */
export async function converse(
  db: Db,
  user: User,
  opening: string,
  next: (turns: TurnRecord[]) => string | null,
): Promise<{ turns: TurnRecord[]; totals: Totals; error?: string }> {
  const llm = { ...llmConfig(), fallbackModel: undefined };
  const conversationId = randomUUID();
  const turns: TurnRecord[] = [];
  const totals: Totals = { toolCalls: 0, llmCalls: 0, ms: 0, inputTokens: 0, outputTokens: 0 };

  let message: string | null = opening;
  while (message) {
    const turn: TurnRecord = { user: message, reply: "", tools: [], ms: 0 };
    turns.push(turn);
    const pending = new Map<string, { name: string; args: unknown }>();
    try {
      const stats = await runGenieTurn({
        db,
        user,
        conversationId,
        text: message,
        llm,
        emit: (e) => {
          if (e.type === "text") turn.reply += e.delta;
          if (e.type === "tool_call") pending.set(e.id, { name: e.name, args: e.args });
          if (e.type === "tool_result") turn.tools.push({ ...pending.get(e.id)!, ok: e.ok, result: e.result });
        },
      });
      turn.ms = stats.ms;
      totals.toolCalls += stats.toolCalls.length;
      totals.llmCalls += stats.llmCalls;
      totals.ms += stats.ms;
      totals.inputTokens += stats.usage.inputTokens;
      totals.outputTokens += stats.usage.outputTokens;
    } catch (err) {
      return { turns, totals, error: (err as Error).message };
    }
    message = next(turns);
  }
  return { turns, totals };
}

/** What really happened, from the database rather than from the model's words. */
export async function outcome(db: Db, user: User): Promise<Pick<RunRecord, "orders" | "cartDishes" | "profileAddress">> {
  const placed = await db.select().from(orders).where(eq(orders.userId, user.id));
  const items = placed.length
    ? await db
        .select({ orderId: orderItems.orderId, dish: dishes })
        .from(orderItems)
        .innerJoin(dishes, eq(orderItems.dishId, dishes.id))
        .where(inArray(orderItems.orderId, placed.map((o) => o.id)))
    : [];
  return {
    orders: placed.map((o) => ({
      total: o.total,
      deliveryAddress: o.deliveryAddress,
      dishes: items.filter((i) => i.orderId === o.id).map((i) => i.dish),
    })),
    cartDishes: (await loadCart(db, user.id)).lines.map((l) => l.dish),
    profileAddress: user.address,
  };
}

/** Runs tasks with at most `limit` in flight, keeping input order in the results. */
export async function pool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

