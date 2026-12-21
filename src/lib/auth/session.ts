import { cookies } from "next/headers";
import type { User } from "@/db/schema";
import type { Db } from "@/db/types";
import { issueToken, revokeToken, userForToken } from "./tokens";

export const SESSION_COOKIE = "tg_session";
const SESSION_DAYS = 7;

export async function startSession(db: Db, userId: string): Promise<void> {
  const token = await issueToken(db, userId, "session", SESSION_DAYS);
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true, // not readable from JavaScript, so XSS cannot steal it
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax", // not sent on cross-site POSTs, which blocks CSRF on our JSON routes
    path: "/",
    maxAge: SESSION_DAYS * 86_400,
  });
}

export async function sessionUser(db: Db): Promise<User | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return token ? userForToken(db, token, "session") : null;
}

export async function endSession(db: Db): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) await revokeToken(db, token);
  store.delete(SESSION_COOKIE);
}
