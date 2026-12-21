"use client";

/**
 * Last resort when the root layout itself fails, so globals.css and the fonts
 * may not be loaded: inline styles only.
 */
export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: "100vh", display: "grid", placeItems: "center", background: "#f7f3ea", color: "#1c2117", fontFamily: "system-ui, sans-serif" }}>
        <main style={{ textAlign: "center", padding: 24 }}>
          <h1 style={{ fontFamily: "Georgia, serif", fontWeight: 400 }}>Twiggy Genie hit an error.</h1>
          <p>Nothing was ordered. Please try again.</p>
          <button onClick={reset} style={{ font: "inherit", padding: "10px 18px", borderRadius: 10, border: 0, background: "#2f6b3a", color: "#fbfaf4", cursor: "pointer" }}>
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
