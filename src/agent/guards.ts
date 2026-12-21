import type { ChatMessage } from "./llm";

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

/** Index of the last successful preview_order result in the history, or -1. */
function lastPreviewIndex(history: ChatMessage[]): number {
  const previewCallIds = new Set(
    history.flatMap((m) =>
      m.role === "assistant" ? (m.tool_calls ?? []).filter((c) => c.function.name === "preview_order").map((c) => c.id) : [],
    ),
  );
  for (let i = history.length - 1; i >= 0; i--) {
    const m = history[i];
    if (m.role === "tool" && previewCallIds.has(m.tool_call_id) && isToolSuccess(m)) return i;
  }
  return -1;
}

/**
 * Returns why place_order must not run yet, or null if it may. Rules:
 * 1. A successful preview_order exists, and the user's latest message came after it.
 * 2. That latest message is an explicit yes.
 * 3. confirm_high_value (totals above Rs 2000) needs a second, separate yes after the preview.
 */
export function placeOrderBlock(history: ChatMessage[], args: { confirm_high_value?: boolean }): string | null {
  const preview = lastPreviewIndex(history);
  if (preview === -1) return "Call preview_order and show the preview to the user first.";

  const userAfter = history
    .slice(preview + 1)
    .flatMap((m) => (m.role === "user" ? [m.content] : []));
  const lastUser = userAfter.at(-1);
  if (!lastUser || !isExplicitYes(lastUser)) {
    return "The user has not confirmed this preview. Show the items, total and address, and ask them to reply yes.";
  }
  const yeses = userAfter.filter(isExplicitYes).length;
  if (args.confirm_high_value && yeses < 2) {
    return "The total is above Rs 2000. Tell the user the exact total and ask them to confirm it once more before using confirm_high_value.";
  }
  return null;
}
