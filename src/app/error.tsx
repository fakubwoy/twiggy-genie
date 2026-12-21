"use client";

import { Chai } from "@/components/food-art";

/** Shown when a page throws. The digest lets us find the matching server log line. */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main id="main" className="page narrow status-page">
      <Chai size={110} />
      <p className="eyebrow">Something boiled over</p>
      <h1>This page hit an error.</h1>
      <p className="lede">Nothing was ordered. Try again, and if it keeps happening, start a new chat.</p>
      <button className="button" onClick={reset}>
        Try again
      </button>
      {error.digest && <p className="hint">Reference: {error.digest}</p>}
    </main>
  );
}
