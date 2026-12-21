import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";
import type { Db } from "./types";

// Reuse one pool across hot reloads in dev and across warm serverless invocations.
const globalForDb = globalThis as unknown as { twiggyDb?: Db };

export function getDb(): Db {
  if (!globalForDb.twiggyDb) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    // prepare: false keeps us compatible with transaction-mode poolers (Neon, Supabase).
    const client = postgres(url, { max: 5, prepare: false });
    globalForDb.twiggyDb = drizzle(client, { schema });
  }
  return globalForDb.twiggyDb;
}
