import Link from "next/link";
import { Suspense } from "react";
import { GenieChat } from "@/components/genie/genie-chat";
import { currentUser } from "@/lib/current-user";

export default function Home() {
  return (
    <Suspense fallback={<main className="page" />}>
      <HomeContent />
    </Suspense>
  );
}

async function HomeContent() {
  const user = await currentUser();
  if (user) {
    return (
      <main className="page wide">
        <GenieChat user={user} />
      </main>
    );
  }
  return (
    <main className="page narrow">
      <section className="card">
        <h1>Order food by chatting with Genie</h1>
        <p className="hint" style={{ marginTop: "0.5rem" }}>
          Say what you feel like eating. Genie searches, builds your cart and shows a preview, and only orders after you say
          yes. Your diet and allergies are enforced by the app itself, not just by the AI.
        </p>
        <p style={{ marginTop: "1.25rem", display: "flex", gap: "0.75rem" }}>
          <Link href="/signup" className="button">
            Create an account
          </Link>
          <Link href="/login" className="button secondary" style={{ marginTop: 0 }}>
            Sign in
          </Link>
        </p>
        <p className="hint" style={{ marginTop: "1.25rem" }}>
          Developers: the same tools are an MCP server at <code>/mcp</code> (Streamable HTTP, Bearer token from your profile).
        </p>
      </section>
    </main>
  );
}
