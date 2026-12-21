"use client";

import { useState } from "react";
import { Glyph } from "@/components/icons";
import { sendJson } from "@/lib/api-client";

/** Lets a signed-in user create a bearer token for an MCP client (Claude Desktop, Cursor, MCP Inspector). */
export function McpTokenCard() {
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Filled in on click; reading window during render would differ between server and browser.
  const [mcpUrl, setMcpUrl] = useState("/mcp");

  async function create() {
    setError(null);
    try {
      setToken((await sendJson<{ token: string }>("/api/tokens", {})).token);
      setMcpUrl(`${window.location.origin}/mcp`);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <section className="card">
      <h2 className="with-glyph">
        <span className="glyph-badge">
          <Glyph name="plug" size={16} />
        </span>
        Connect an MCP client
      </h2>
      <p className="hint">
        Use Twiggy from Claude Desktop, Cursor or MCP Inspector. Server URL: <code>{mcpUrl}</code> (Streamable HTTP),
        with the token below as a Bearer token. It lasts 30 days.
      </p>
      {token ? (
        <>
          <p className="hint">Copy it now; it is not shown again.</p>
          <pre className="token">{token}</pre>
          <button className="button secondary" type="button" onClick={() => navigator.clipboard.writeText(token)}>
            Copy token
          </button>
        </>
      ) : (
        <button className="button secondary" type="button" onClick={create}>
          Create token
        </button>
      )}
      {error && <p className="error">{error}</p>}
    </section>
  );
}
