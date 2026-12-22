import type { ChatMessage } from "./llm";
import { UNTRUSTED_NOTICE } from "@/domain/untrusted";

/**
 * Checks that keep the agent honest no matter what the model decides. The
 * domain already refuses a bad confirmation id; these add the human side:
 * the user must actually have said yes, in this conversation, after seeing
 * the preview.
 */

// Short affirmative replies, English and Hinglish. Matched at the start of the message.
const YES =
  /^(yes|yeah|yep|yup|y|ok|okay|sure|confirm|confirmed|go ahead|place it|place the order|order it|do it|please do|haan|han|haa|haanji|ji haan|theek hai|thik hai|kar do|chalega|done)\b/;
// Anything that turns a yes into a "yes, but...": treat it as not a confirmation.
const HEDGE = /\b(no|not|don'?t|wait|hold|change|cancel|instead|but|remove|add|nahi|nahin|mat|ruko)\b/;

export function isExplicitYes(text: string): boolean {
  const t = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s']/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return t.length > 0 && t.length <= 60 && YES.test(t) && !HEDGE.test(t);
}

/** True when a stored tool message holds a successful result (errors are stored as {"error": ...}). */
function isToolSuccess(m: ChatMessage): boolean {
  if (m.role !== "tool") return false;
  try {
    return !("error" in JSON.parse(m.content));
  } catch {
    return false;
  }
}

/** Indexes of the successful results of one tool, in history order. */
function successfulResults(history: ChatMessage[], toolName: string): number[] {
  const callIds = new Set(
    history.flatMap((m) =>
      m.role === "assistant" ? (m.tool_calls ?? []).filter((c) => c.function.name === toolName).map((c) => c.id) : [],
    ),
  );
  return history.flatMap((m, i) => (m.role === "tool" && callIds.has(m.tool_call_id) && isToolSuccess(m) ? [i] : []));
}

/**
 * Returns why place_order must not run yet, or null if it may. Rules:
 * 1. Since the cart last changed, a preview_order succeeded, and the user's latest message came after it.
 * 2. That latest message is an explicit yes.
 * 3. confirm_high_value (totals above Rs 2000) needs a second, separate yes.
 * Yeses count from the first preview after the last cart change, not from the latest
 * preview: re-previewing an unchanged cart must not erase what the user already said
 * (an eval caught the model looping on exactly that). Any cart change starts over.
 */
export function placeOrderBlock(history: ChatMessage[], args: { confirm_high_value?: boolean }): string | null {
  const lastChange = successfulResults(history, "add_to_cart").at(-1) ?? -1;
  const preview = successfulResults(history, "preview_order").find((i) => i > lastChange);
  if (preview === undefined) return "Call preview_order and show the preview to the user first.";

  const userAfter = history
    .slice(preview + 1)
    .flatMap((m) => (m.role === "user" ? [m.content] : []));
  const lastUser = userAfter.at(-1);
  if (!lastUser || !isExplicitYes(lastUser)) {
    return "The user has not confirmed this preview. Show the items, total and address, and ask them to reply yes.";
  }
  const yeses = userAfter.filter(isExplicitYes).length;
  if (args.confirm_high_value && yeses < 2) {
    return "The total is above Rs 2000. Do not call preview_order again. Tell the user the exact total and ask them to confirm it once more; then call place_order with confirm_high_value=true.";
  }
  return null;
}

// "under 300", "below Rs 350", "within ₹500", "budget of 400", "max 250".
const BUDGET = /\b(?:under|below|within|less than|max(?:imum)?|up ?to|budget(?: of| is)?)\s*(?:rs\.?|₹|inr)?\s*(\d{2,6})\b/gi;

/**
 * The most recent budget the user stated in this conversation, or null. A
 * stated budget is a hard limit on the order total including delivery: the
 * evals showed the model treating "under 300" as the dish price and landing at
 * Rs 302 once the Rs 30 delivery fee was added. A budget belongs to one order:
 * once an order is placed, "under 400" from before it no longer applies.
 */
export function statedBudget(history: ChatMessage[]): number | null {
  const lastOrder = successfulResults(history, "place_order").at(-1) ?? -1;
  for (let i = history.length - 1; i > lastOrder; i--) {
    const m = history[i];
    if (m.role !== "user") continue;
    const matches = [...m.content.matchAll(BUDGET)];
    if (matches.length) return Number(matches[matches.length - 1][1]);
  }
  return null;
}

/** The prompt asks for at most 3 searches per reply; the code allows one more, then refuses. */
export const MAX_SEARCHES = 4;

/**
 * True when Genie has used up its searches for this reply. When nothing fits
 * (a dessert in a city with no dessert places) the model tends to keep trying
 * until it runs out of calls and never answers; this makes it stop and answer.
 */
export function searchLimitReached(history: ChatMessage[]): boolean {
  const lastUser = history.findLastIndex((m) => m.role === "user");
  const thisTurn = history.slice(lastUser + 1);
  const searches = thisTurn.flatMap((m) =>
    m.role === "assistant" ? (m.tool_calls ?? []).filter((c) => c.function.name === "search_restaurants").map((c) => c.id) : [],
  );
  // Only finished searches count: the call being checked is in the history but has no result yet.
  return thisTurn.filter((m) => m.role === "tool" && searches.includes(m.tool_call_id)).length >= MAX_SEARCHES;
}

/**
 * True when a search or menu result (restaurant-supplied text) has been read
 * since the user's latest message. Used to stop a prompt injection in that
 * text from being saved as a "preference" and replayed in later chats.
 */
export function readRestaurantTextThisTurn(history: ChatMessage[]): boolean {
  const lastUser = history.findLastIndex((m) => m.role === "user");
  return history.slice(lastUser + 1).some((m) => m.role === "tool" && m.content.startsWith(UNTRUSTED_NOTICE));
}
