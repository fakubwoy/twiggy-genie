import type { ChatMessage } from "./llm";

/** What the chat UI shows: the same shape whether it comes from history or a live stream. */
export type TranscriptItem =
  | { kind: "user"; text: string }
  | { kind: "assistant"; text: string }
  | { kind: "tool"; id: string; name: string; args: unknown; ok?: boolean; result?: unknown };

/** Strips the untrusted-data notice line and parses the JSON a tool message holds. */
export function parseToolContent(content: string): { ok: boolean; result: unknown } {
  const json = content.startsWith("{") ? content : content.slice(content.indexOf("\n") + 1);
  try {
    const data = JSON.parse(json);
    return "error" in data ? { ok: false, result: data.error } : { ok: true, result: data };
  } catch {
    return { ok: false, result: { message: content } };
  }
}

/** Turns stored LLM messages into display items, pairing each tool call with its result. */
export function toTranscript(messages: ChatMessage[]): TranscriptItem[] {
  const items: TranscriptItem[] = [];
  const toolItems = new Map<string, Extract<TranscriptItem, { kind: "tool" }>>();
  for (const m of messages) {
    if (m.role === "user") items.push({ kind: "user", text: m.content });
    if (m.role === "assistant") {
      if (m.content) items.push({ kind: "assistant", text: m.content });
      for (const call of m.tool_calls ?? []) {
        let args: unknown = {};
        try {
          args = JSON.parse(call.function.arguments || "{}");
        } catch {}
        const item = { kind: "tool" as const, id: call.id, name: call.function.name, args };
        toolItems.set(call.id, item);
        items.push(item);
      }
    }
    if (m.role === "tool") {
      const item = toolItems.get(m.tool_call_id);
      if (item) Object.assign(item, parseToolContent(m.content));
    }
  }
  return items;
}
