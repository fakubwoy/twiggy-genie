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
  const picked = picks(dishes, reply);
  const marked = dishes.map((d) => ({ ...d, pick: picked.includes(d.dish_id) }));
  // Picks come first, in the order Genie names them, so "the first one" means the same dish to both.
  const place = (d: ShelfDish) => (d.pick ? picked.indexOf(d.dish_id) : picked.length);
  return marked.sort((a, b) => place(a) - place(b)).slice(0, MAX_CARDS);
}

/**
 * The cards Genie's reply is about, in the order it names them. "Chole Bhature"
 * is also the start of "Chole Bhature (Combo)", so the full name has to match.
 * When several restaurants sell the same dish, the card meant is the one whose
 * restaurant is the first to be named after the dish.
 */
function picks(dishes: ShelfDish[], reply: string): string[] {
  // Drop Markdown stars, so a bold name still matches.
  const said = reply.replace(/[*_]/g, "").replace(/\s+/g, " ").toLowerCase();
  const restaurants = [...new Set(dishes.map((d) => d.restaurant.toLowerCase()))];
  const found: string[] = [];
  let rest = said;
  while (rest) {
    // The dish named next: earliest first, and the longer name when two start at the same place.
    const next = dishes
      .map((d) => ({ name: d.name.toLowerCase(), at: rest.indexOf(d.name.toLowerCase()) }))
      .filter((x) => x.at !== -1)
      .sort((a, b) => a.at - b.at || b.name.length - a.name.length)[0];
    if (!next) break;
    rest = rest.slice(next.at + next.name.length);
    const from = restaurants.filter((r) => rest.includes(r)).sort((a, b) => rest.indexOf(a) - rest.indexOf(b))[0];
    const twins = dishes.filter((d) => d.name.toLowerCase() === next.name);
    const meant = twins.find((d) => d.restaurant.toLowerCase() === from) ?? twins[0];
    if (!found.includes(meant.dish_id)) found.push(meant.dish_id);
  }
  return found;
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
