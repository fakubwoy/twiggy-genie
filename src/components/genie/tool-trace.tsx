import type { TranscriptItem } from "@/agent/transcript";
import type { CartView, OrderPreview, OrderView, SearchResult } from "@/domain/views";

type ToolItem = Extract<TranscriptItem, { kind: "tool" }>;

const LABELS: Record<string, string> = {
  search_restaurants: "Searched restaurants",
  get_menu: "Opened a menu",
  add_to_cart: "Updated the cart",
  view_cart: "Checked the cart",
  preview_order: "Prepared an order preview",
  place_order: "Placed the order",
  track_order: "Checked the order status",
  cancel_order: "Cancelled the order",
};

/** One-line summary of a tool result, so the trace is readable without opening it. */
function summary(item: ToolItem): string {
  if (item.ok === undefined) return "running...";
  if (!item.ok) return `refused: ${(item.result as { message?: string })?.message ?? "error"}`;
  const r = item.result;
  switch (item.name) {
    case "search_restaurants": {
      const s = r as SearchResult;
      const hidden = s.hidden_for_profile?.count ? `, ${s.hidden_for_profile.count} hidden by your profile` : "";
      return `${s.count} restaurant${s.count === 1 ? "" : "s"} found${hidden}`;
    }
    case "add_to_cart":
    case "view_cart": {
      const c = r as CartView;
      return `${c.item_count} item${c.item_count === 1 ? "" : "s"}, Rs ${c.total}`;
    }
    case "preview_order":
      return `Rs ${(r as OrderPreview).total}, waiting for your yes`;
    case "place_order":
    case "track_order":
    case "cancel_order":
      return (r as OrderView).status.replaceAll("_", " ").toLowerCase();
    default:
      return "done";
  }
}

/** A collapsible row per tool call: what Genie did, with the exact arguments and result inside. */
export function ToolTrace({ item }: { item: ToolItem }) {
  const state = item.ok === undefined ? "running" : item.ok ? "ok" : "refused";
  return (
    <details className={`tool ${state}`}>
      <summary>
        <span className="tool-dot" aria-hidden />
        <span className="tool-label">{LABELS[item.name] ?? item.name}</span>
        <span className="tool-summary">{summary(item)}</span>
      </summary>
      <div className="tool-body">
        <div>
          <b>{item.name}</b> <code>{JSON.stringify(item.args)}</code>
        </div>
        {item.result !== undefined && <pre>{JSON.stringify(item.result, null, 2)}</pre>}
      </div>
    </details>
  );
}

/** The confirmation card shown under a successful preview_order. */
export function PreviewCard({ preview }: { preview: OrderPreview }) {
  return (
    <div className="preview-card">
      <div className="preview-head">
        <b>Order preview</b>
        <span>{preview.cart.restaurant?.name}</span>
      </div>
      <ul>
        {preview.cart.items.map((l) => (
          <li key={l.dish_id}>
            <span>
              {l.quantity} x {l.name}
            </span>
            <span>Rs {l.line_total}</span>
          </li>
        ))}
        <li className="muted">
          <span>Delivery fee</span>
          <span>Rs {preview.cart.delivery_fee}</span>
        </li>
        <li className="total">
          <span>Total</span>
          <span>Rs {preview.total}</span>
        </li>
      </ul>
      <p className="hint">
        To {preview.delivery_address}
        {preview.cart.eta_minutes ? `, about ${preview.cart.eta_minutes} min` : ""}
      </p>
      {preview.requires_high_value_confirmation && <p className="warn">Above Rs 2000: Genie will ask you to confirm twice.</p>}
      {preview.budget.over_budget && <p className="warn">Over your default budget of Rs {preview.budget.default_budget}.</p>}
      <p className="hint">Reply &quot;yes&quot; to place it, or tell Genie what to change.</p>
    </div>
  );
}
