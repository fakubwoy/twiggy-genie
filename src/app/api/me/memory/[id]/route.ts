import { getDb } from "@/db/client";
import { forgetNote } from "@/domain/memory";
import { HttpError, json, requireUser, route } from "@/lib/http";

// The user can always delete a note from their profile page.
export const DELETE = route(async (request: Request, ctx: RouteContext<"/api/me/memory/[id]">) => {
  const user = await requireUser(request);
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id)) throw new HttpError(400, "Invalid id");
  return json(await forgetNote(getDb(), user, id));
});
