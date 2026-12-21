"use client";

import { useEffect, useState } from "react";
import { DishArt } from "@/components/food-art";
import { Glyph } from "@/components/icons";
import type { Note, Usual } from "@/domain/memory";

/** Shows what Genie remembers, so nothing about the user is stored out of their sight, and lets them delete it. */
export function MemoryCard() {
  const [memory, setMemory] = useState<{ notes: Note[]; usuals: Usual[] } | null>(null);

  useEffect(() => {
    fetch("/api/me/memory")
      .then((r) => (r.ok ? r.json() : null))
      .then(setMemory);
  }, []);

  async function forget(id: number) {
    const res = await fetch(`/api/me/memory/${id}`, { method: "DELETE" });
    if (res.ok) setMemory((m) => m && { ...m, notes: m.notes.filter((n) => n.id !== id) });
  }

  const empty = memory !== null && memory.notes.length === 0 && memory.usuals.length === 0;
  return (
    <section className="card">
      <h2 className="with-glyph">
        <span className="glyph-badge">
          <Glyph name="bookmark" size={16} />
        </span>
        What Genie remembers
      </h2>
      <p className="hint">
        Tastes you mention in chat, and what you order most. They shape suggestions only: your diet and allergies above
        are what the app enforces.
      </p>
      {empty && <p className="hint">Nothing yet. Tell Genie something like &ldquo;I don&rsquo;t like mushrooms&rdquo;.</p>}
      {memory && memory.notes.length > 0 && (
        <ul className="memory-list">
          {memory.notes.map((n) => (
            <li key={n.id}>
              <span>{n.note}</span>
              <button className="link-button" type="button" onClick={() => forget(n.id)} aria-label={`Forget: ${n.note}`}>
                Forget
              </button>
            </li>
          ))}
        </ul>
      )}
      {memory && memory.usuals.length > 0 && (
        <>
          <h3 className="memory-sub">Your usuals</h3>
          <ul className="memory-list">
            {memory.usuals.map((u) => (
              <li key={u.dish_id}>
                <span className="usual-line">
                  <DishArt name={u.name} size={26} />
                  <span>
                    {u.name} <small>from {u.restaurant}</small>
                  </span>
                </span>
                <small>
                  {u.times_ordered} order{u.times_ordered === 1 ? "" : "s"}
                </small>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
