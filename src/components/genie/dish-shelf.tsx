import type { DishSummary, MenuView, SearchResult } from "@/domain/views";
import { DishArt } from "../food-art";
import { LampIcon } from "../icons";
import type { ToolItem } from "./tool-trace";

type ShelfDish = DishSummary & { restaurant: string; pick?: boolean };

const MAX_CARDS = 8;
const DIET_MARK: Record<DishSummary["veg_type"], string> = { veg: "Vegetarian", egg: "Contains egg", nonveg: "Non-vegetarian" };

/**
 * The dishes worth showing as cards for one run of tool calls: the last search
 * or menu result, unless Genie already added something after it (then the cart
 * tells the story and cards would only be noise). Dishes that Genie names in
 * its reply come first and are marked as its picks.
 */
export function shelfDishes(items: ToolItem[], reply = ""): ShelfDish[] {
  const found = items.findLastIndex((t) => t.ok && (t.name === "search_restaurants" || t.name === "get_menu"));
  if (found === -1 || items.slice(found).some((t) => t.name === "add_to_cart")) return [];
  const item = items[found];
  const dishes: ShelfDish[] =
    item.name === "get_menu"
      ? (item.result as MenuView).dishes
          .filter((d) => d.allowed_for_you)
          .map((d) => ({ ...d, restaurant: (item.result as MenuView).restaurant.name }))
      : (item.result as SearchResult).restaurants.flatMap((r) => r.top_dishes.map((d) => ({ ...d, restaurant: r.name })));
  const said = reply.toLowerCase();
  const marked = dishes.map((d) => ({ ...d, pick: said.includes(d.name.toLowerCase()) }));
  // sort() is stable, so within picks and non-picks the search order is kept.
  return marked.sort((a, b) => Number(b.pick) - Number(a.pick)).slice(0, MAX_CARDS);
}

/** A row of dish cards under a search. "Add" just sends a chat message, so Genie and its rules stay in charge. */
export function DishShelf({ dishes, busy, onAdd }: { dishes: ShelfDish[]; busy: boolean; onAdd: (message: string) => void }) {
  return (
    <ul className="shelf" aria-label="Dishes Genie found">
      {dishes.map((d, i) => (
        <li key={d.dish_id} className={`dish-card ${d.pick ? "pick" : ""}`} style={{ "--i": i } as React.CSSProperties}>
          <span className="dish-plate" aria-hidden>
            <DishArt name={d.name} size={52} />
          </span>
          {d.pick && (
            <span className="pick-tag">
              <LampIcon size={12} /> Genie&apos;s pick
            </span>
          )}
          <span className="dish-name">
            <span className={`diet-mark ${d.veg_type}`} role="img" aria-label={DIET_MARK[d.veg_type]} />
            {d.name}
          </span>
          <span className="dish-from">{d.restaurant}</span>
          <span className="dish-facts">
            <span className="heat" role="img" aria-label={`Spice level ${d.spice_level} of 5`}>
              {[1, 2, 3, 4, 5].map((n) => (
                <i key={n} data-on={n <= d.spice_level || undefined} />
              ))}
            </span>
            <span>{d.eta_minutes} min</span>
          </span>
          <span className="dish-buy">
            <span className="dish-price">Rs {d.price}</span>
            <button
              className="add-button"
              disabled={busy}
              onClick={() => onAdd(`Add 1 ${d.name} from ${d.restaurant}`)}
              aria-label={`Add ${d.name} from ${d.restaurant}`}
            >
              Add
            </button>
          </span>
        </li>
      ))}
    </ul>
  );
}
