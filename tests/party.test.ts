import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/db/types";
import { addToCart } from "@/domain/cart";
import { searchRestaurants } from "@/domain/catalog";
import { placeOrder, previewOrder } from "@/domain/checkout";
import { DomainError } from "@/domain/errors";
import { combinedProfile, getParty, partyForPrompt, setParty, userWithParty, type Guest } from "@/domain/party";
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
