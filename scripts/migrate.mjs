// Applies the SQL migrations in ./drizzle. Plain JavaScript (no tsx) because
// production runs it on every start: `npm start` migrates, then serves.
// Drizzle records applied migrations, so running it again is a no-op.
import { existsSync } from "node:fs";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

// Locally DATABASE_URL comes from .env.local; a variable already set (as on Railway) wins.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set");
  process.exit(1);
}
const client = postgres(url, { max: 1, onnotice: () => {} });
try {
  await migrate(drizzle(client), { migrationsFolder: "drizzle" });
  console.log("Migrations applied");
} finally {
  await client.end();
}
