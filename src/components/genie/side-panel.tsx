import Link from "next/link";
import type { PartyView } from "@/domain/party";
import type { CartView, OrderView } from "@/domain/views";
import type { PublicUser } from "@/lib/current-user";
import { Chai, DeliveredBag, DishArt, Handi, Plate, Scooter, SpiceBurst } from "../food-art";
import { Glyph } from "../icons";

const DIET: Record<string, string> = { veg: "Vegetarian", eggetarian: "Eggetarian", jain: "Jain", nonveg: "Non-veg" };
const STAGES = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"] as const;
export const STAGE_TEXT: Record<string, string> = {
  PLACED: "Order placed",
  ACCEPTED: "Restaurant accepted",
  PREPARING: "Being prepared",
  OUT_FOR_DELIVERY: "On the way",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};

/** Which profile rule just stopped something, so the panel can flash it. `n` changes on every refusal. */
export type RuleFlash = { rule: "diet" | "allergen"; n: number } | null;

/** A number that rolls in when it changes: a new key remounts the span and replays its entrance. */
function Roll({ value }: { value: string | number }) {
  return (
    <span className="roll">
      <span key={value}>{value}</span>
    </span>
  );
}

export function CartPanel({
  cart,
  busy,
  onSay,
  party,
}: {
  cart: CartView | null;
  busy: boolean;
  onSay: (message: string) => void;
  party: PartyView | null;
}) {
  const empty = !cart || cart.items.length === 0;
  return (
    <section className="panel" aria-label="Cart">
      <div className="panel-head">
        <h2>Cart</h2>
        {!empty && cart.restaurant && (
          <span className="hint">
            {cart.restaurant.is_open && <span className="open-dot" aria-hidden />}
            {cart.restaurant.name}
          </span>
        )}
      </div>
      {empty ? (
        <div className="cart-empty">
          <Plate size={52} />
          <p className="hint">Nothing yet. Tell Genie what you feel like eating.</p>
        </div>
      ) : (
        <>
          <ul className="cart-lines">
            {cart.items.map((l) => (
              <li key={l.dish_id}>
                <span className="qty">
                  <Roll value={l.quantity} />
                </span>
                <DishArt name={l.name} />
                <span>{l.name}</span>
                <span>Rs {l.line_total}</span>
              </li>
            ))}
          </ul>
          <p className="hint">
            Delivery Rs {cart.delivery_fee}
            {cart.eta_minutes ? `, arrives in about ${cart.eta_minutes} min` : ""}
          </p>
          <div className="cart-total">
            <span>Total</span>
            <span className="amount">
              Rs <Roll value={cart.total} />
            </span>
          </div>
          {party && party.people > 1 && (
            <p className="split">
              <Glyph name="group" /> Split {party.people} ways: Rs {Math.ceil(cart.total / party.people)} each
            </p>
          )}
          {/* The next step is always one click away; Genie still shows the bill and waits for a yes. */}
          <button className="button checkout" disabled={busy} onClick={() => onSay("Checkout")}>
            Checkout
          </button>
        </>
      )}
    </section>
  );
}

/** Latest order with a five-step tracker. `celebrate` plays the order-placed moment once. */
export function OrderPanel({
  order,
  celebrate,
  busy,
  onSay,
}: {
  order: OrderView;
  celebrate: boolean;
  busy: boolean;
  onSay: (message: string) => void;
}) {
  const cancelled = order.status === "CANCELLED";
  const arriving =
    order.estimated_delivery_at && order.status !== "DELIVERED"
      ? new Date(order.estimated_delivery_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
      : null;
  const reached = STAGES.indexOf(order.status as (typeof STAGES)[number]);
  return (
    <section className="panel order-card" aria-label="Latest order">
      {celebrate ? (
        <div className="celebrate">
          <span className="check-ring" aria-hidden>
            <svg viewBox="0 0 40 40" width="40" height="40" fill="none">
              <circle cx="20" cy="20" r="19" fill="var(--accent-soft)" />
              <path d="M12.5 20.5 18 26l9.5-11" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <SpiceBurst />
          </span>
          <div>
            <h2>Order placed</h2>
            <p className="hint">
              {order.restaurant.name}, Rs {order.total}
            </p>
          </div>
        </div>
      ) : (
        <div className="panel-head">
          <h2>Latest order</h2>
          <span className="hint">Rs {order.total}</span>
        </div>
      )}
      {!cancelled && (
        <div className="stage-scene" aria-hidden>
          <StageArt key={order.status} status={order.status} />
        </div>
      )}
      <div className={`tracker ${cancelled ? "cancelled" : ""}`} aria-hidden>
        {STAGES.map((s, i) => (
          <span key={s} data-done={!cancelled && i <= reached} />
        ))}
      </div>
      {cancelled ? (
        <span className="pill">Cancelled</span>
      ) : (
        <p className="stage">
          {order.status !== "DELIVERED" && <span className="live" aria-hidden />}
          <span key={order.status} className="stage-text">
            {STAGE_TEXT[order.status]}
          </span>
        </p>
      )}
      <ul className="order-lines">
        {order.items.map((l) => (
          <li key={l.dish_id}>
            <DishArt name={l.name} size={22} />
            <span>
              {l.quantity} × {l.name}
            </span>
          </li>
        ))}
      </ul>
      <p className="hint order-meta">
        <span>{order.restaurant.name}</span>
        {arriving && (
          <span className="arriving">
            <Glyph name="clock" size={14} /> around {arriving}
          </span>
        )}
      </p>
      {order.can_cancel && (
        // Cancelling goes through Genie like everything else, so the chat shows what happened.
        <button className="link-button cancel-order" disabled={busy} onClick={() => onSay("Cancel my order")}>
          Cancel this order
        </button>
      )}
    </section>
  );
}

/** The illustration for an order stage; a new key per status replays its entrance. */
function StageArt({ status }: { status: string }) {
  if (status === "PLACED" || status === "ACCEPTED") return <Chai size={64} />;
  if (status === "PREPARING") return <Handi size={64} fire />;
  if (status === "OUT_FOR_DELIVERY") return <Scooter size={60} />;
  return <DeliveredBag size={64} />;
}

export function RulesPanel({ user, flash, party }: { user: PublicUser; flash: RuleFlash; party: PartyView | null }) {
  // Remounting the flashed rule (new key) replays its background highlight.
  const key = (rule: "diet" | "allergen") => (flash?.rule === rule ? `${rule}-${flash.n}` : rule);
  const cls = (rule: "diet" | "allergen") => (flash?.rule === rule ? "flash" : undefined);
  const group = party !== null && party.guests.length > 0;
  return (
    <section className="panel" aria-label="Your food rules">
      <h2>Genie always respects</h2>
      <ul className="rules">
        <li key={key("diet")} className={cls("diet")}>
          <Glyph name="leaf" />
          {DIET[user.diet]} diet
        </li>
        <li key={key("allergen")} className={cls("allergen")}>
          <Glyph name="shield" />
          {user.allergens.length ? `No ${user.allergens.join(", ").replaceAll("_", " ")}` : "No allergies set"}
        </li>
        {group && (
          <li className="group-rule">
            <Glyph name="group" />
            <span>
              Group of {party!.people}: everyone can eat it
              <small>
                {party!.guests.map((g) => g.name).join(", ")} with you. {DIET[party!.everyone_can_eat.diet]}
                {party!.everyone_can_eat.allergens.length
                  ? `, no ${party!.everyone_can_eat.allergens.join(", ").replaceAll("_", " ")}`
                  : ""}
                .
              </small>
            </span>
          </li>
        )}
        <li>
          <Glyph name="rupee" />
          {user.default_budget ? `Budget Rs ${user.default_budget}` : "No default budget"}
        </li>
        <li>
          <Glyph name="pin" />
          Delivers to {user.city}
        </li>
      </ul>
      <p className="hint">
        Enforced by the app, not just the AI. <Link href="/profile">Edit</Link>
      </p>
    </section>
  );
}

/** Right column on desktop; the same content opens as a bottom sheet on mobile. */
export function SidePanel(props: {
  user: PublicUser;
  cart: CartView | null;
  order: OrderView | null;
  celebrate: boolean;
  flash: RuleFlash;
  busy: boolean;
  onSay: (message: string) => void;
  party: PartyView | null;
}) {
  return (
    <aside className="side">
      {props.order && <OrderPanel order={props.order} celebrate={props.celebrate} busy={props.busy} onSay={props.onSay} />}
      <CartPanel cart={props.cart} busy={props.busy} onSay={props.onSay} party={props.party} />
      <RulesPanel user={props.user} flash={props.flash} party={props.party} />
    </aside>
  );
}
