import { z } from "zod";
import { getDb } from "@/db/client";
import { createGuest, dietSchema } from "@/domain/users";
import { startSession } from "@/lib/auth/session";
import { json, readJson, route } from "@/lib/http";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { publicUser } from "@/lib/user-view";

// "Try it now" on the landing page: a fresh account of the visitor's own, so two
// people trying the site never share a cart. It has no password, so it lives as
// long as the session cookie (7 days).
const body = z.object({ diet: dietSchema.default("nonveg") });

export const POST = route(async (request: Request) => {
  rateLimit(`guest:${clientIp(request)}`, 20, 60 * 60_000);
  const { diet } = await readJson(request, body);
  const db = getDb();
  const user = await createGuest(db, diet);
  await startSession(db, user.id);
  return json({ user: publicUser(user) }, 201);
});
