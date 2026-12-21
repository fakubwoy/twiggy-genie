"use client";

import { useEffect, useRef, useState } from "react";
import type { GenieEvent } from "@/agent/genie";
import type { TranscriptItem } from "@/agent/transcript";
import type { CartView, OrderPreview, OrderView } from "@/domain/views";
import type { PublicUser } from "@/lib/current-user";
import { Markdown } from "./markdown";
import { SidePanel } from "./side-panel";
import { PreviewCard, ToolTrace } from "./tool-trace";

type StreamEvent = GenieEvent | { type: "conversation"; id: string };

const SUGGESTIONS = ["Something spicy under 300", "Chicken biryani for two", "A dessert under 150", "Surprise me with a light lunch"];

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

export function GenieChat({ user }: { user: PublicUser }) {
  const storageKey = `genie:conversation:${user.id}`;
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [items, setItems] = useState<TranscriptItem[]>([]);
  const [cart, setCart] = useState<CartView | null>(null);
  const [order, setOrder] = useState<OrderView | null>(null);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottom = useRef<HTMLDivElement>(null);

  // On load: restore the last conversation from this browser, and the cart from the server.
  useEffect(() => {
    const saved = localStorage.getItem(storageKey);
    if (saved) {
      fetch(`/api/chat?conversation_id=${saved}`)
        .then((r) => r.json())
        .then((d) => {
          setConversationId(saved);
          setItems(d.items ?? []);
        });
    }
    refreshCart();
  }, [storageKey]);

  // Braces matter: newer browsers return a Promise from scrollIntoView, and an
  // effect must return nothing or a cleanup function.
  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [items]);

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
  }

  // Applies one streamed event to the transcript and the side panel.
  function apply(e: StreamEvent) {
    if (e.type === "conversation") {
      setConversationId(e.id);
      localStorage.setItem(storageKey, e.id);
    } else if (e.type === "text") {
      setItems((prev) => {
        const last = prev[prev.length - 1];
        // Keep appending to the reply being streamed; start a new bubble after a tool call.
        if (last?.kind === "assistant") return [...prev.slice(0, -1), { ...last, text: last.text + e.delta }];
        return [...prev, { kind: "assistant", text: e.delta }];
      });
    } else if (e.type === "tool_call") {
      setItems((prev) => [...prev, { kind: "tool", id: e.id, name: e.name, args: e.args }]);
    } else if (e.type === "tool_result") {
      setItems((prev) => prev.map((it) => (it.kind === "tool" && it.id === e.id ? { ...it, ok: e.ok, result: e.result } : it)));
      if (!e.ok) return;
      if (e.name === "add_to_cart" || e.name === "view_cart") setCart(e.result as CartView);
      if (["place_order", "track_order", "cancel_order"].includes(e.name)) setOrder(e.result as OrderView);
      if (e.name === "place_order") refreshCart(); // the cart is emptied once the order is placed
    } else if (e.type === "error") {
      setError(e.message);
    }
  }

  async function send(text: string) {
    const message = text.trim();
    if (!message || busy) return;
    setInput("");
    setError(null);
    setBusy(true);
    setItems((prev) => [...prev, { kind: "user", text: message }]);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message, conversation_id: conversationId ?? undefined }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error?.message ?? "Genie could not answer");
      }
      await readEvents(res, apply);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const last = items[items.length - 1];
  const thinking = busy && last?.kind !== "assistant";

  return (
    <div className="genie">
      <section className="chat" aria-label="Chat with Genie">
        <div className="chat-head">
          <div>
            <h1>Genie</h1>
            <p className="hint">Tell me what you feel like eating. I show every step and never order without your yes.</p>
          </div>
          {items.length > 0 && (
            <button className="link-button" onClick={newChat} disabled={busy}>
              New chat
            </button>
          )}
        </div>

        <div className="messages" aria-live="polite">
          {items.length === 0 && (
            <div className="empty">
              <p>Hi{user.name ? ` ${user.name}` : ""}! What are you in the mood for?</p>
              <div className="suggestions">
                {SUGGESTIONS.map((s) => (
                  <button key={s} className="chip-button" onClick={() => send(s)}>
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}
          {items.map((item, i) =>
            item.kind === "user" ? (
              <div key={i} className="msg user">
                {item.text}
              </div>
            ) : item.kind === "assistant" ? (
              <div key={i} className="msg assistant">
                <Markdown text={item.text} />
              </div>
            ) : (
              <div key={i}>
                <ToolTrace item={item} />
                {item.name === "preview_order" && item.ok && <PreviewCard preview={item.result as OrderPreview} />}
              </div>
            ),
          )}
          {thinking && <div className="msg assistant typing">Genie is thinking...</div>}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div ref={bottom} />
        </div>

        <form
          className="composer"
          onSubmit={(e) => {
            e.preventDefault();
            send(input);
          }}
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={busy ? "Genie is working..." : "e.g. paneer biryani under 300, or yes to confirm"}
            maxLength={1000}
            aria-label="Message Genie"
            autoFocus
          />
          <button className="button" disabled={busy || !input.trim()}>
            Send
          </button>
        </form>
      </section>

      <SidePanel user={user} cart={cart} order={order} />
    </div>
  );
}
