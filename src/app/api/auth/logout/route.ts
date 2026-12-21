import { getDb } from "@/db/client";
import { endSession } from "@/lib/auth/session";
import { json, route } from "@/lib/http";

export const POST = route(async () => {
  await endSession(getDb());
  return json({ ok: true });
});
