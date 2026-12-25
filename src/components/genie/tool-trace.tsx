import type { TranscriptItem } from "@/agent/transcript";
import { DishArt } from "../food-art";
import type { CartView, OrderPreview, OrderView, SearchResult } from "@/domain/views";
import { ChevronIcon, Glyph, type GlyphName } from "../icons";

export type ToolItem = Extract<TranscriptItem, { kind: "tool" }>;
export type PreviewStatus = "waiting" | "placed" | "replaced";

const LABELS: Record<string, string> = {
  search_restaurants: "Searched restaurants",
  get_menu: "Read a menu",
  add_to_cart: "Updated your cart",
  view_cart: "Checked your cart",
  preview_order: "Prepared the order preview",
  place_order: "Placed the order",
  track_order: "Checked the order status",
  cancel_order: "Cancelled the order",
  remember_preference: "Noted for next time",
  forget_preference: "Forgot that",
  set_group: "Set the table for the group",
};

const GLYPH: Record<string, GlyphName> = {
  search_restaurants: "search",
  get_menu: "menu",
  add_to_cart: "bag",
  view_cart: "bag",
  preview_order: "receipt",
  place_order: "check",
  track_order: "pin",
  cancel_order: "cross",
  remember_preference: "bookmark",
  forget_preference: "bookmark",
  set_group: "group",
};

/** Genie used up its searches for one reply. Not a food rule, so it is not shown as a refusal. */
const searchLimit = (item: ToolItem) => (item.result as { code?: string } | undefined)?.code === "SEARCH_LIMIT";

/** One-line summary of a tool result, so the trace reads without opening it. */
function summary(item: ToolItem): string {
  if (item.ok === undefined) return "";
  if (!item.ok) return searchLimit(item) ? "enough looking, time to answer" : "held back by a rule";
  const r = item.result;
  switch (item.name) {
    case "search_restaurants": {
      const s = r as SearchResult;
      const hidden = s.hidden_for_profile?.count ? `, ${s.hidden_for_profile.count} kept out for your profile` : "";
      if (s.count === 0) return `no match${hidden}`;
      return `${s.count} place${s.count === 1 ? "" : "s"} found${hidden}`;
    }
    case "get_menu":
      return (r as { restaurant: { name: string } }).restaurant.name;
    case "add_to_cart":
    case "view_cart": {
      const c = r as CartView;
      return `${c.item_count} item${c.item_count === 1 ? "" : "s"}, Rs ${c.total}`;
    }
    case "preview_order":
      return `Rs ${(r as OrderPreview).total}`;
    case "place_order":
    case "track_order":
    case "cancel_order":
      return (r as OrderView).status.replaceAll("_", " ").toLowerCase();
    case "set_group": {
      const p = r as { people: number; everyone_can_eat: { diet: string; allergens: string[] } };
      if (p.people === 1) return "just you";
      const allergens = p.everyone_can_eat.allergens.length ? `, no ${p.everyone_can_eat.allergens.join(", ").replaceAll("_", " ")}` : "";
      return `${p.people} people, ${p.everyone_can_eat.diet}${allergens}`;
    }
    case "remember_preference":
      return (r as { remembered: string }).remembered;
    default:
      return "done";
  }
}

type StepState = "running" | "ok" | "refused" | "waiting";

function Step({ item, waiting }: { item: ToolItem; waiting: boolean }) {
  const state: StepState = item.ok === undefined ? "running" : !item.ok && !searchLimit(item) ? "refused" : waiting ? "waiting" : "ok";
  const message = !item.ok && !searchLimit(item) ? (item.result as { message?: string } | undefined)?.message : undefined;
  return (
    // Refusals open by default: the reason matters more than the fact a tool ran.
    <details className={`step ${state}`} open={state === "refused" || undefined}>
      <summary>
        {/* key={state} remounts the disc so its entrance plays each time the state changes. */}
        <span key={state} className={`disc ${state}`} aria-hidden>
          {state === "running" ? (
            <span className="arc" />
          ) : state === "ok" ? (
            <Glyph name={GLYPH[item.name] ?? "check"} size={12} />
          ) : state === "refused" ? (
            <Glyph name="shield" size={13} />
          ) : null}
        </span>
        <span className={`step-label ${state === "running" ? "shimmer" : ""}`}>{LABELS[item.name] ?? item.name}</span>
        <span key={`s-${state}`} className="step-summary">
          {state === "waiting" ? `${summary(item)}, waiting for your yes` : summary(item)}
        </span>
        <ChevronIcon />
      </summary>
      <div className="step-body">
        {message && <p className="guard-note">{message}</p>}
        <div>
          <code>
            {item.name}({JSON.stringify(item.args)})
          </code>
        </div>
        {item.result !== undefined && <pre>{JSON.stringify(item.result, null, 2)}</pre>}
      </div>
    </details>
  );
}

/** Consecutive tool calls shown as one rail of steps, separate from Genie's prose. */
export function Steps({ items, waitingId }: { items: ToolItem[]; waitingId?: string }) {
  return (
    <div className="steps">
      {items.map((item) => (
        <Step key={item.id} item={item} waiting={item.id === waitingId} />
      ))}
    </div>
  );
}

/** The confirmation card under a successful preview_order. */
export function PreviewCard({
  preview,
  status,
  busy,
  onConfirm,
  onChange,
}: {
  preview: OrderPreview;
  status: PreviewStatus;
  busy: boolean;
  onConfirm: () => void;
  onChange: () => void;
}) {
  const { cart } = preview;
  return (
    <div className="preview-card">
      <div className="preview-head">
        <h3>Your order</h3>
        <span className="hint">
          {cart.restaurant?.name} {cart.eta_minutes ? <span className="eta-chip">~{cart.eta_minutes} min</span> : null}
        </span>
      </div>
      <ul className="menu-lines">
        {cart.items.map((l, i) => (
          <li key={l.dish_id} style={{ "--i": i } as React.CSSProperties}>
            <span className="line-name">
              <DishArt name={l.name} size={22} />
              {l.quantity} × {l.name}
            </span>
            <span className="leader" />
            <span>Rs {l.line_total}</span>
          </li>
        ))}
        <li className="muted" style={{ "--i": cart.items.length } as React.CSSProperties}>
          <span>Delivery fee</span>
          <span className="leader" />
          <span>Rs {cart.delivery_fee}</span>
        </li>
        <li className="total" style={{ "--i": cart.items.length + 1 } as React.CSSProperties}>
          <span>Total</span>
          <span className="amount">Rs {preview.total}</span>
        </li>
      </ul>
      <p className="hint">Delivering to {preview.delivery_address}</p>
      {preview.requires_high_value_confirmation && (
        <p className="callout">This is above Rs 2000, so Genie will ask you to confirm the amount twice.</p>
      )}
      {preview.budget.over_budget && <p className="callout">This is over your default budget of Rs {preview.budget.default_budget}.</p>}

      {status === "waiting" ? (
        <div className="preview-actions">
          <button className="button" onClick={onConfirm} disabled={busy}>
            Yes, place it
          </button>
          <button className="button ghost" onClick={onChange} disabled={busy}>
            Change something
          </button>
          <span className="waiting-label">Waiting for your yes</span>
        </div>
      ) : (
        <span className={`stamp ${status}`}>{status === "placed" ? "Placed" : "Replaced"}</span>
      )}
    </div>
  );
}
