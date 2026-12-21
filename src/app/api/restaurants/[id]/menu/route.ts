import { getDb } from "@/db/client";
import { getMenu } from "@/domain/catalog";
import { json, requireUser, route } from "@/lib/http";

export const GET = route(async (request: Request, ctx: RouteContext<"/api/restaurants/[id]/menu">) => {
  const user = await requireUser(request);
  const { id } = await ctx.params;
  return json(await getMenu(getDb(), user, id));
});
