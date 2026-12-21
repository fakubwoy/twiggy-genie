import Link from "next/link";
import type { CartView, OrderView } from "@/domain/views";
import type { PublicUser } from "@/lib/current-user";
import { Chai, DeliveredBag, DishArt, Handi, Plate, Scooter, SpiceBurst } from "../food-art";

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

export function CartPanel({ cart }: { cart: CartView | null }) {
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
        </>
      )}
    </section>
  );
}

/** Latest order with a five-step tracker. `celebrate` plays the order-placed moment once. */
export function OrderPanel({ order, celebrate }: { order: OrderView; celebrate: boolean }) {
  const cancelled = order.status === "CANCELLED";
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
      {!celebrate && <p className="hint">{order.restaurant.name}</p>}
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

export function RulesPanel({ user, flash }: { user: PublicUser; flash: RuleFlash }) {
  // Remounting the flashed rule (new key) replays its background highlight.
  const key = (rule: "diet" | "allergen") => (flash?.rule === rule ? `${rule}-${flash.n}` : rule);
  const cls = (rule: "diet" | "allergen") => (flash?.rule === rule ? "flash" : undefined);
  return (
    <section className="panel" aria-label="Your food rules">
      <h2>Genie always respects</h2>
      <ul className="rules">
        <li key={key("diet")} className={cls("diet")}>
          {DIET[user.diet]} diet
        </li>
        <li key={key("allergen")} className={cls("allergen")}>
          {user.allergens.length ? `No ${user.allergens.join(", ").replaceAll("_", " ")}` : "No allergies set"}
        </li>
        <li>{user.default_budget ? `Budget Rs ${user.default_budget}` : "No default budget"}</li>
        <li>Delivers to {user.city}</li>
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
}) {
  return (
    <aside className="side">
      {props.order && <OrderPanel order={props.order} celebrate={props.celebrate} />}
      <CartPanel cart={props.cart} />
      <RulesPanel user={props.user} flash={props.flash} />
    </aside>
  );
}
