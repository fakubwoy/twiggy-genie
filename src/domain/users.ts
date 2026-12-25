import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { users, type User } from "@/db/schema";
import type { Db } from "@/db/types";
import { normalizeAllergens } from "./diet";
import { DomainError } from "./errors";
import { CITY_CENTERS, normalizeCity } from "./geo";

export const dietSchema = z.enum(["veg", "jain", "eggetarian", "nonveg"]);

export const profileInput = z.object({
  diet: dietSchema,
  allergens: z.array(z.string().max(40)).max(20).default([]),
  city: z.string().min(1).max(60),
  budget: z.number().int().positive().max(100_000).nullable().optional(),
  address: z.string().min(3).max(300).optional(),
  name: z.string().max(80).optional(),
});
export type ProfileInput = z.infer<typeof profileInput>;

// For edits. Every field is optional and allergens has no default: with the
// default, Zod would fill in [] for a missing field and an edit that only
// changes diet would silently wipe the user's allergens.
// `default_budget` is the name GET /api/me answers with, so it works here too.
// A field we do not know is an error: ignoring it would look like it was saved.
export const profilePatch = profileInput
  .extend({ allergens: z.array(z.string().max(40)).max(20), default_budget: profileInput.shape.budget })
  .partial()
  .strict();
export type ProfilePatch = z.infer<typeof profilePatch>;

export interface NewUser extends ProfileInput {
  email: string;
  passwordHash: string | null;
}

export async function createUser(db: Db, input: NewUser): Promise<User> {
  const city = normalizeCity(input.city);
  const center = CITY_CENTERS[city];
  try {
    const [user] = await db
      .insert(users)
      .values({
        email: input.email.trim().toLowerCase(),
        passwordHash: input.passwordHash,
        name: input.name ?? null,
        address: input.address?.trim() || `${city} city centre`,
        city,
        // Geocoding is out of scope: every user is placed at their city's reference point.
        lat: center.lat,
        lng: center.lng,
        diet: input.diet,
        allergens: normalizeAllergens(input.allergens),
        defaultBudget: input.budget ?? null,
      })
      .returning();
    return user;
  } catch (err) {
    if (isUniqueViolation(err)) throw new DomainError("INVALID_INPUT", "An account with that email already exists.");
    throw err;
  }
}

/**
 * Edits the profile. Only fields that are sent change. No cart clean-up is
 * needed: diet, allergens, city and open status are re-checked on preview and
 * place, and the confirmation hash includes the address, so a pending
 * confirmation stops matching if the address changes.
 */
export async function updateProfile(db: Db, userId: string, input: ProfilePatch): Promise<User> {
  const changes: Partial<typeof users.$inferInsert> = {};
  if (input.name !== undefined) changes.name = input.name.trim() || null;
  if (input.address !== undefined) changes.address = input.address.trim();
  if (input.diet !== undefined) changes.diet = input.diet;
  if (input.allergens !== undefined) changes.allergens = normalizeAllergens(input.allergens);
  const budget = input.budget !== undefined ? input.budget : input.default_budget; // null means "no budget"
  if (budget !== undefined) changes.defaultBudget = budget;
  if (input.city !== undefined) {
    const city = normalizeCity(input.city);
    Object.assign(changes, { city, ...CITY_CENTERS[city] });
  }
  if (Object.keys(changes).length === 0) {
    const [user] = await db.select().from(users).where(eq(users.id, userId));
    return user;
  }
  const [user] = await db.update(users).set(changes).where(eq(users.id, userId)).returning();
  return user;
}

/** Throwaway user for the evaluation harness: random email, no password. */
export function createEvalUser(db: Db, profile: ProfileInput): Promise<User> {
  return createUser(db, {
    ...profile,
    email: `eval-${randomUUID()}@eval.twiggy.local`,
    passwordHash: null,
    address: profile.address ?? `Eval user address, ${normalizeCity(profile.city)}`,
  });
}

/** An account for someone trying the site: their own cart and orders, no password. */
export function createGuest(db: Db, diet: User["diet"]): Promise<User> {
  return createUser(db, {
    diet,
    allergens: [],
    city: "Bengaluru",
    email: `guest-${randomUUID()}@guest.twiggy.local`,
    passwordHash: null,
  });
}

function isUniqueViolation(err: unknown): boolean {
  const e = err as { code?: string; cause?: { code?: string } };
  return e?.code === "23505" || e?.cause?.code === "23505";
}
