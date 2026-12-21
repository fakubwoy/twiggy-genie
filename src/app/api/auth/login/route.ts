import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { users } from "@/db/schema";
import { startSession } from "@/lib/auth/session";
import { verifyPassword } from "@/lib/auth/password";
import { HttpError, json, readJson, route } from "@/lib/http";
import { publicUser } from "@/lib/user-view";

const body = z.object({ email: z.string().max(200), password: z.string().max(200) });

export const POST = route(async (request: Request) => {
  const { email, password } = await readJson(request, body);
  const db = getDb();
  const [user] = await db.select().from(users).where(eq(users.email, email.trim().toLowerCase()));
  // One message for both cases so the endpoint does not reveal which emails exist.
  if (!user?.passwordHash || !(await verifyPassword(password, user.passwordHash))) {
    throw new HttpError(401, "Wrong email or password");
  }
  await startSession(db, user.id);
  return json({ user: publicUser(user) });
});
