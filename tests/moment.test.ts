import { describe, expect, it } from "vitest";
import { describeMoment, describeSky, fittingIdeas, mealtime, momentForPrompt } from "@/domain/moment";

// Times are given in UTC; India is 5 hours 30 minutes ahead.
const at = (utc: string) => new Date(`2026-12-21T${utc}:00Z`);

describe("mealtime in India", () => {
  it.each([
    ["02:30", "breakfast"], // 8:00 AM IST
    ["07:00", "lunch"], // 12:30 PM
    ["11:00", "snack"], // 4:30 PM
    ["14:30", "dinner"], // 8:00 PM
    ["19:00", "late night"], // 12:30 AM
    ["23:45", "breakfast"], // 5:15 AM the next day
  ])("%s UTC is %s", (utc, meal) => expect(mealtime(at(utc))).toBe(meal));
});

describe("weather in one word", () => {
  it("rain wins over temperature", () => {
    expect(describeSky(35, 61, 2)).toBe("rainy");
    expect(describeSky(25, 0, 0.4)).toBe("rainy");
  });
  it("otherwise goes by temperature", () => {
    expect(describeSky(34, 1, 0)).toBe("hot");
    expect(describeSky(15, 3, 0)).toBe("cool");
    expect(describeSky(26, 2, 0)).toBe("pleasant");
  });
});

describe("the moment", () => {
  it("puts a weather idea first when the weather calls for one", () => {
    const m = describeMoment("Pune", { temperature: 22, sky: "rainy" }, at("14:30"));
    expect(m.line).toBe("It's raining in Pune, 22°C, around dinner time.");
    expect(m.ideas[0].text).toMatch(/rain/);
    expect(fittingIdeas(m.ideas, ["Dal Makhani", "Butter Chicken", "Veg Dum Biryani"])).toHaveLength(4);
  });

  it("still works without weather", () => {
    const m = describeMoment("Pune", null, at("02:30"));
    expect(m.line).toBe("Around breakfast time in Pune.");
    expect(momentForPrompt("Pune", null, at("02:30"))).toBe("It is breakfast time.");
  });

  it("only offers what this user can order", () => {
    const { ideas } = describeMoment("Pune", null, at("14:30")); // dinner
    const texts = (dishes: string[]) => fittingIdeas(ideas, dishes).map((i) => i.text);
    expect(texts(["Butter Chicken", "Dal Makhani"])).toContain("Butter chicken tonight");
    // A vegetarian's list has no butter chicken, and nobody is offered biryani where none is sold.
    expect(texts(["Dal Makhani"])).toEqual(["A comforting dal and rice dinner", "Something spicy under 300", "What is good right now?"]);
  });

  it("gives Genie one line", () => {
    expect(momentForPrompt("Delhi", { temperature: 12, sky: "cool" }, at("14:30"))).toBe(
      "It is dinner time. Weather in Delhi: 12°C, cool.",
    );
  });
});
