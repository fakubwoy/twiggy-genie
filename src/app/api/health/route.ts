import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";

/** For the platform's health check: 200 only if the app can reach the database. */
export async function GET() {
  try {
    await getDb().execute(sql`select 1`);
    return Response.json({ ok: true });
  } catch {
    return Response.json({ ok: false }, { status: 503 });
  }
}
