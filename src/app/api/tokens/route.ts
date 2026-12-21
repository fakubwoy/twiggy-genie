import { getDb } from "@/db/client";
import { sessionUser } from "@/lib/auth/session";
import { issueToken } from "@/lib/auth/tokens";
import { HttpError, json, route } from "@/lib/http";

const API_TOKEN_DAYS = 30;

// A signed-in web user creates a bearer token to connect an MCP client
// (Claude Desktop, Cursor, MCP Inspector). The raw token is shown once.
export const POST = route(async () => {
  const db = getDb();
  const user = await sessionUser(db);
  if (!user) throw new HttpError(401, "Sign in first");
  return json({ token: await issueToken(db, user.id, "api", API_TOKEN_DAYS) }, 201);
});
