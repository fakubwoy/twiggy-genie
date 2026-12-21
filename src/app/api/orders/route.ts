import { getDb } from "@/db/client";
import { placeOrder } from "@/domain/checkout";
import { placeOrderInput, toPlaceOrder } from "@/domain/inputs";
import { listOrders } from "@/domain/orders";
import { json, readJson, requireUser, route } from "@/lib/http";

// GET /api/orders?limit=1 returns just the latest order (the chat page uses it on load).
export const GET = route(async (request: Request) => {
  const user = await requireUser(request);
  const limit = Math.min(Math.max(Number(new URL(request.url).searchParams.get("limit")) || 20, 1), 20);
  return json({ orders: await listOrders(getDb(), user, new Date(), limit) });
});

// POST /api/orders {"confirmation_id":"cnf_...","confirm_high_value":false}
export const POST = route(async (request: Request) => {
  const user = await requireUser(request);
  const input = await readJson(request, placeOrderInput);
  return json(await placeOrder(getDb(), user, toPlaceOrder(input)), 201);
});
