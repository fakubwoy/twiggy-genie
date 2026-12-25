import type { User } from "@/db/schema";

/** The user fields safe to send to a browser (never the password hash). */
export function publicUser(user: User) {
  return {
    id: user.id,
    email: user.email,
    guest: user.passwordHash === null, // "Try it now" accounts have no password
    name: user.name,
    address: user.address,
    city: user.city,
    diet: user.diet,
    allergens: user.allergens,
    default_budget: user.defaultBudget,
  };
}
