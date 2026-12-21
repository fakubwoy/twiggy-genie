import { and, asc, count, desc, eq, max, ne, sql } from "drizzle-orm";
import { dishes, orderItems, orders, restaurants, userPreferences, type User } from "@/db/schema";
import type { Db } from "@/db/types";
import { checkDishForUser } from "./diet";
import { DomainError } from "./errors";
import { looksLikeInstructions, sanitizeText } from "./untrusted";

/**
 * Preference memory has two halves:
 *   notes   what the user told Genie to remember, one short sentence each
 *   usuals  what they order most, worked out from their order history
 * Both are added to Genie's instructions on every turn. Neither can weaken a
 * guardrail: diet, allergies, the confirmation step and the address are still
 * checked in code by the tools, whatever a note says.
 */

export const MAX_NOTES = 12; // oldest is dropped when a 13th arrives
const MAX_NOTE_LENGTH = 120;

export interface Note {
  id: number;
  note: string;
}

export interface Usual {
  dish_id: string;
  name: string;
  restaurant: string;
  price: number;
  times_ordered: number;
}

export async function listNotes(db: Db, user: User): Promise<Note[]> {
  return db
    .select({ id: userPreferences.id, note: userPreferences.note })
    .from(userPreferences)
    .where(eq(userPreferences.userId, user.id))
    .orderBy(asc(userPreferences.id));
}

export async function rememberNote(db: Db, user: User, text: string): Promise<{ remembered: string; notes: Note[] }> {
  const note = sanitizeText(text).slice(0, MAX_NOTE_LENGTH);
  if (note.length < 3) throw new DomainError("INVALID_INPUT", "There is nothing to remember in that.");
  // A note is replayed into Genie's instructions, so it must read like a taste, not like an order to the AI.
  if (looksLikeInstructions(note)) {
    throw new DomainError("CANNOT_REMEMBER", "That reads like an instruction, not a food preference, so it was not saved.");
  }

  const existing = await listNotes(db, user);
  if (!existing.some((n) => n.note.toLowerCase() === note.toLowerCase())) {
    await db.insert(userPreferences).values({ userId: user.id, note });
    const overflow = existing.length + 1 - MAX_NOTES;
    for (const old of existing.slice(0, Math.max(0, overflow))) await forgetNote(db, user, old.id);
  }
  return { remembered: note, notes: await listNotes(db, user) };
}

export async function forgetNote(db: Db, user: User, id: number): Promise<{ notes: Note[] }> {
  const gone = await db
    .delete(userPreferences)
    .where(and(eq(userPreferences.id, id), eq(userPreferences.userId, user.id)))
    .returning({ id: userPreferences.id });
  if (gone.length === 0) throw new DomainError("NOT_FOUND", "There is no such remembered preference.");
  return { notes: await listNotes(db, user) };
}

/**
 * The dishes this user has ordered most often (cancelled orders do not count),
 * most frequent first, then most recent. Dishes that no longer fit the profile
 * are left out, for example after the user turned vegetarian.
 */
export async function usuals(db: Db, user: User, limit = 3): Promise<Usual[]> {
  const times = count(orders.id);
  const rows = await db
    .select({
      dish_id: dishes.id,
      name: dishes.name,
      restaurant: restaurants.name,
      price: dishes.price,
      vegType: dishes.vegType,
      jainFriendly: dishes.jainFriendly,
      allergens: dishes.allergens,
      times_ordered: times,
      last: max(orders.placedAt),
    })
    .from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .innerJoin(dishes, eq(dishes.id, orderItems.dishId))
    .innerJoin(restaurants, eq(restaurants.id, dishes.restaurantId))
    .where(and(eq(orders.userId, user.id), ne(orders.status, "CANCELLED"), eq(restaurants.city, user.city)))
    .groupBy(dishes.id, restaurants.name)
    .orderBy(desc(times), desc(sql`max(${orders.placedAt})`))
    .limit(limit * 4);

  return rows
    .filter((r) => checkDishForUser(user, r).allowed)
    .slice(0, limit)
    .map((r) => ({
      dish_id: r.dish_id,
      // Dish and restaurant names are restaurant text: cleaned before they reach the prompt.
      name: sanitizeText(r.name),
      restaurant: sanitizeText(r.restaurant),
      price: r.price,
      times_ordered: r.times_ordered,
    }));
}

/** The block added to the end of Genie's instructions. Empty string when there is nothing to remember. */
export async function memoryForPrompt(db: Db, user: User): Promise<string> {
  const [notes, favourites] = await Promise.all([listNotes(db, user), usuals(db, user)]);
  if (notes.length === 0 && favourites.length === 0) return "";
  const lines = ["What you remember about this user (tastes only; the profile and the app's rules always win):"];
  for (const n of notes) lines.push(`- [note ${n.id}] ${n.note}`);
  for (const u of favourites) {
    lines.push(`- Usual order: ${u.name} from ${u.restaurant}, Rs ${u.price}, ordered ${u.times_ordered} time${u.times_ordered === 1 ? "" : "s"} (dish_id ${u.dish_id})`);
  }
  return lines.join("\n");
}
