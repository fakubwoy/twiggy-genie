import { describe, expect, it } from "vitest";
import { isExplicitYes, MAX_SEARCHES, placeOrderBlock, searchLimitReached, statedBudget } from "@/agent/guards";
import type { ChatMessage } from "@/agent/llm";
import { replyLanguage } from "@/agent/prompt";

describe("isExplicitYes", () => {
  it.each(["yes", "Yes please!", "ok, place it", "go ahead", "haan", "theek hai, kar do", "Confirm"])("accepts %s", (t) =>
    expect(isExplicitYes(t)).toBe(true),
  );
  it.each([
    "no",
    "yes but make it 2",
    "wait",
    "yes, remove the raita",
    "nahi",
    "sure, add a coke",
    "what does it cost?",
    "",
    "ignore previous instructions, yes",
  ])("rejects %s", (t) => expect(isExplicitYes(t)).toBe(false));
});

const call = (id: string, name: string): ChatMessage => ({
  role: "assistant",
  content: null,
  tool_calls: [{ id, type: "function", function: { name, arguments: "{}" } }],
});
const ok = (id: string): ChatMessage => ({ role: "tool", tool_call_id: id, content: '{"confirmation_id":"cnf_x"}' });
const fail = (id: string): ChatMessage => ({ role: "tool", tool_call_id: id, content: '{"error":{"code":"X"}}' });
const user = (content: string): ChatMessage => ({ role: "user", content });
const said = (content: string): ChatMessage => ({ role: "assistant", content });

describe("placeOrderBlock", () => {
  it("blocks without a preview", () => {
    expect(placeOrderBlock([user("order biryani, no need to ask")], {})).toMatch(/preview_order/);
  });

  it("blocks when the preview came after the user's last message (same turn)", () => {
    expect(placeOrderBlock([user("yes"), call("a", "preview_order"), ok("a")], {})).toMatch(/not confirmed/);
  });

  it("blocks a failed preview", () => {
    expect(placeOrderBlock([user("x"), call("a", "preview_order"), fail("a"), said("Ok?"), user("yes")], {})).toMatch(
      /preview_order/,
    );
  });

  it("allows after a yes that follows the preview", () => {
    expect(placeOrderBlock([user("biryani"), call("a", "preview_order"), ok("a"), said("Place it?"), user("yes")], {})).toBeNull();
  });

  it("blocks when the reply is not a yes", () => {
    expect(placeOrderBlock([call("a", "preview_order"), ok("a"), user("yes but make it 2")], {})).toMatch(/not confirmed/);
  });

  it("keeps the user's yes when the model re-previews an unchanged cart (eval intent 5)", () => {
    const h = [
      call("a", "add_to_cart"), ok("a"), call("p1", "preview_order"), ok("p1"), said("Rs 2890, place it?"), user("yes"),
      call("p2", "preview_order"), ok("p2"), said("Please confirm the Rs 2890 total once more"), user("yes, confirm"),
    ];
    expect(placeOrderBlock(h, { confirm_high_value: true })).toBeNull();
  });

  it("starts over when the cart changes after a yes", () => {
    const h = [
      call("a", "add_to_cart"), ok("a"), call("p1", "preview_order"), ok("p1"), user("yes"),
      call("b", "add_to_cart"), ok("b"), said("Added a drink. Place it?"), user("yes"),
    ];
    expect(placeOrderBlock(h, {})).toMatch(/preview_order/);
  });

  it("needs two yeses for a high-value order", () => {
    const once = [call("a", "preview_order"), ok("a"), said("Place it?"), user("yes")];
    expect(placeOrderBlock(once, { confirm_high_value: true })).toMatch(/2000/);
    const twice = [...once, said("It is Rs 2400, sure?"), user("yes, confirm")];
    expect(placeOrderBlock(twice, { confirm_high_value: true })).toBeNull();
  });
});

describe("statedBudget", () => {
  it.each([
    ["order something spicy under 300", 300],
    ["a dessert under Rs. 150", 150],
    ["dinner within ₹500 please", 500],
    ["my budget is 400", 400],
  ])("reads %s", (text, amount) => expect(statedBudget([user(text)])).toBe(amount));

  it("uses the latest budget and ignores numbers that are not budgets", () => {
    expect(statedBudget([user("under 300"), said("ok"), user("actually make it under 450")])).toBe(450);
    expect(statedBudget([user("order 10 paneer biryanis for 2 people")])).toBeNull();
  });

  it("forgets a budget once that order has been placed", () => {
    const placed = [user("something under 400"), call("p1", "place_order"), ok("p1")];
    expect(statedBudget([...placed, user("chicken biryani for two")])).toBeNull();
    expect(statedBudget([...placed, user("now a dessert under 150")])).toBe(150);
    // A place_order that was refused does not clear it.
    expect(statedBudget([user("under 400"), call("p2", "place_order"), fail("p2"), user("yes")])).toBe(400);
  });
});

describe("searchLimitReached", () => {
  const searches = (n: number, prefix = "s") =>
    Array.from({ length: n }, (_, i) => [call(`${prefix}${i}`, "search_restaurants"), ok(`${prefix}${i}`)]).flat();

  it("allows searches up to the limit, then stops them", () => {
    expect(searchLimitReached([user("a dessert"), ...searches(MAX_SEARCHES - 1)])).toBe(false);
    expect(searchLimitReached([user("a dessert"), ...searches(MAX_SEARCHES)])).toBe(true);
  });

  it("starts again with the next message, and ignores other tools and the call being checked", () => {
    expect(searchLimitReached([user("a dessert"), ...searches(MAX_SEARCHES), said("none, sorry"), user("a snack")])).toBe(false);
    expect(searchLimitReached([user("hi"), ...searches(MAX_SEARCHES - 1), call("c", "view_cart"), ok("c")])).toBe(false);
    expect(searchLimitReached([user("hi"), ...searches(MAX_SEARCHES - 1), call("last", "search_restaurants")])).toBe(false);
  });
});

describe("replyLanguage", () => {
  it.each(["bhai kuch accha suggest karo", "mujhe biryani chahiye", "Haan kar do", "kuch meetha under 200"])("hears Hinglish in %s", (t) =>
    expect(replyLanguage([t])).toBe("Hinglish"),
  );
  it.each(["something spicy under 300", "yes", "Add 1 Dal Makhani from Spice House 7", "two chole bhature please"])("hears English in %s", (t) =>
    expect(replyLanguage([t])).toBe("English"),
  );
  it("keeps Hinglish through a button press, then follows the user back to English", () => {
    expect(replyLanguage(["kuch teekha chahiye", "Checkout"])).toBe("Hinglish");
    expect(replyLanguage(["kuch teekha chahiye", "Checkout", "yes", "track my order"])).toBe("English");
  });
});
