import { getDb } from "@/db/client";
import { cancelOrder } from "@/domain/orders";
import { json, requireUser, route } from "@/lib/http";

export const POST = route(async (request: Request, ctx: RouteContext<"/api/orders/[id]/cancel">) => {
  const user = await requireUser(request);
  const { id } = await ctx.params;
  return json(await cancelOrder(getDb(), user, id));
});
