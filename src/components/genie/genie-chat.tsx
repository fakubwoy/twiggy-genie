"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { GenieEvent } from "@/agent/genie";
import type { TranscriptItem } from "@/agent/transcript";
import type { Usual } from "@/domain/memory";
import type { Moment } from "@/domain/moment";
import type { PartyView } from "@/domain/party";
import type { CartView, OrderPreview, OrderView, SearchResult } from "@/domain/views";
import type { PublicUser } from "@/lib/current-user";
import { takeFirstMessage } from "@/lib/first-message";
import { Chai, DishArt, Handi, Samosa } from "../food-art";
import { BagIcon, LampIcon, SendIcon } from "../icons";
import { DishShelf, shelfDishes } from "./dish-shelf";
import { MicButton, type VoiceState } from "./mic-button";
import { Markdown } from "./markdown";
import { STAGE_TEXT, SidePanel, type RuleFlash } from "./side-panel";
import { PreviewCard, Steps, type PreviewStatus, type ToolItem } from "./tool-trace";

type StreamEvent = GenieEvent | { type: "conversation"; id: string };

/** What the empty message box says while the microphone is in use. */
const VOICE_HINT: Record<VoiceState, string> = {
  idle: "Tell Genie what you want",
  listening: "Listening... just talk",
  writing: "Writing that down...",
};

/** Orders in these states never change again, so there is nothing to track live. */
const FINAL = ["DELIVERED", "CANCELLED"];

/** Reads a newline-delimited JSON stream and calls onEvent for each line as it arrives. */
async function readEvents(res: Response, onEvent: (e: StreamEvent) => void) {
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop()!;
    for (const line of lines) if (line.trim()) onEvent(JSON.parse(line));
  }
}

/**
 * Each preview is "waiting" until the user answers, "placed" once an order
 * follows it, or "replaced" when a newer preview comes after it.
 */
function previewStatuses(items: TranscriptItem[]): Map<string, PreviewStatus> {
  const status = new Map<string, PreviewStatus>();
  let open: string | null = null;
  for (const it of items) {
    if (it.kind !== "tool" || !it.ok) continue;
    if (it.name === "preview_order") {
      if (open) status.set(open, "replaced");
      open = it.id;
    }
    if (it.name === "place_order" && open) {
      status.set(open, "placed");
      open = null;
    }
  }
  if (open) status.set(open, "waiting");
  return status;
}

/** Groups the flat transcript for display: consecutive tool calls become one block of steps. */
type Block =
  | { kind: "user"; text: string; key: number }
  | { kind: "assistant"; text: string; key: number }
  | { kind: "steps"; items: ToolItem[]; key: number };
function toBlocks(items: TranscriptItem[]): Block[] {
  const blocks: Block[] = [];
  items.forEach((it, i) => {
    const last = blocks[blocks.length - 1];
    if (it.kind === "tool") {
      if (last?.kind === "steps") last.items.push(it);
      else blocks.push({ kind: "steps", items: [it], key: i });
    } else if (it.kind === "user") blocks.push({ kind: "user", text: it.text, key: i });
    else blocks.push({ kind: "assistant", text: it.text, key: i });
  });
  return blocks;
}

/** Which profile rule a tool result shows at work, if any (for the side panel flash). */
function ruleFrom(name: string, ok: boolean, result: unknown): "diet" | "allergen" | null {
  if (!ok) {
    const code = (result as { code?: string })?.code;
    return code === "DIET_CONFLICT" ? "diet" : code === "ALLERGEN_CONFLICT" ? "allergen" : null;
  }
  if (name === "search_restaurants") {
    const hidden = (result as SearchResult).hidden_for_profile;
    if (hidden?.count) return hidden.reasons.some((r) => r.includes("allergen")) ? "allergen" : "diet";
  }
  return null;
}

export function GenieChat({ user }: { user: PublicUser }) {
  const storageKey = `genie:conversation:${user.id}`;
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [items, setItems] = useState<TranscriptItem[]>([]);
  const [restored, setRestored] = useState(false);
  const [cart, setCart] = useState<CartView | null>(null);
  const [order, setOrder] = useState<OrderView | null>(null);
  const [celebrate, setCelebrate] = useState(false);
  const [flash, setFlash] = useState<RuleFlash>(null);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [voice, setVoice] = useState<VoiceState>("idle");
  const [error, setError] = useState<{ message: string; retry: string } | null>(null);
  const [announce, setAnnounce] = useState("");
  const [usual, setUsual] = useState<Usual | null>(null);
  const [moment, setMoment] = useState<Moment | null>(null);
  const [party, setParty] = useState<PartyView | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const typedBefore = useRef(""); // what the message box held when the microphone was tapped
  const sheet = useRef<HTMLDialogElement>(null);
  const spokenStatus = useRef<string | null>(null);
  // True while the view should follow new content; false once the user scrolls up to read back.
  const follow = useRef(true);

  // showModal() would focus the close handle and show its focus ring; focus the
  // sheet itself instead. Tab still reaches the handle.
  function openSheet() {
    sheet.current?.showModal();
    sheet.current?.focus();
  }

  /** Brings back the last conversation from this browser. Returns its id, or null when there is none. */
  const restore = useEffectEvent(async (): Promise<string | null> => {
    // Next keeps this page alive while the user looks at another one, so on
    // the way back the conversation can still be here. Leave it alone then.
    if (items.length > 0) return conversationId;
    const saved = localStorage.getItem(storageKey);
    if (!saved) return null;
    const res = await fetch(`/api/chat?conversation_id=${saved}`).catch(() => null);
    if (!res?.ok) return null;
    const data = await res.json();
    setConversationId(saved);
    setRestored(true); // restored history appears without entrance animations
    setItems(data.items ?? []);
    return saved;
  });

  // On load: the cart, ideas and any open order from the server.
  useEffect(() => {
    refreshCart();
    // The dish this user orders most, offered as a one-tap chip on the empty chat.
    fetch("/api/me/memory")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { usuals: Usual[] } | null) => setUsual(d?.usuals[0] ?? null));
    // A group order in progress, so the side panel can show who is at the table.
    fetch("/api/me/party")
      .then((r) => (r.ok ? r.json() : null))
      .then(setParty);
    // Time of day and weather in the user's city, for ideas that fit right now.
    fetch("/api/moment")
      .then((r) => (r.ok ? r.json() : null))
      .then(setMoment);
    // Bring back an order that is still on its way, so tracking survives a reload.
    fetch("/api/orders?limit=1")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { orders: OrderView[] } | null) => {
        const latest = d?.orders[0];
        if (latest && !FINAL.includes(latest.status)) {
          spokenStatus.current = latest.status;
          setOrder((current) => current ?? latest);
        }
      });
  }, [storageKey]);

  // Live tracking: while the order is in progress, the server pushes each new
  // status over Server-Sent Events. EventSource reconnects by itself if the
  // connection drops; the effect closes it once the order is delivered or cancelled.
  const liveOrderId = order && !FINAL.includes(order.status) ? order.order_id : null;
  useEffect(() => {
    if (!liveOrderId) return;
    const source = new EventSource(`/api/orders/${liveOrderId}/events`);
    source.addEventListener("status", (event) => {
      const next = JSON.parse(event.data) as OrderView;
      setOrder(next);
      // Tell screen readers about real changes, not the copy sent when the stream opens.
      if (spokenStatus.current !== next.status) {
        spokenStatus.current = next.status;
        setAnnounce(`Your order: ${STAGE_TEXT[next.status]}`);
      }
    });
    return () => source.close();
  }, [liveOrderId]);

  // Follow new content unless the user has scrolled up to read back.
  useEffect(() => {
    const el = scroller.current;
    if (!el || !follow.current) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ top: el.scrollHeight, behavior: reduce || restored ? "auto" : "smooth" });
  }, [items, restored, busy, error]);

  function refreshCart() {
    fetch("/api/cart")
      .then((r) => (r.ok ? r.json() : null))
      .then(setCart);
  }

  function newChat() {
    localStorage.removeItem(storageKey);
    setConversationId(null);
    setItems([]);
    setError(null);
    setCelebrate(false);
    composer.current?.focus();
  }

  // Applies one streamed event to the transcript and the side panel.
  function apply(e: StreamEvent) {
    if (e.type === "conversation") {
      setConversationId(e.id);
      localStorage.setItem(storageKey, e.id);
    } else if (e.type === "text") {
      setItems((prev) => {
        const last = prev[prev.length - 1];
        // Keep appending to the reply being streamed; start a new one after a tool call.
        if (last?.kind === "assistant") return [...prev.slice(0, -1), { ...last, text: last.text + e.delta }];
        return [...prev, { kind: "assistant", text: e.delta }];
      });
    } else if (e.type === "tool_call") {
      setItems((prev) => [...prev, { kind: "tool", id: e.id, name: e.name, args: e.args }]);
    } else if (e.type === "tool_result") {
      setItems((prev) => prev.map((it) => (it.kind === "tool" && it.id === e.id ? { ...it, ok: e.ok, result: e.result } : it)));
      const rule = ruleFrom(e.name, e.ok, e.result);
      if (rule) setFlash((f) => ({ rule, n: (f?.n ?? 0) + 1 }));
      if (!e.ok) return;
      if (e.name === "add_to_cart" || e.name === "view_cart") setCart(e.result as CartView);
      if (e.name === "set_group") setParty(e.result as PartyView);
      if (["place_order", "track_order", "cancel_order"].includes(e.name)) {
        const placed = e.result as OrderView;
        spokenStatus.current = placed.status;
        setOrder(placed);
      }
      if (e.name === "place_order") {
        setCelebrate(true);
        setAnnounce("Order placed");
        refreshCart(); // the cart is emptied once the order is placed
        setParty(null); // and the group ends with it
      }
    } else if (e.type === "error") {
      setError({ message: e.message, retry: "" });
    }
  }

  async function send(text: string, conversation = conversationId) {
    const message = text.trim();
    if (!message || busy) return;
    setInput("");
    setError(null);
    setRestored(false);
    setBusy(true);
    follow.current = true; // sending a message always brings the view back down
    setItems((prev) => [...prev, { kind: "user", text: message }]);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message, conversation_id: conversation ?? undefined }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error?.message ?? "Genie could not answer");
      }
      await readEvents(res, (e) => {
        apply(e);
        if (e.type === "error") setError({ message: e.message, retry: message });
      });
    } catch (err) {
      setError({ message: (err as Error).message, retry: message });
    } finally {
      setBusy(false);
    }
  }

  // Arriving from the landing page or "Order again": say what was chosen there.
  const sendFirst = useEffectEvent((conversation: string | null) => {
    const first = takeFirstMessage();
    if (!first) return;
    if (busy) setInput(first); // Genie is still answering: leave it ready to send
    else send(first, conversation);
  });
  // History first, then the new message, so it lands at the end of the right conversation.
  useEffect(() => {
    let left = false;
    const timer = setTimeout(async () => {
      const conversation = await restore();
      if (!left) sendFirst(conversation);
    });
    return () => {
      left = true;
      clearTimeout(timer);
    };
  }, []);

  const statuses = previewStatuses(items);
  const waitingId = [...statuses].find(([, s]) => s === "waiting")?.[0];
  const blocks = toBlocks(items);
  const lastBlock = blocks[blocks.length - 1];
  const thinking = busy && lastBlock?.kind !== "assistant";
  const cartCount = cart?.item_count ?? 0;

  return (
    <div className="genie">
      <section className="chat" aria-label="Chat with Genie">
        <div className="chat-head">
          <div className="chat-id">
            <span className={`genie-badge ${busy ? "working" : ""}`} aria-hidden>
              <LampIcon size={22} />
            </span>
            <div>
              <h1>Genie</h1>
              <p className="hint">{busy ? "On it..." : "Shows every step. Never orders without your yes."}</p>
            </div>
          </div>
          <div className="actions">
            {items.length > 0 && (
              <button className="button small ghost new-chat" onClick={newChat} disabled={busy}>
                New chat
              </button>
            )}
            <button className="cart-pill" onClick={openSheet} aria-label={`Cart, ${cartCount} items`}>
              <BagIcon />
              {cartCount > 0 ? (
                <>
                  <span key={cartCount} className="count">
                    {cartCount}
                  </span>
                  <span className="num">Rs {cart?.total}</span>
                </>
              ) : (
                "Cart"
              )}
            </button>
          </div>
        </div>

        <div
          className="messages"
          ref={scroller}
          data-restored={restored || undefined}
          onScroll={(e) => {
            const el = e.currentTarget;
            follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
          }}
        >
          <div className="thread" aria-live="polite">
            {items.length === 0 && (
              <div className="empty">
                <div className="empty-scene" aria-hidden>
                  <Chai size={56} className="bob" style={{ "--i": 1 } as React.CSSProperties} />
                  <Handi size={104} />
                  <Samosa size={52} className="bob" style={{ "--i": 2 } as React.CSSProperties} />
                </div>
                <h2>Hi{user.name ? ` ${user.name}` : ""}, what are you craving?</h2>
                <p className="hint">{moment ? `${moment.line} ` : ""}I know your food rules. Type or speak, in English or Hinglish.</p>
                <div className="suggestions">
                  {usual && (
                    <button className="chip-button usual" onClick={() => send("Order my usual")}>
                      <DishArt name={usual.name} size={22} />
                      My usual: {usual.name}
                    </button>
                  )}
                  {moment?.ideas.map(({ text, art }) => (
                    <button key={text} className="chip-button" onClick={() => send(text)}>
                      <DishArt name={art} size={22} />
                      {text}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {blocks.map((b, index) => {
              if (b.kind === "user") {
                return (
                  <div key={b.key} className="msg-user">
                    {b.text}
                  </div>
                );
              }
              if (b.kind === "assistant") {
                const streaming = busy && b === lastBlock;
                return (
                  <div key={b.key} className="genie-turn">
                    <span className="genie-avatar" aria-hidden>
                      <LampIcon size={15} />
                    </span>
                    <div className={`prose ${streaming ? "streaming" : ""}`}>
                      <Markdown text={b.text} />
                    </div>
                  </div>
                );
              }
              const previews = b.items.filter((t) => t.name === "preview_order" && t.ok);
              const next = blocks[index + 1];
              // Mark Genie's picks once its reply is complete, so cards do not reshuffle while it types.
              const reply = next?.kind === "assistant" && !(busy && next === lastBlock) ? next.text : "";
              const dishes = shelfDishes(b.items, reply);
              return (
                <div key={b.key} className="steps-block">
                  <Steps items={b.items} waitingId={waitingId} />
                  {dishes.length > 0 && <DishShelf dishes={dishes} busy={busy} onAdd={send} />}
                  {previews.map((p) => (
                    <PreviewCard
                      key={p.id}
                      preview={p.result as OrderPreview}
                      status={statuses.get(p.id) ?? "replaced"}
                      busy={busy}
                      onConfirm={() => send("yes")}
                      onChange={() => composer.current?.focus()}
                    />
                  ))}
                </div>
              );
            })}

            {thinking && (
              <div className="genie-turn">
                <span className="genie-avatar thinking" aria-hidden>
                  <svg className="smoke" viewBox="0 0 16 18">
                    <path d="M4 17c-3-3 3-5 0-8s3-5 0-8" />
                    <path d="M11 17c-3-3 3-5 0-8s3-5 0-8" />
                  </svg>
                  <LampIcon size={15} />
                </span>
                <span className="shimmer">Genie is thinking</span>
              </div>
            )}

            {error && (
              <div className="chat-error" role="alert">
                <span>{error.message}</span>
                {error.retry && (
                  <button className="button small ghost" onClick={() => send(error.retry)}>
                    Try again
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        <form
          className="composer"
          onSubmit={(e) => {
            e.preventDefault();
            send(input);
          }}
        >
          <textarea
            ref={composer}
            rows={1}
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              setVoice("idle"); // typing takes over from the microphone
            }}
            onKeyDown={(e) => {
              // Enter sends; Shift+Enter adds a new line.
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send(input);
              }
            }}
            placeholder={busy ? "Genie is working..." : VOICE_HINT[voice]}
            maxLength={1000}
            aria-label="Message Genie"
          />
          <MicButton
            state={voice}
            disabled={busy}
            onState={(next) => {
              if (next === "listening") typedBefore.current = input.trim();
              setVoice(next);
            }}
            // The words go after anything that was typed before the microphone was tapped.
            onText={(text) => setInput([typedBefore.current, text].filter(Boolean).join(" "))}
            onProblem={(message) => setError(message ? { message, retry: "" } : null)}
          />
          <button className="send" disabled={busy || !input.trim()} aria-label="Send">
            <SendIcon />
          </button>
        </form>
      </section>

      <SidePanel user={user} cart={cart} order={order} celebrate={celebrate} flash={flash} busy={busy} onSay={send} party={party} />

      {/* Mobile: the same panel as a bottom sheet. Clicking the backdrop closes it. */}
      <dialog
        ref={sheet}
        className="sheet"
        tabIndex={-1}
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
      >
        <button className="sheet-close" aria-label="Close" onClick={() => sheet.current?.close()} />
        <SidePanel user={user} cart={cart} order={order} celebrate={celebrate} flash={flash} busy={busy} onSay={send} party={party} />
      </dialog>

      <p className="sr-only" aria-live="assertive">
        {announce}
      </p>
    </div>
  );
}
