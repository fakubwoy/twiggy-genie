import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { DishArt, Plate } from "@/components/food-art";
import { STAGE_TEXT } from "@/components/genie/side-panel";
import { getDb } from "@/db/client";
import { listOrders } from "@/domain/orders";
import type { OrderView } from "@/domain/views";
import { currentUser } from "@/lib/current-user";
import { OrderAgain } from "./order-again";
import styles from "./orders.module.css";

export const metadata: Metadata = { title: "Your orders" };

const SHOWN = 20;
// Rendered on the server, so the time zone is set here (every city we serve is in India).
const WHEN = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

export default function OrdersPage() {
  return (
    <main id="main" className="page narrow">
      <Suspense fallback={<div className="card">Loading your orders...</div>}>
        <Orders />
      </Suspense>
    </main>
  );
}

async function Orders() {
  const user = await currentUser();
  if (!user) redirect("/login");
  const orders = await listOrders(getDb(), user, new Date(), SHOWN);
  if (orders.length === 0) {
    return (
      <section className={`card ${styles.empty}`}>
        <Plate size={96} />
        <h1>No orders yet</h1>
        <p className="hint">Once you order something, the bill is kept here.</p>
        <Link href="/" className="button">
          Ask Genie for dinner
        </Link>
      </section>
    );
  }
  return (
    <>
      <header>
        <h1 className={styles.title}>Your orders</h1>
        <p className="hint">{orders.length === SHOWN ? `Your latest ${SHOWN}, newest first.` : "Newest first."}</p>
      </header>
      <ol className={styles.list}>
        {orders.map((o) => (
          <Bill key={o.order_id} order={o} />
        ))}
      </ol>
    </>
  );
}

function Bill({ order }: { order: OrderView }) {
  const open = order.status !== "DELIVERED" && order.status !== "CANCELLED";
  return (
    <li className={`card ${styles.bill}`}>
      <div className={styles.head}>
        <div>
          <h2>{order.restaurant.name}</h2>
          <p className="hint">{WHEN.format(new Date(order.placed_at))}</p>
        </div>
        <span className={`pill ${styles.status}`} data-status={open ? "OPEN" : order.status}>
          {STAGE_TEXT[order.status]}
        </span>
      </div>
      <ul className="menu-lines">
        {order.items.map((l) => (
          <li key={l.dish_id}>
            <span className="line-name">
              <DishArt name={l.name} size={22} />
              {l.quantity} × {l.name}
            </span>
            <span className="leader" />
            <span>Rs {l.line_total}</span>
          </li>
        ))}
        <li className="muted">
          <span>Delivery fee</span>
          <span className="leader" />
          <span>Rs {order.delivery_fee}</span>
        </li>
        <li className="total">
          <span>Total</span>
          <span className="amount">Rs {order.total}</span>
        </li>
      </ul>
      <div className={styles.actions}>
        {open && order.estimated_delivery_local && (
          <p className="hint">
            Arriving around {order.estimated_delivery_local}. <Link href="/">Follow it live</Link>
          </p>
        )}
        <OrderAgain restaurant={order.restaurant.name} items={order.items} />
      </div>
    </li>
  );
}
