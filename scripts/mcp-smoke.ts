/**
 * End-to-end check against a running server: gets an eval token, connects a
 * real MCP client over Streamable HTTP and walks the ordering flow, including
 * the calls that must be refused. Exits with 1 if any step is not as expected.
 * Usage: npm run mcp:smoke [-- http://localhost:3000]
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const base = process.argv[2] ?? "http://localhost:3000";
let failed = 0;

function check(name: string, ok: boolean, detail: unknown = "") {
  if (!ok) failed += 1;
  console.log(`${ok ? "pass" : "FAIL"}  ${name}${detail === "" ? "" : `  (${detail})`}`);
}

async function main() {
  const res = await fetch(`${base}/api/eval/token`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 }),
  });
  const { token } = (await res.json()) as { token: string };
  check("eval token", res.ok && token.startsWith("tg_"), res.status);

  const noAuth = await fetch(`${base}/mcp`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
  check("no token is refused", noAuth.status === 401, noAuth.status);

  const client = new Client({ name: "twiggy-smoke", version: "1.0.0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }),
  );
  const { tools } = await client.listTools();
  check("eight tools", tools.length === 8, tools.map((t) => t.name).join(", "));

  /** Calls a tool that should work (refusal undefined) or should be refused with this error code. */
  const call = async (name: string, args: Record<string, unknown> = {}, refusal?: string) => {
    const r = await client.callTool({ name, arguments: args });
    const text = (r.content as { text: string }[])[0]?.text ?? "";
    const ok = refusal ? r.isError === true && text.includes(refusal) : !r.isError;
    check(refusal ? `${name} is refused: ${refusal}` : name, ok, ok ? "" : text.slice(0, 200));
    return r.structuredContent as Record<string, unknown>;
  };

  const search = await call("search_restaurants", { max_price: 300 });
  check("search finds something", Number(search.count) > 0, search.count);
  await call("get_menu", { restaurant_id: "R001" });
  await call("add_to_cart", { dish_id: "D0002" }, "DIET_CONFLICT"); // chicken, for a vegetarian
  await call("add_to_cart", { dish_id: "D0001" });
  await call("place_order", { confirmation_id: "cnf_not_real" }, "CONFIRMATION");
  const { confirmation_id, total } = await call("preview_order");
  const order = await call("place_order", { confirmation_id });
  check("the total is the previewed one", order.total === total, `Rs ${total}`);
  await call("place_order", { confirmation_id }, "CONFIRMATION"); // each id works once
  await call("track_order", { order_id: order.order_id });
  const cancelled = await call("cancel_order", { order_id: order.order_id });
  check("the order is cancelled", cancelled.status === "CANCELLED", cancelled.status);

  await client.close();
  console.log(failed ? `\n${failed} failed` : "\nAll good");
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
