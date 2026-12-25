import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseArgs, TOOL_SPECS } from "@/agent/genie";
import { llmConfig, streamChat, type LlmConfig } from "@/agent/llm";

const cfg: LlmConfig = { provider: "groq", model: "big", fallbackModel: "small", baseUrl: "http://llm.test", apiKey: "k" };

/** A streamed answer in the format Groq and Gemini share. */
function answer(...deltas: object[]): Response {
  const lines = deltas.map((delta) => `data: ${JSON.stringify({ choices: [{ delta }] })}\n\n`);
  return new Response([...lines, "data: [DONE]\n\n"].join(""), { status: 200 });
}
const busy = (retryAfter = "0.001") => new Response("rate limited", { status: 429, headers: { "retry-after": retryAfter } });

/** Replies with the given responses in order and records which model each request asked for. */
function mockFetch(...replies: (Response | Error)[]): string[] {
  const models: string[] = [];
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    models.push(JSON.parse(init.body as string).model);
    const next = replies.shift()!;
    if (next instanceof Error) throw next;
    return next;
  });
  return models;
}
const ask = (config = cfg) => streamChat(config, { messages: [{ role: "user", content: "hi" }], tools: [] }, () => {});

beforeEach(() => vi.useRealTimers());
afterEach(() => vi.unstubAllGlobals());

describe("model calls that fail", () => {
  it("switches to the fallback model as soon as the main one is rate limited", async () => {
    const models = mockFetch(busy("60"), answer({ content: "hello" })); // 60 s: waiting would time this test out
    expect(await ask()).toMatchObject({ message: { content: "hello" }, model: "small" });
    expect(models).toEqual(["big", "small"]);
  });

  it("goes back to the main model when both are busy, then gives up with the last error", async () => {
    const models = mockFetch(busy(), busy(), busy(), busy());
    await expect(ask()).rejects.toThrow(/429/);
    expect(models).toEqual(["big", "small", "big", "small"]);
  });

  it("survives a network error and a tool call the provider could not parse", async () => {
    mockFetch(new Error("socket closed"), answer({ content: "a" }));
    expect((await ask()).message.content).toBe("a");
    mockFetch(new Response('{"error":{"code":"tool_use_failed"}}', { status: 400 }), answer({ content: "b" }));
    expect((await ask()).message.content).toBe("b");
  });

  it("does not retry a request that can never work, such as a wrong key", async () => {
    const models = mockFetch(new Response("bad key", { status: 401 }));
    await expect(ask()).rejects.toThrow(/401/);
    expect(models).toHaveLength(1);
  });
});

describe("options the model leaves blank", () => {
  const search = TOOL_SPECS.find((t) => t.function.name === "search_restaurants")!.function.parameters as {
    properties: Record<string, { type: unknown }>;
  };
  const add = TOOL_SPECS.find((t) => t.function.name === "add_to_cart")!.function.parameters as typeof search;

  it("may be null for optional inputs only, so the provider does not reject the call", () => {
    expect(search.properties.cuisine.type).toEqual(["string", "null"]);
    expect(add.properties.dish_id.type).toBe("string");
  });

  it("are dropped before the tool runs", () => {
    const call = { id: "1", type: "function" as const, function: { name: "search_restaurants", arguments: '{"cuisine":null,"query":"dosa","limit":0}' } };
    expect(parseArgs(call)).toEqual({ query: "dosa", limit: 0 });
  });
});

describe("reading the stream", () => {
  it("logs an error that arrives inside the stream", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    mockFetch(new Response('event: error\ndata: {"error":{"code":"tool_use_failed"}}\n\n', { status: 200 }));
    expect((await ask()).message.content).toBeNull();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("tool_use_failed"));
    warn.mockRestore();
  });

  it("joins a tool call that arrives in pieces", async () => {
    mockFetch(
      answer(
        { tool_calls: [{ index: 0, id: "c1", type: "function", function: { name: "get_menu", arguments: '{"restau' } }] },
        { tool_calls: [{ index: 0, function: { arguments: 'rant_id":"R001"}' } }] },
      ),
    );
    const { message } = await ask();
    expect(message.tool_calls).toEqual([{ id: "c1", type: "function", function: { name: "get_menu", arguments: '{"restaurant_id":"R001"}' } }]);
  });
});

describe("llmConfig", () => {
  const env = (extra: Record<string, string>) => ({ NODE_ENV: "test", GROQ_API_KEY: "k", ...extra }) as NodeJS.ProcessEnv;
  it("has a fallback by default and can turn it off", () => {
    expect(llmConfig(env({}))).toMatchObject({ model: "openai/gpt-oss-120b", fallbackModel: "openai/gpt-oss-20b" });
    expect(llmConfig(env({ GENIE_FALLBACK_MODEL: "off" })).fallbackModel).toBeUndefined();
  });
});
