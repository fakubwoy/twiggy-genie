// Placeholder home page for day 1. The Genie chat UI replaces this later.
export default function Home() {
  return (
    <main style={{ maxWidth: 640, margin: "4rem auto", padding: "0 1.5rem", lineHeight: 1.6 }}>
      <h1>Twiggy Genie</h1>
      <p>The chat app is on its way. The Twiggy Commerce API and MCP server are live.</p>
      <ul>
        <li>
          MCP endpoint: <code>/mcp</code> (Streamable HTTP, Bearer token)
        </li>
        <li>
          Test token: <code>POST /api/eval/token</code>
        </li>
      </ul>
    </main>
  );
}
