import { getDb } from "@/db/client";
import { trackOrder } from "@/domain/orders";
import { json, requireUser, route } from "@/lib/http";

export const GET = route(async (request: Request, ctx: RouteContext<"/api/orders/[id]">) => {
  const user = await requireUser(request);
  const { id } = await ctx.params;
  return json(await trackOrder(getDb(), user, id));
});
