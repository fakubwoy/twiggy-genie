import { io } from "next/cache";
import { getDb } from "@/db/client";
import { sessionUser } from "@/lib/auth/session";
import { publicUser } from "@/lib/user-view";

/**
 * The signed-in user for server components, or null. Reads the session cookie,
 * so with Cache Components on, callers must sit inside a <Suspense> boundary.
 */
export async function currentUser() {
  // The token expiry check reads the clock (new Date()). io() tells Next that what
  // follows runs per request, so it never tries to prerender a timestamp.
  await io();
  const user = await sessionUser(getDb());
  return user ? publicUser(user) : null;
}

export type PublicUser = NonNullable<Awaited<ReturnType<typeof currentUser>>>;
