import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/db/types";
import { DomainError } from "@/domain/errors";
import { createGuest, profilePatch, updateProfile } from "@/domain/users";
import { publicUser } from "@/lib/user-view";
import { createTestDb, makeUser } from "./helpers/db";

let db: Db;
beforeAll(async () => {
  db = await createTestDb();
});

describe("profile edits", () => {
  it("changes only the fields that are sent", async () => {
    const user = await makeUser(db, { diet: "nonveg", allergens: ["peanuts"] });
    const updated = await updateProfile(db, user.id, profilePatch.parse({ diet: "veg" }));
    expect(updated.diet).toBe("veg");
    // Regression: a default of [] in the schema used to wipe allergens here.
    expect(updated.allergens).toEqual(["peanut"]);
    expect(updated.address).toBe(user.address);
  });

  it("normalises allergens and moves the user to the new city's reference point", async () => {
    const user = await makeUser(db);
    const updated = await updateProfile(db, user.id, { allergens: ["Milk", "nuts"], city: "bombay" });
    expect(updated.allergens).toEqual(["dairy", "peanut", "tree_nut"]);
    expect(updated.city).toBe("Mumbai");
    expect(updated.lat).not.toBe(user.lat);
  });

  it("takes the budget under both names, and null removes it", async () => {
    const user = await makeUser(db);
    const save = async (body: unknown) => (await updateProfile(db, user.id, profilePatch.parse(body))).defaultBudget;
    expect(await save({ budget: 400 })).toBe(400);
    expect(await save({ default_budget: 500 })).toBe(500);
    expect(await save({ city: "Pune" })).toBe(500);
    expect(await save({ default_budget: null })).toBeNull();
  });

  it("refuses a field it does not know instead of ignoring it", () => {
    expect(profilePatch.safeParse({ alergens: ["peanut"] }).success).toBe(false);
  });

  it("rejects a city Twiggy does not serve", async () => {
    const user = await makeUser(db);
    await expect(updateProfile(db, user.id, { city: "Atlantis" })).rejects.toBeInstanceOf(DomainError);
  });
});

describe("guest accounts", () => {
  it("gives every visitor their own account without a password", async () => {
    const db = await createTestDb();
    const [a, b] = [await createGuest(db, "jain"), await createGuest(db, "nonveg")];
    expect(a.id).not.toBe(b.id);
    expect(a).toMatchObject({ diet: "jain", passwordHash: null, city: "Bengaluru" });
    expect(publicUser(a)).toMatchObject({ guest: true });
  });
});
