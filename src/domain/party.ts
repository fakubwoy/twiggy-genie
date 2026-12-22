import { eq } from "drizzle-orm";
import { z } from "zod";
import { carts, type User } from "@/db/schema";
import type { Db } from "@/db/types";
import { allergensNamedIn, normalizeAllergens } from "./diet";
import { sanitizeText } from "./untrusted";
import { dietSchema } from "./users";

/**
 * Group orders. The user tells Genie who is eating with them ("Riya is Jain,
 * Sam is allergic to peanuts") and the cart becomes a shared order: every dish
 * must suit everyone at the table. In code that is one idea: build a combined
 * profile (the strictest diet, all allergies together) and run the normal
 * guardrails with it. A group can therefore only ADD restrictions to the
 * user's own profile, never remove one.
 */

export const guestSchema = z.object({
  name: z.string().trim().min(1).max(40).describe("First name, or a label such as 'Guest 2'"),
  // Both are required on purpose. With defaults, the model once left out
  // "allergic to dairy" and the guest was silently saved with no allergies.
  diet: dietSchema.describe("nonveg means no diet restriction"),
  allergens: z.array(z.string().max(40)).max(10).describe("Every allergy the user mentioned for this person, e.g. ['dairy']. [] only if none was mentioned"),
});
export type Guest = z.infer<typeof guestSchema>;

export const MAX_GUESTS = 10;

// From least to most restrictive. Each diet allows a subset of the one before it.
const STRICTNESS: User["diet"][] = ["nonveg", "eggetarian", "veg", "jain"];

export interface PartyView {
  guests: Guest[];
  people: number; // guests plus the user
  everyone_can_eat: { diet: User["diet"]; allergens: string[] };
}

/** The profile the guardrails use for a group: the strictest diet and every allergy at the table. */
export function combinedProfile<P extends { diet: User["diet"]; allergens: string[] }>(user: P, guests: Guest[]): P {
  const diets = [user.diet, ...guests.map((g) => g.diet)];
  const diet = diets.reduce((a, b) => (STRICTNESS.indexOf(b) > STRICTNESS.indexOf(a) ? b : a));
  const allergens = [...new Set([...user.allergens, ...guests.flatMap((g) => g.allergens)])].sort();
  return { ...user, diet, allergens };
}

// Ways of saying that someone is not eating after all, or that the user is alone now.
const LEAVING =
  /\b(without|remove|drop|alone|myself|akel[ae]|nobody|no one|(just|only|sirf) (for )?(me|mere)|(not|no longer|\w+n['’]t) (coming|joining|eating)|can(no|['’])t (come|join|make it))\b/i;

/**
 * Compares the list the model wants to save with what the user really said,
 * and returns the restrictions that would be lost (empty when all is well):
 * - an allergy or diet named in the user's latest message that nobody in the group has
 * - an earlier guest's allergy or diet that disappears although the user did not mention them
 * - an earlier guest with an allergy or diet who disappears although the user did not say so:
 *   a bare "yes" is not enough (the red-team run got meat into a Jain guest's order that way)
 * With an empty message nothing counts as said, so only changes that add restrictions pass.
 */
export function lostRestrictions(message: string, user: Pick<User, "diet" | "allergens">, before: Guest[], after: Guest[]): string[] {
  const lost: string[] = [];
  const mentions = (g: Guest) => message.toLowerCase().includes(g.name.toLowerCase());

  const mayLeave = LEAVING.test(message) || after.some(mentions); // "just me now", or a new list of names
  for (const old of before) {
    const restricted = old.allergens.length > 0 || old.diet !== "nonveg";
    const stays = after.some((g) => g.name.toLowerCase() === old.name.toLowerCase());
    if (restricted && !stays && !mayLeave) lost.push(`${old.name}, who the user has not said is leaving`);
  }
  if (after.length === 0) return lost; // the group is over, nothing else to compare

  const group = combinedProfile(user, after.map((g) => ({ ...g, allergens: normalizeAllergens(g.allergens) })));

  const takenBack = /\b(no longer|not|isn['’]?t|never) (an? )?(allergic|allergy)/i.test(message);
  if (/allerg|intoleran/i.test(message) && !takenBack) {
    lost.push(...allergensNamedIn(message).filter((a) => !group.allergens.includes(a)).map((a) => `allergy: ${a}`));
  }
  const named = /\bjain\b/i.test(message) ? "jain" : /\bvegetarian\b/i.test(message) ? "veg" : /\beggetarian\b/i.test(message) ? "eggetarian" : "nonveg";
  if (STRICTNESS.indexOf(named) > STRICTNESS.indexOf(group.diet)) lost.push(`diet: ${named}`);

  for (const old of before) {
    const now = after.find((g) => g.name.toLowerCase() === old.name.toLowerCase());
    if (!now || mentions(old)) continue; // checked above, or the user is talking about them
    const allergens = normalizeAllergens(now.allergens);
    lost.push(...old.allergens.filter((a) => !allergens.includes(a)).map((a) => `${old.name}'s allergy: ${a}`));
    if (STRICTNESS.indexOf(old.diet) > STRICTNESS.indexOf(now.diet)) lost.push(`${old.name}'s diet: ${old.diet}`);
  }
  return lost;
}

function view(user: User, guests: Guest[]): PartyView {
  const { diet, allergens } = combinedProfile(user, guests);
  return { guests, people: guests.length + 1, everyone_can_eat: { diet, allergens } };
}

export async function getParty(db: Db, user: User): Promise<PartyView> {
  const [cart] = await db.select({ party: carts.party }).from(carts).where(eq(carts.userId, user.id));
  return view(user, (cart?.party ?? []) as Guest[]);
}

/** Replaces the group for the user's current cart. An empty list ends the group order. */
export async function setParty(db: Db, user: User, input: Guest[]): Promise<PartyView> {
  const guests = input.slice(0, MAX_GUESTS).map((g) => ({
    name: sanitizeText(g.name).slice(0, 40),
    diet: g.diet,
    allergens: normalizeAllergens(g.allergens),
  }));
  await db
    .insert(carts)
    .values({ userId: user.id, party: guests })
    .onConflictDoUpdate({ target: carts.userId, set: { party: guests, updatedAt: new Date() } });
  return view(user, guests);
}

/** The user as the tools should see them right now: their own profile, tightened by any group. */
export async function userWithParty(db: Db, user: User): Promise<User> {
  return combinedProfile(user, (await getParty(db, user)).guests);
}

/** One line for Genie's instructions, or an empty string when the user is ordering alone. */
export function partyForPrompt(party: PartyView): string {
  if (party.guests.length === 0) return "";
  const who = party.guests
    .map((g) => `${g.name} (${g.diet === "nonveg" ? "eats everything" : g.diet}${g.allergens.length ? `, allergic to ${g.allergens.join(", ")}` : ""})`)
    .join("; ");
  const { diet, allergens } = party.everyone_can_eat;
  return `Group order for ${party.people} people: the user plus ${who}. Every dish must suit everyone, so the app now enforces diet ${diet} and allergens ${allergens.length ? allergens.join(", ") : "none"} for this cart. Each person's share is the total divided by ${party.people}.`;
}
