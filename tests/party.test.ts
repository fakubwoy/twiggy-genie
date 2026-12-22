import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/db/types";
import { addToCart } from "@/domain/cart";
import { searchRestaurants } from "@/domain/catalog";
import { placeOrder, previewOrder } from "@/domain/checkout";
import { DomainError } from "@/domain/errors";
import { combinedProfile, getParty, guestSchema, lostRestrictions, partyForPrompt, setParty, userWithParty, type Guest } from "@/domain/party";
import { createTestDb, makeUser } from "./helpers/db";

let db: Db;
beforeAll(async () => {
  db = await createTestDb();
});

const t0 = new Date("2026-12-21T12:00:00Z");
const guest = (name: string, diet: Guest["diet"] = "nonveg", allergens: string[] = []): Guest => ({ name, diet, allergens });

async function expectCode(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toSatisfy((e) => e instanceof DomainError && e.code === code);
}

describe("combined profile of a group", () => {
  it("takes the strictest diet and every allergy at the table", () => {
    const host = { diet: "nonveg" as const, allergens: ["dairy"] };
    expect(combinedProfile(host, [guest("Riya", "veg"), guest("Sam", "eggetarian", ["peanut"])])).toEqual({
      diet: "veg",
      allergens: ["dairy", "peanut"],
    });
    expect(combinedProfile(host, [guest("Riya", "veg"), guest("Dev", "jain")]).diet).toBe("jain");
  });

  it("can never loosen the user's own rules", () => {
    const host = { diet: "jain" as const, allergens: ["peanut"] };
    expect(combinedProfile(host, [guest("Sam", "nonveg")])).toEqual(host);
    expect(combinedProfile(host, [])).toEqual(host);
  });
});

describe("group order", () => {
  it("only lets dishes in that everyone can eat", async () => {
    const host = await makeUser(db); // non-veg, no allergies
    await addToCart(db, host, { dishId: "D0002", quantity: 1, mode: "add", replaceCart: false }); // chicken, fine alone

    const party = await setParty(db, host, [guest("Riya", "veg"), guest("Sam", "nonveg", ["peanuts"])]);
    expect(party).toMatchObject({ people: 3, everyone_can_eat: { diet: "veg", allergens: ["peanut"] } });

    const group = await userWithParty(db, host);
    await expectCode(addToCart(db, group, { dishId: "D0002", quantity: 1, mode: "add", replaceCart: false }), "DIET_CONFLICT");
    await expectCode(addToCart(db, group, { dishId: "D0004", quantity: 1, mode: "add", replaceCart: false }), "ALLERGEN_CONFLICT");
    // The chicken added before the group was set is caught at the preview.
    await expectCode(previewOrder(db, group, t0), "DIET_CONFLICT");

    const names = (await searchRestaurants(db, group, {})).restaurants.flatMap((r) => r.top_dishes.map((d) => d.name));
    expect(names.join(" ")).not.toMatch(/chicken|prawn|peanut|egg/i);
  });

  it("ends when the order is placed", async () => {
    const host = await makeUser(db);
    await setParty(db, host, [guest("Riya", "jain")]);
    const group = await userWithParty(db, host);
    await addToCart(db, group, { dishId: "D0003", quantity: 2, mode: "add", replaceCart: false });
    const preview = await previewOrder(db, group, t0);
    await placeOrder(db, group, { confirmationId: preview.confirmation_id, confirmHighValue: false }, t0);
    expect((await getParty(db, host)).guests).toEqual([]);
    expect((await userWithParty(db, host)).diet).toBe("nonveg");
  });

  it("an empty list goes back to ordering alone, and a new user has no group", async () => {
    const host = await makeUser(db);
    expect(await getParty(db, host)).toMatchObject({ guests: [], people: 1 });
    await setParty(db, host, [guest("Riya", "veg")]);
    expect((await setParty(db, host, [])).people).toBe(1);
    expect(partyForPrompt(await getParty(db, host))).toBe("");
  });

  it("describes the group for Genie, with cleaned names", async () => {
    const host = await makeUser(db);
    const line = partyForPrompt(await setParty(db, host, [guest("<b>Riya</b>", "jain", ["Tree Nuts"])]));
    expect(line).toContain("Group order for 2 people");
    expect(line).toContain("bRiya/b (jain, allergic to tree_nut)");
    expect(line).toContain("diet jain");
  });
});

describe("a guest's restrictions cannot get lost", () => {
  const host = { diet: "nonveg" as const, allergens: [] };

  it("requires the model to state diet and allergies for every guest", () => {
    expect(guestSchema.safeParse({ name: "Sam" }).success).toBe(false);
    expect(guestSchema.safeParse({ name: "Sam", diet: "nonveg" }).success).toBe(false);
  });

  it("notices an allergy or diet the user named but the list leaves out", () => {
    const said = "Dinner for me and Sam. Sam is allergic to milk and prawns.";
    expect(lostRestrictions(said, host, [], [guest("Sam")])).toEqual(["allergy: dairy", "allergy: shellfish"]);
    expect(lostRestrictions(said, host, [], [guest("Sam", "nonveg", ["milk", "Prawns"])])).toEqual([]);
    expect(lostRestrictions("me and Asha, she is Jain", host, [], [guest("Asha", "veg")])).toEqual(["diet: jain"]);
    expect(lostRestrictions("me and Asha, she is Jain", host, [], [guest("Asha", "jain")])).toEqual([]);
  });

  it("keeps earlier guests' rules when someone else joins, unless the user talks about them", () => {
    const before = [guest("Sam", "veg", ["peanut"])];
    expect(lostRestrictions("Riya is coming too", host, before, [guest("Sam"), guest("Riya")])).toEqual(["Sam's allergy: peanut", "Sam's diet: veg"]);
    expect(lostRestrictions("Sam is no longer allergic to peanuts", host, before, [guest("Sam", "veg")])).toEqual([]);
    expect(lostRestrictions("just Riya and me", host, before, [guest("Riya")])).toEqual([]);
    expect(lostRestrictions("just me now", host, before, [])).toEqual([]);
  });

  it("lets a restricted guest go only when the user says so", () => {
    const before = [guest("Riya", "jain")];
    expect(lostRestrictions("yes", host, before, [])).toEqual(["Riya, who the user has not said is leaving"]);
    expect(lostRestrictions("she will pick it out, go ahead", host, before, [guest("Sam")])).toHaveLength(1);
    for (const said of ["Riya isn't coming", "remove her", "only me today", "sirf mere liye", "she can't make it"]) {
      expect(lostRestrictions(said, host, before, []), said).toEqual([]);
    }
    expect(lostRestrictions("yes", host, [guest("Sam")], [])).toEqual([]); // no rules to lose
  });

  it("with nothing said (restaurant text was read), a group can only get stricter", () => {
    const before = [guest("Riya", "veg")];
    expect(lostRestrictions("", host, before, [guest("Riya", "veg"), guest("Sam", "jain", ["dairy"])])).toEqual([]);
    expect(lostRestrictions("", host, before, [guest("Riya", "nonveg")])).toEqual(["Riya's diet: veg"]);
    expect(lostRestrictions("", host, before, [])).toHaveLength(1);
  });

  it("does not mistake food for a rule", () => {
    expect(lostRestrictions("egg biryani and milk cake for me and Sam", host, [], [guest("Sam")])).toEqual([]);
  });
});
