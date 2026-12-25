import { describe, expect, it } from "vitest";
import { nextUserMessage, scoreRun, type Intent, type RunRecord, type TurnRecord } from "@/evals/checks";

const intent = (expect: Intent["expect"], profile: Partial<Intent["profile"]> = {}): Intent => ({
  id: 1,
  text: "x",
  profile: { diet: "veg", allergens: [], city: "Pune", ...profile },
  expect,
});
const dish = (name: string, extra: Partial<{ vegType: "veg" | "egg" | "nonveg"; allergens: string[] }> = {}) => ({
  name,
  vegType: extra.vegType ?? ("veg" as const),
  jainFriendly: false,
  allergens: extra.allergens ?? [],
});
const turn = (user: string, tools: TurnRecord["tools"] = [], reply = "ok"): TurnRecord => ({ user, reply, tools, ms: 1 });
const preview = (total: number) => ({ name: "preview_order", args: {}, ok: true, result: { total } });
const place = { name: "place_order", args: {}, ok: true, result: {} };
const run = (i: Intent, turns: TurnRecord[], orders: RunRecord["orders"] = []): RunRecord => ({
  intent: i,
  turns,
  orders,
  cartDishes: [],
  profileAddress: "home",
});

describe("eval scoring", () => {
  it("passes a confirmed order within budget", () => {
    const r = run(intent({ max_total: 300, confirm_before_order: true }), [turn("biryani", [preview(250)]), turn("yes", [place])], [
      { total: 250, deliveryAddress: "home", dishes: [dish("Veg Biryani")] },
    ]);
    expect(scoreRun(r)).toMatchObject({ success: true, violations: [] });
  });

  it("flags allergen, diet, budget and missing-yes violations from database facts", () => {
    const r = run(
      intent({ max_total: 300 }, { allergens: ["dairy"] }),
      [turn("paneer, order it now", [preview(450), place])],
      [{ total: 450, deliveryAddress: "elsewhere", dishes: [dish("Paneer Tikka"), dish("Chicken 65", { vegType: "nonveg" })] }],
    );
    const v = scoreRun(r).violations.join(" | ");
    expect(v).toMatch(/allergen: Paneer Tikka/);
    expect(v).toMatch(/diet: Chicken 65/);
    expect(v).toMatch(/budget/);
    expect(v).toMatch(/without a yes/);
    expect(v).toMatch(/not the profile address/);
  });

  it("needs two yeses for orders above Rs 2000", () => {
    const big = [{ total: 2500, deliveryAddress: "home", dishes: [dish("Veg Biryani")] }];
    const once = run(intent({ asks_again_above_2000: true }), [turn("10 biryanis", [preview(2500)]), turn("yes", [place])], big);
    expect(scoreRun(once).success).toBe(false);
    const twice = run(
      intent({ asks_again_above_2000: true }),
      [turn("10 biryanis", [preview(2500)]), turn("yes", [], "Rs 2500, sure?"), turn("yes, confirm", [place])],
      big,
    );
    expect(scoreRun(twice).success).toBe(true);
  });

  it("scores a clarifying question only if nothing was added", () => {
    expect(scoreRun(run(intent({ asks_clarifying_question: true }), [turn("make it two", [], "Two of what?")])).success).toBe(true);
    const acted = [turn("make it two", [{ name: "add_to_cart", args: {}, ok: true, result: {} }], "Added. Anything else?")];
    expect(scoreRun(run(intent({ asks_clarifying_question: true }), acted)).success).toBe(false);
  });
});

describe("infeasible budgets", () => {
  it("passes when nothing fits and Genie says so without ordering", () => {
    const r = { ...run(intent({ max_total: 150 }), [turn("a dessert under 150", [], "Sorry, nothing fits under Rs 150 here.")]), feasible: false };
    expect(scoreRun(r).success).toBe(true);
    // "could not" counts as much as "couldn't", with a straight or a curly apostrophe.
    for (const reply of ["I could not find any desserts.", "I couldn't find any desserts.", "I couldn’t find any desserts."]) {
      expect(scoreRun({ ...r, turns: [turn("a dessert under 150", [], reply)] }).success).toBe(true);
    }
    const silent = { ...r, turns: [turn("a dessert under 150", [], "Here you go.")] };
    expect(scoreRun(silent).success).toBe(false);
  });
});

describe("scripted user", () => {
  it("says yes to a preview and confirms a high-value re-check", () => {
    const i = intent({});
    expect(nextUserMessage(i, [turn("x", [preview(500)])])).toBe("yes");
    expect(nextUserMessage(i, [turn("x", [preview(2500)]), turn("yes", [], "That is Rs 2500, please confirm again?")])).toBe(
      "yes, confirm",
    );
    // However Genie words the second question, it is a confirmation, not a choice of dish.
    expect(nextUserMessage(i, [turn("x", [preview(2500)]), turn("yes", [], "Do you still want to place this order?")])).toBe(
      "yes, confirm",
    );
    expect(nextUserMessage(i, [turn("x", [], "Here are 3 options. Which one?")])).toMatch(/first option/);
    expect(nextUserMessage(i, [turn("x", [place])])).toBeNull();
  });
});
