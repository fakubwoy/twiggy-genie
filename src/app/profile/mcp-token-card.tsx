"use client";

import { useState } from "react";
import { CopyButton } from "@/components/copy-button";
import { Glyph } from "@/components/icons";
import { sendJson } from "@/lib/api-client";
import styles from "./mcp-token-card.module.css";

/** Everything needed to connect an MCP client: the address, a token, and a command to test them. */
export function McpTokenCard({ url }: { url: string }) {
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function create() {
    setError(null);
    try {
      setToken((await sendJson<{ token: string }>("/api/tokens", {})).token);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const command = `npx @modelcontextprotocol/inspector --cli ${url} --transport http --header "Authorization: Bearer ${token}" --method tools/list`;
  return (
    <section className="card">
      <h2 className="with-glyph">
        <span className="glyph-badge">
          <Glyph name="plug" size={16} />
        </span>
        Connect an MCP client
      </h2>
      <p className="hint">
        Order from Claude Desktop, Cursor or any client that speaks Streamable HTTP. Your food rules apply there too.
      </p>
      <dl className={styles.rows}>
        <Row name="Server address" value={url} />
        {token && <Row name="Bearer token" value={token} note="Copy it now, it is not shown again. It lasts 30 days." />}
        {token && <Row name="Test it in a terminal" value={command} />}
      </dl>
      {!token && (
        <button className="button secondary" type="button" onClick={create}>
          Create token
        </button>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

function Row({ name, value, note }: { name: string; value: string; note?: string }) {
  return (
    <div>
      <dt>{name}</dt>
      <dd>
        <code>{value}</code>
        <CopyButton text={value} label="Copy" />
      </dd>
      {note && <dd className="hint">{note}</dd>}
    </div>
  );
}
