/**
 * Minimal streaming client for OpenAI-compatible chat completion APIs. Groq
 * and Gemini both expose this format, so one ~150 line client covers both
 * and the provider is a config switch (GENIE_PROVIDER / GENIE_MODEL).
 */

export interface ToolCall {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
  // Gemini attaches a thought signature here that must be sent back unchanged
  // on the next request, so unknown fields on a tool call are kept as they are.
  [extra: string]: unknown;
}

export type ChatMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: ToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };

export interface ToolSpec {
  type: "function";
  function: { name: string; description: string; parameters: object };
}

export interface Usage {
  inputTokens: number;
  outputTokens: number; // includes hidden reasoning ("thinking") tokens, which are billed as output
}

export interface LlmConfig {
  provider: "groq" | "gemini";
  model: string;
  baseUrl: string;
  apiKey: string;
  /** "none" | "low" | "medium" | "high": caps hidden thinking, which is billed as output. Unset = provider default. */
  reasoningEffort?: string;
}

const PROVIDERS = {
  groq: { baseUrl: "https://api.groq.com/openai/v1", keyVar: "GROQ_API_KEY", model: "openai/gpt-oss-120b" },
  gemini: {
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    keyVar: "GEMINI_API_KEY",
    model: "gemini-3.5-flash-lite",
  },
} as const;

export function llmConfig(env: NodeJS.ProcessEnv = process.env): LlmConfig {
  const provider = (env.GENIE_PROVIDER ?? "gemini") as LlmConfig["provider"];
  const p = PROVIDERS[provider];
  if (!p) throw new Error(`GENIE_PROVIDER must be one of: ${Object.keys(PROVIDERS).join(", ")}`);
  const apiKey = env[p.keyVar];
  if (!apiKey) throw new Error(`${p.keyVar} is not set`);
  return {
    provider,
    model: env.GENIE_MODEL || p.model,
    baseUrl: p.baseUrl,
    apiKey,
    reasoningEffort: env.GENIE_REASONING || undefined,
  };
}

/**
 * One model call. Text is passed to onText as it streams in; tool calls arrive
 * in fragments (name first, then the JSON arguments in pieces) and are joined
 * here. Returns the complete assistant message and token usage.
 */
export async function streamChat(
  cfg: LlmConfig,
  req: { messages: ChatMessage[]; tools: ToolSpec[] },
  onText: (delta: string) => void,
): Promise<{ message: Extract<ChatMessage, { role: "assistant" }>; usage: Usage }> {
  const res = await postWithRetry(cfg, {
    model: cfg.model,
    messages: req.messages,
    tools: req.tools,
    stream: true,
    stream_options: { include_usage: true },
    ...(cfg.reasoningEffort ? { reasoning_effort: cfg.reasoningEffort } : {}),
  });

  let content = "";
  const calls: ToolCall[] = [];
  let usage: Usage = { inputTokens: 0, outputTokens: 0 };

  for await (const data of sseData(res.body!)) {
    const chunk = JSON.parse(data);
    if (chunk.usage) {
      const input = chunk.usage.prompt_tokens ?? 0;
      // Gemini leaves thinking tokens out of completion_tokens but counts them in total_tokens.
      const output = Math.max(chunk.usage.completion_tokens ?? 0, (chunk.usage.total_tokens ?? 0) - input);
      // Gemini's implicit cache bills a repeated prompt prefix at about 10%, but this
      // OpenAI-compatible endpoint does not report it, so inputTokens is an upper bound.
      usage = { inputTokens: input, outputTokens: output };
    }
    const delta = chunk.choices?.[0]?.delta;
    if (!delta) continue;
    if (delta.content) {
      content += delta.content;
      onText(delta.content);
    }
    for (const part of delta.tool_calls ?? []) {
      const i = part.index ?? calls.length;
      const { function: fn, ...rest } = part;
      delete rest.index;
      calls[i] ??= { id: "", type: "function", function: { name: "", arguments: "" } };
      Object.assign(calls[i], rest); // id, type, and provider extras such as Gemini's signature
      calls[i].function.name += fn?.name ?? "";
      calls[i].function.arguments += fn?.arguments ?? "";
    }
  }

  const toolCalls = calls.filter(Boolean).map((c, i) => ({ ...c, id: c.id || `call_${i}` }));
  return {
    message: { role: "assistant", content: content || null, ...(toolCalls.length ? { tool_calls: toolCalls } : {}) },
    usage,
  };
}

/** Free-tier APIs rate-limit often; retry 429 and 5xx a few times with backoff before giving up. */
async function postWithRetry(cfg: LlmConfig, body: object): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: "POST",
      headers: { authorization: `Bearer ${cfg.apiKey}`, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.ok && res.body) return res;
    const retryable = res.status === 429 || res.status >= 500;
    if (!retryable || attempt >= 3) {
      const text = (await res.text()).slice(0, 300);
      throw new Error(`${cfg.provider} ${res.status}: ${text}`);
    }
    const wait = Number(res.headers.get("retry-after")) * 1000 || 1000 * 2 ** attempt;
    await new Promise((r) => setTimeout(r, Math.min(wait, 15_000)));
  }
}

/** Yields the payload of each `data:` line of a Server-Sent Events stream, until [DONE]. */
async function* sseData(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true }); // stream: a UTF-8 character may span two chunks
    const lines = buffer.split("\n");
    buffer = lines.pop()!; // keep a partial last line for the next chunk
    for (const line of lines) {
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (data === "[DONE]") return;
      if (data) yield data;
    }
  }
}
