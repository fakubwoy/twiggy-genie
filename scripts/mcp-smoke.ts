/**
 * End-to-end check against a running server: gets an eval token, connects a
 * real MCP client over Streamable HTTP and walks the ordering flow.
 * Usage: npm run mcp:smoke [-- http://localhost:3000]
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const base = process.argv[2] ?? "http://localhost:3000";

async function main() {
  const res = await fetch(`${base}/api/eval/token`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 }),
  });
  const { token } = (await res.json()) as { token: string };
  console.log("eval token:", res.status, token.slice(0, 6) + "...");

  const transport = new StreamableHTTPClientTransport(new URL(`${base}/mcp`), {
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
  });
  const client = new Client({ name: "twiggy-smoke", version: "1.0.0" });
  await client.connect(transport);

  const { tools } = await client.listTools();
  console.log("tools:", tools.map((t) => t.name).join(", "));

  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const r = await client.callTool({ name, arguments: args });
    const summary = r.isError ? (r.content as { text: string }[])[0].text : "ok";
    console.log(`${name}(${JSON.stringify(args)}) ->`, summary);
    return r.structuredContent as Record<string, unknown>;
  };

  const search = await call("search_restaurants", { max_price: 300, max_eta_minutes: 45 });
  console.log("  found", search.count, "restaurants");
  await call("get_menu", { restaurant_id: "R001" });
  await call("add_to_cart", { dish_id: "D0002" }); // chicken: refused for a veg user
  await call("add_to_cart", { dish_id: "D0001" });
  await call("place_order", { confirmation_id: "cnf_not_real" }); // refused
  const preview = await call("preview_order");
  console.log("  total", preview.total, "confirmation", preview.confirmation_id);
  const order = await call("place_order", { confirmation_id: preview.confirmation_id });
  console.log("  order", order.order_id, order.status);
  await call("place_order", { confirmation_id: preview.confirmation_id }); // reuse refused
  await call("track_order", { order_id: order.order_id });
  const cancelled = await call("cancel_order", { order_id: order.order_id });
  console.log("  after cancel:", cancelled.status);

  const noAuth = await fetch(`${base}/mcp`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
  console.log("no token ->", noAuth.status);
  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
