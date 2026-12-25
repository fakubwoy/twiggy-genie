import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { chatMessages, type User } from "@/db/schema";
import type { Db } from "@/db/types";
import { DomainError } from "@/domain/errors";
import { UNTRUSTED_NOTICE } from "@/domain/untrusted";
import { findTool, TWIGGY_TOOLS } from "@/tools/twiggy-tools";
import { memoryForPrompt } from "@/domain/memory";
import { momentForPrompt, weatherFor } from "@/domain/moment";
import { getParty, lostRestrictions, partyForPrompt, userWithParty, type Guest } from "@/domain/party";
import { placeOrderBlock, readRestaurantTextThisTurn, searchLimitReached, statedBudget } from "./guards";
import { llmConfig, streamChat, type ChatMessage, type LlmConfig, type ToolCall, type ToolSpec, type Usage } from "./llm";
import { GENIE_ONLY_TOOLS } from "./genie-tools";
import { replyLanguage, systemPrompt } from "./prompt";

/** Events streamed to the browser while Genie works. */
export type GenieEvent =
  | { type: "text"; delta: string }
  | { type: "tool_call"; id: string; name: string; args: unknown }
  | { type: "tool_result"; id: string; name: string; ok: boolean; result: unknown }
  | { type: "done"; stats: TurnStats }
  | { type: "error"; message: string };

export interface TurnStats {
  llmCalls: number;
  toolCalls: { name: string; ok: boolean; error?: string }[];
  usage: Usage;
  ms: number;
  model: string;
}

const MAX_STEPS = 8; // model calls per user message; stops a confused model from looping
const MAX_HISTORY = 40; // messages of history sent to the model

// The eight Twiggy tools (the same JSON Schemas an MCP client sees) plus Genie's own memory and group tools.
const GENIE_TOOLS = [...TWIGGY_TOOLS, ...GENIE_ONLY_TOOLS];
export const TOOL_SPECS: ToolSpec[] = GENIE_TOOLS.map((t) => {
  const parameters: Record<string, unknown> = z.toJSONSchema(t.input, { io: "input" });
  delete parameters.$schema; // providers want a bare schema object
  allowNulls(parameters as unknown as ObjectSchema);
  return { type: "function", function: { name: t.name, description: t.description, parameters } };
});

interface ObjectSchema {
  properties?: Record<string, { type?: string | string[]; enum?: unknown[] }>;
  required?: string[];
}

/**
 * Lets the model write null for an option it does not use. It often sends
 * {"cuisine": null} instead of leaving cuisine out, and Groq checks the call
 * against our schema and throws the whole reply away: before this, most of the
 * "empty" replies were really that. parseArgs drops the nulls again, so the
 * tools never see them. Only Genie's copy changes; MCP clients get the original.
 */
function allowNulls(schema: ObjectSchema) {
  for (const [name, property] of Object.entries(schema.properties ?? {})) {
    if (schema.required?.includes(name) || typeof property.type !== "string") continue;
    property.type = [property.type, "null"];
    if (property.enum) property.enum = [...property.enum, null];
  }
}

/**
 * Runs one user message through Genie: load the conversation, call the model,
 * run the tools it asks for, feed results back, repeat until it answers in
 * plain text. Every message is saved, so the next turn continues from the DB
 * and never from anything the browser sends back.
 */
export async function runGenieTurn(opts: {
  db: Db;
  user: User;
  conversationId: string;
  text: string;
  emit?: (e: GenieEvent) => void;
  llm?: LlmConfig;
}): Promise<TurnStats> {
  const { db, user, conversationId } = opts;
  const emit = opts.emit ?? (() => {});
  const cfg = opts.llm ?? llmConfig();
  const started = Date.now();
  const stats: TurnStats = { llmCalls: 0, toolCalls: [], usage: { inputTokens: 0, outputTokens: 0 }, ms: 0, model: cfg.model };

  const history = await loadHistory(db, user.id, conversationId);
  const save = async (m: ChatMessage) => {
    history.push(m);
    await db.insert(chatMessages).values({ conversationId, userId: user.id, message: m });
  };
  await save({ role: "user", content: opts.text });
  // Read once per message: any group for this cart, saved notes, usual orders, and the time and weather.
  const now = new Date();
  const moment = momentForPrompt(user.city, await weatherFor(user.city), now);
  const party = partyForPrompt(await getParty(db, user));
  const extras = [party, await memoryForPrompt(db, user)].filter(Boolean).join("\n\n");
  const language = replyLanguage(history.flatMap((m) => (m.role === "user" ? [m.content] : [])));
  const languageLine = language === "Hinglish" ? "Reply in Hinglish (Hindi in Latin letters mixed with English), not in plain English." : "Reply in English.";
  const system = `${systemPrompt(user, extras, now, moment)}\n\n${languageLine}`;

  for (let step = 0; step < MAX_STEPS; step++) {
    const { message, usage, model } = await streamChat(
      cfg,
      { messages: [{ role: "system", content: system }, ...trimHistory(history)], tools: TOOL_SPECS },
      (delta) => emit({ type: "text", delta }),
    );
    stats.llmCalls += 1;
    stats.model = model; // the fallback model if the main one was busy
    stats.usage.inputTokens += usage.inputTokens;
    stats.usage.outputTokens += usage.outputTokens;
    // Open models now and then send back nothing at all (no text, no tool call).
    // Saving that would poison the history, so skip it and let the loop ask again.
    if (!message.content && !message.tool_calls?.length) continue;
    await save(message);

    if (!message.tool_calls?.length) break; // a plain answer ends the turn

    for (const call of message.tool_calls) {
      const args = parseArgs(call);
      emit({ type: "tool_call", id: call.id, name: call.function.name, args });
      const outcome = await executeTool({ db, user }, history, call.function.name, args);
      stats.toolCalls.push({ name: call.function.name, ok: outcome.ok, error: outcome.ok ? undefined : outcome.error.code });
      emit({ type: "tool_result", id: call.id, name: call.function.name, ok: outcome.ok, result: outcome.ok ? outcome.data : outcome.error });

      const json = JSON.stringify(outcome.ok ? outcome.data : { error: outcome.error });
      const untrusted = outcome.ok && findTool(call.function.name)?.untrusted;
      await save({ role: "tool", tool_call_id: call.id, content: untrusted ? `${UNTRUSTED_NOTICE}\n${json}` : json });
    }

    if (step === MAX_STEPS - 1) {
      const note = "\n\nI had to stop here. Could you tell me how you'd like to continue?";
      emit({ type: "text", delta: note });
      await save({ role: "assistant", content: note.trim() });
    }
  }

  // Every attempt came back empty: say so instead of leaving the user with silence.
  if (history[history.length - 1].role === "user") {
    const note = "Sorry, I lost my train of thought. Could you say that once more?";
    emit({ type: "text", delta: note });
    await save({ role: "assistant", content: note });
  }

  stats.ms = Date.now() - started;
  emit({ type: "done", stats });
  return stats;
}

type Outcome = { ok: true; data: object } | { ok: false; error: { code: string; message: string } };

/** Validates and runs one tool call. Every failure becomes a readable error for the model, never a crash. */
async function executeTool(ctx: { db: Db; user: User }, history: ChatMessage[], name: string, args: unknown): Promise<Outcome> {
  const tool = GENIE_TOOLS.find((t) => t.name === name);
  if (!tool) return { ok: false, error: { code: "UNKNOWN_TOOL", message: `There is no tool called ${name}.` } };

  const parsed = tool.input.safeParse(args);
  if (!parsed.success) return { ok: false, error: { code: "INVALID_INPUT", message: z.prettifyError(parsed.error) } };

  // The human-in-the-loop rule, enforced here rather than trusted to the prompt.
  if (name === "place_order") {
    const block = placeOrderBlock(history, parsed.data as { confirm_high_value?: boolean });
    if (block) return { ok: false, error: { code: "NEEDS_USER_CONFIRMATION", message: block } };
  }

  if (name === "search_restaurants" && searchLimitReached(history)) {
    return {
      ok: false,
      error: { code: "SEARCH_LIMIT", message: "That is enough searching for one reply. Answer now: say what you could not find, and offer 1 to 3 dishes from the results you already have, or ask one question." },
    };
  }

  // A note is replayed into every later conversation, so it may only come from the
  // user's own words: once restaurant text has been read in this reply, saving is refused.
  if (name === "remember_preference" && readRestaurantTextThisTurn(history)) {
    return {
      ok: false,
      error: { code: "CANNOT_REMEMBER", message: "Preferences can only be saved before any search or menu is read in the same reply. Carry on without saving." },
    };
  }
  // A guest's allergy or diet must not get lost, whoever asks for it: the model or restaurant text.
  if (name === "set_group") {
    const said = history.findLast((m) => m.role === "user")?.content ?? "";
    const { guests: before } = await getParty(ctx.db, ctx.user);
    const { guests: after } = parsed.data as { guests: Guest[] };
    // Once restaurant text has been read in this reply, the group may only get stricter.
    if (readRestaurantTextThisTurn(history) && lostRestrictions("", ctx.user, before, after).length > 0) {
      return {
        ok: false,
        error: { code: "INVALID_INPUT", message: "After a search or menu in the same reply, guests and restrictions can only be added. Ask the user to confirm the change in their next message." },
      };
    }
    // Checked against the user's own words, so the model cannot forget one either.
    const lost = lostRestrictions(said, ctx.user, before, after);
    if (lost.length > 0) {
      return {
        ok: false,
        error: { code: "INVALID_INPUT", message: `Not saved: the list leaves out ${lost.join(", ")}. Call set_group again with the full list, including this for the right person.` },
      };
    }
  }

  try {
    // In a group order the tools see the combined profile: strictest diet, everyone's allergies.
    const data = await tool.run({ db: ctx.db, user: await userWithParty(ctx.db, ctx.user) }, parsed.data);
    // A budget the user stated ("under 300") caps the total, delivery included.
    const budget = statedBudget(history);
    if (name === "preview_order" && budget !== null && (data as { total: number }).total > budget) {
      const total = (data as { total: number }).total;
      return {
        ok: false,
        error: {
          code: "OVER_STATED_BUDGET",
          message: `The total would be Rs ${total} (including the Rs 30 delivery fee), over the user's budget of Rs ${budget}. Choose cheaper dishes or a smaller quantity, or tell the user nothing fits and ask for a new limit.`,
        },
      };
    }
    return { ok: true, data };
  } catch (err) {
    if (err instanceof DomainError) return { ok: false, error: { code: err.code, message: err.message } };
    throw err;
  }
}

export function parseArgs(call: ToolCall): unknown {
  try {
    const args = call.function.arguments.trim() ? JSON.parse(call.function.arguments) : {};
    // null means "not used", see allowNulls.
    return Object.fromEntries(Object.entries(args).filter(([, value]) => value !== null));
  } catch {
    return { _unparseable: call.function.arguments };
  }
}

export async function loadHistory(db: Db, userId: string, conversationId: string): Promise<ChatMessage[]> {
  const rows = await db
    .select({ message: chatMessages.message })
    .from(chatMessages)
    .where(and(eq(chatMessages.userId, userId), eq(chatMessages.conversationId, conversationId)))
    .orderBy(asc(chatMessages.id));
  return rows.map((r) => r.message as ChatMessage);
}

/** Keeps the last MAX_HISTORY messages, starting at a user message so no tool result loses its call. */
function trimHistory(history: ChatMessage[]): ChatMessage[] {
  if (history.length <= MAX_HISTORY) return history;
  let start = history.length - MAX_HISTORY;
  while (start < history.length && history[start].role !== "user") start++;
  return history.slice(start);
}
