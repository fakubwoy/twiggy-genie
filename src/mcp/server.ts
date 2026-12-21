import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { User } from "@/db/schema";
import type { Db } from "@/db/types";
import { DomainError } from "@/domain/errors";
import { UNTRUSTED_NOTICE } from "@/domain/untrusted";
import { TWIGGY_TOOLS } from "@/tools/twiggy-tools";

/**
 * Turns a domain call into an MCP tool result. Success returns the typed
 * object as structuredContent plus a JSON text copy for clients that only read
 * text. Business-rule failures come back as isError results the model can read
 * and explain, not as protocol errors.
 */
async function run(fn: () => Promise<object>, opts: { untrusted?: boolean } = {}): Promise<CallToolResult> {
  try {
    const data = await fn();
    const text = JSON.stringify(data);
    return {
      structuredContent: data as Record<string, unknown>,
      content: [{ type: "text", text: opts.untrusted ? `${UNTRUSTED_NOTICE}\n${text}` : text }],
    };
  } catch (err) {
    if (err instanceof DomainError) {
      return {
        isError: true,
        content: [{ type: "text", text: JSON.stringify({ error: { code: err.code, message: err.message, details: err.details } }) }],
      };
    }
    throw err;
  }
}

/** One server instance per request, bound to the authenticated user. Tools come from the shared list. */
export function createTwiggyMcpServer(db: Db, user: User): McpServer {
  const server = new McpServer({ name: "twiggy", version: "0.1.0" });
  for (const tool of TWIGGY_TOOLS) {
    server.registerTool(
      tool.name,
      {
        title: tool.title,
        description: tool.description,
        inputSchema: tool.input,
        outputSchema: tool.output,
        annotations: tool.annotations,
      },
      // The SDK has already validated args against tool.input.
      (args: Record<string, unknown>) => run(() => tool.run({ db, user }, args), { untrusted: tool.untrusted }),
    );
  }
  return server;
}
