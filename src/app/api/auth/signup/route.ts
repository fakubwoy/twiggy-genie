import { z } from "zod";
import { getDb } from "@/db/client";
import { createUser, profileInput } from "@/domain/users";
import { startSession } from "@/lib/auth/session";
import { hashPassword } from "@/lib/auth/password";
import { json, readJson, route } from "@/lib/http";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { publicUser } from "@/lib/user-view";

const body = profileInput.extend({
  email: z.email().max(200),
  password: z.string().min(8).max(200),
  address: z.string().min(3).max(300),
});

export const POST = route(async (request: Request) => {
  rateLimit(`signup:${clientIp(request)}`, 20, 60 * 60_000);
  const { password, ...input } = await readJson(request, body);
  const db = getDb();
  const user = await createUser(db, { ...input, passwordHash: await hashPassword(password) });
  await startSession(db, user.id);
  return json({ user: publicUser(user) }, 201);
});
