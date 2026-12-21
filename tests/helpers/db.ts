import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import path from "node:path";
import { seedDataset } from "@/db/dataset";
import * as schema from "@/db/schema";
import type { Db } from "@/db/types";
import { createUser, type ProfileInput } from "@/domain/users";
import * as fixtures from "./fixtures";

/** Fresh in-memory Postgres (PGlite) with the real migrations and the fixture catalogue. */
export async function createTestDb(): Promise<Db> {
  const db = drizzle(new PGlite(), { schema });
  await migrate(db, { migrationsFolder: path.resolve(__dirname, "../../drizzle") });
  await seedDataset(db, fixtures);
  return db;
}

let counter = 0;
export function makeUser(db: Db, profile: Partial<ProfileInput> = {}) {
  counter += 1;
  return createUser(db, {
    email: `user${counter}@test.local`,
    passwordHash: null,
    diet: "nonveg",
    allergens: [],
    city: "Bengaluru",
    address: "12 Test Street, Bengaluru",
    ...profile,
  });
}
