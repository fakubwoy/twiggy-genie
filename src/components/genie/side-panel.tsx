import Link from "next/link";
import type { CartView, OrderView } from "@/domain/views";
import type { PublicUser } from "@/lib/current-user";

const DIET: Record<string, string> = { veg: "Vegetarian", eggetarian: "Eggetarian", jain: "Jain", nonveg: "Non-veg" };

/** Right column: the live cart, the profile rules Genie works within, and the latest order. */
export function SidePanel({ user, cart, order }: { user: PublicUser; cart: CartView | null; order: OrderView | null }) {
  return (
    <aside className="side">
      <section className="panel">
        <h2>Cart</h2>
        {!cart || cart.items.length === 0 ? (
          <p className="hint">Empty. Ask Genie for something to eat.</p>
        ) : (
          <>
            <p className="hint">{cart.restaurant?.name}</p>
            <ul className="lines">
              {cart.items.map((l) => (
                <li key={l.dish_id}>
                  <span>
                    {l.quantity} x {l.name}
                  </span>
                  <span>Rs {l.line_total}</span>
                </li>
              ))}
              <li className="muted">
                <span>Delivery</span>
                <span>Rs {cart.delivery_fee}</span>
              </li>
              <li className="total">
                <span>Total</span>
                <span>Rs {cart.total}</span>
              </li>
            </ul>
            {cart.eta_minutes && <p className="hint">Arrives in about {cart.eta_minutes} min</p>}
          </>
        )}
      </section>

      {order && (
        <section className="panel">
          <h2>Latest order</h2>
          <p>
            <span className={`status status-${order.status}`}>{order.status.replaceAll("_", " ")}</span>
          </p>
          <p className="hint">
            {order.restaurant.name}, Rs {order.total}
          </p>
        </section>
      )}

      <section className="panel">
        <h2>Genie always respects</h2>
        <ul className="rules">
          <li>{DIET[user.diet]} diet</li>
          <li>{user.allergens.length ? `No ${user.allergens.join(", ").replaceAll("_", " ")}` : "No allergies set"}</li>
          <li>{user.default_budget ? `Budget Rs ${user.default_budget}` : "No default budget"}</li>
          <li>Delivers to {user.city}</li>
        </ul>
        <Link href="/profile" className="hint">
          Edit profile
        </Link>
      </section>
    </aside>
  );
}
