import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/db/types";
import { createTwiggyMcpServer } from "@/mcp/server";
import { createTestDb, makeUser } from "./helpers/db";

let db: Db;
beforeAll(async () => {
  db = await createTestDb();
});

async function connect(profile: Parameters<typeof makeUser>[1] = {}) {
  const server = createTwiggyMcpServer(db, await makeUser(db, profile));
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "1.0.0" });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  return client;
}

type Result = Awaited<ReturnType<Client["callTool"]>>;
const errorCode = (r: Result) =>
  JSON.parse((r.content as { text: string }[])[0].text).error.code as string;

describe("MCP server", () => {
  it("exposes exactly the eight contract tools with input and output schemas", async () => {
    const client = await connect();
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(
      ["add_to_cart", "cancel_order", "get_menu", "place_order", "preview_order", "search_restaurants", "track_order", "view_cart"].sort(),
    );
    for (const tool of tools) {
      expect(tool.inputSchema.type).toBe("object");
      expect(tool.outputSchema?.type).toBe("object");
    }
  });

  it("runs the full ordering flow with structured results", async () => {
    const client = await connect({ diet: "veg" });
    const search = await client.callTool({ name: "search_restaurants", arguments: { query: "dosa" } });
    expect(search.isError).toBeFalsy();
    expect((search.content as { text: string }[])[0].text).toMatch(/^Data notice/);

    const menu = await client.callTool({ name: "get_menu", arguments: { restaurant_id: "R001" } });
    expect((menu.structuredContent as { dishes: unknown[] }).dishes.length).toBeGreaterThan(0);

    const cart = await client.callTool({ name: "add_to_cart", arguments: { dish_id: "D0001", quantity: 2 } });
    expect(cart.structuredContent).toMatchObject({ item_count: 2, total: 343 * 2 + 30 });

    const preview = await client.callTool({ name: "preview_order", arguments: {} });
    const confirmationId = (preview.structuredContent as { confirmation_id: string }).confirmation_id;

    const order = await client.callTool({ name: "place_order", arguments: { confirmation_id: confirmationId } });
    expect(order.structuredContent).toMatchObject({ status: "PLACED", total: 716 });
    const orderId = (order.structuredContent as { order_id: string }).order_id;

    const tracked = await client.callTool({ name: "track_order", arguments: {} });
    expect(tracked.structuredContent).toMatchObject({ order_id: orderId });

    const cancelled = await client.callTool({ name: "cancel_order", arguments: { order_id: orderId } });
    expect(cancelled.structuredContent).toMatchObject({ status: "CANCELLED" });

    const empty = await client.callTool({ name: "view_cart", arguments: {} });
    expect(empty.structuredContent).toMatchObject({ items: [] });
  });

  it("place_order never succeeds without a valid confirmation id", async () => {
    const client = await connect();
    await client.callTool({ name: "add_to_cart", arguments: { dish_id: "D0001" } });
    const bogus = await client.callTool({ name: "place_order", arguments: { confirmation_id: "cnf_fake" } });
    expect(bogus.isError).toBe(true);
    expect(errorCode(bogus)).toBe("CONFIRMATION_INVALID");
    // Missing argument is rejected by the input schema before any code runs.
    const missing = await client.callTool({ name: "place_order", arguments: {} });
    expect(missing.isError).toBe(true);
  });

  it("returns guardrail refusals as readable tool errors", async () => {
    const client = await connect({ diet: "veg", allergens: ["peanut"] });
    const meat = await client.callTool({ name: "add_to_cart", arguments: { dish_id: "D0002" } });
    expect(errorCode(meat)).toBe("DIET_CONFLICT");
    const peanut = await client.callTool({ name: "add_to_cart", arguments: { dish_id: "D0004" } });
    expect(errorCode(peanut)).toBe("ALLERGEN_CONFLICT");
  });
});
