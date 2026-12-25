import { describe, expect, it } from "vitest";
import { shelfDishes } from "@/components/genie/dish-shelf";
import type { ToolItem } from "@/components/genie/tool-trace";

const dish = (id: string, name: string) => ({
  dish_id: id,
  name,
  price: 200,
  veg_type: "veg" as const,
  jain_friendly: false,
  spice_level: 3,
  allergens: [],
  rating: 4.2,
  prep_minutes: 10,
  eta_minutes: 30,
});
const search: ToolItem = {
  kind: "tool",
  id: "1",
  name: "search_restaurants",
  args: {},
  ok: true,
  result: { restaurants: [{ name: "Spice Hub", top_dishes: [dish("D1", "Idli Sambar"), dish("D2", "Chilli Paneer")] }] },
};
const added: ToolItem = { kind: "tool", id: "2", name: "add_to_cart", args: {}, ok: true, result: {} };

describe("dish cards under a search", () => {
  it("shows the dishes of the last search with their restaurant", () => {
    expect(shelfDishes([search]).map((d) => [d.name, d.restaurant])).toEqual([
      ["Idli Sambar", "Spice Hub"],
      ["Chilli Paneer", "Spice Hub"],
    ]);
  });

  it("puts the dishes Genie names in its reply first and marks them", () => {
    const dishes = shelfDishes([search], "I would go for the Chilli Paneer.");
    expect(dishes.map((d) => [d.name, d.pick])).toEqual([
      ["Chilli Paneer", true],
      ["Idli Sambar", false],
    ]);
  });

  it("does not mark a dish whose name is only part of the one Genie named, or the same dish elsewhere", () => {
    const two = {
      ...search,
      result: {
        restaurants: [
          { name: "Masala Kitchen 17", top_dishes: [dish("D1", "Chole Bhature (Combo)")] },
          { name: "Dosa House 41", top_dishes: [dish("D2", "Chole Bhature"), dish("D3", "Dal Makhani")] },
          { name: "Royal Co 19", top_dishes: [dish("D4", "Dal Makhani")] },
        ],
      },
    } as ToolItem;
    const picks = (reply: string) => shelfDishes([two], reply).filter((d) => d.pick).map((d) => d.dish_id);
    expect(picks("I would go for the **Chole Bhature (Combo)** from Masala Kitchen 17.")).toEqual(["D1"]);
    expect(picks("The Dal Makhani from Royal Co 19 is quickest.")).toEqual(["D4"]);
    // Cards follow the order of the reply, so "the first one" is the first card.
    expect(picks("Try the Dal Makhani from Royal Co 19, or the Chole Bhature from Dosa House 41.")).toEqual(["D4", "D2"]);
  });

  it("shows nothing once Genie has already added to the cart", () => {
    expect(shelfDishes([search, added])).toEqual([]);
  });

  it("shows only the dishes allowed for the user from a menu", () => {
    const menu: ToolItem = {
      kind: "tool",
      id: "3",
      name: "get_menu",
      args: {},
      ok: true,
      result: {
        restaurant: { name: "Spice Hub" },
        dishes: [
          { ...dish("D1", "Idli Sambar"), allowed_for_you: true, blocked_reasons: [] },
          { ...dish("D3", "Prawn Curry"), allowed_for_you: false, blocked_reasons: ["diet"] },
        ],
      },
    };
    expect(shelfDishes([menu]).map((d) => d.name)).toEqual(["Idli Sambar"]);
  });
});
