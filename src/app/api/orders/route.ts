import { getDb } from "@/db/client";
import { placeOrder } from "@/domain/checkout";
import { placeOrderInput, toPlaceOrder } from "@/domain/inputs";
import { listOrders } from "@/domain/orders";
import { json, readJson, requireUser, route } from "@/lib/http";

export const GET = route(async (request: Request) => json({ orders: await listOrders(getDb(), await requireUser(request)) }));

// POST /api/orders {"confirmation_id":"cnf_...","confirm_high_value":false}
export const POST = route(async (request: Request) => {
  const user = await requireUser(request);
  const input = await readJson(request, placeOrderInput);
  return json(await placeOrder(getDb(), user, toPlaceOrder(input)), 201);
});
