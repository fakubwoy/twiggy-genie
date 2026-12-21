import Link from "next/link";

// Placeholder home page. The Genie chat UI replaces this next.
export default function Home() {
  return (
    <main className="page narrow">
      <section className="card">
        <h1>Order food by chatting with Genie</h1>
        <p className="hint" style={{ marginTop: "0.5rem" }}>
          The chat is on its way. The Twiggy Commerce API and MCP server are live.
        </p>
        <ul className="hint" style={{ margin: "1rem 0 0 1.25rem" }}>
          <li>
            MCP endpoint: <code>/mcp</code> (Streamable HTTP, Bearer token from your <Link href="/profile">profile</Link>)
          </li>
          <li>
            Test token: <code>POST /api/eval/token</code>
          </li>
        </ul>
      </section>
    </main>
  );
}
