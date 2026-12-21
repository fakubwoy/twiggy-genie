import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { getDb } from "@/db/client";
import { bearerFrom, userForToken } from "@/lib/auth/tokens";
import { createTwiggyMcpServer } from "@/mcp/server";

/**
 * Remote MCP endpoint (Streamable HTTP). Stateless: every POST authenticates
 * its bearer token, builds a server bound to that user and answers with JSON,
 * so it runs on serverless functions with no session affinity.
 */
async function handle(request: Request): Promise<Response> {
  const db = getDb();
  const token = bearerFrom(request);
  const user = token ? await userForToken(db, token, "api") : null;
  if (!user) {
    return Response.json(
      { jsonrpc: "2.0", error: { code: -32001, message: "Missing or invalid bearer token" }, id: null },
      { status: 401, headers: { "WWW-Authenticate": 'Bearer realm="twiggy"' } },
    );
  }

  const server = createTwiggyMcpServer(db, user);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  return transport.handleRequest(request, {
    authInfo: { token: token!, clientId: user.id, scopes: [] },
  });
}

export const POST = handle;

// Stateless servers do not offer a server-to-client SSE stream or sessions.
function methodNotAllowed(): Response {
  return Response.json(
    { jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed" }, id: null },
    { status: 405, headers: { Allow: "POST" } },
  );
}
export const GET = methodNotAllowed;
export const DELETE = methodNotAllowed;
