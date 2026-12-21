import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, isNull, or } from "drizzle-orm";
import { authTokens, users, type User } from "@/db/schema";
import type { Db } from "@/db/types";

export type TokenKind = "session" | "api";

const PREFIX: Record<TokenKind, string> = { session: "tgs", api: "tg" };

/**
 * Tokens are 32 random bytes, so a fast SHA-256 is enough to store them
 * safely (unlike passwords, they cannot be brute-forced from the hash).
 */
export function hashToken(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

export async function issueToken(db: Db, userId: string, kind: TokenKind, ttlDays: number): Promise<string> {
  const raw = `${PREFIX[kind]}_${randomBytes(32).toString("base64url")}`;
  await db.insert(authTokens).values({
    userId,
    kind,
    tokenHash: hashToken(raw),
    expiresAt: new Date(Date.now() + ttlDays * 86_400_000),
  });
  return raw;
}

export async function userForToken(db: Db, raw: string, kind: TokenKind, now = new Date()): Promise<User | null> {
  if (!raw || raw.length > 200) return null;
  const [row] = await db
    .select({ user: users })
    .from(authTokens)
    .innerJoin(users, eq(authTokens.userId, users.id))
    .where(
      and(
        eq(authTokens.tokenHash, hashToken(raw)),
        eq(authTokens.kind, kind),
        or(isNull(authTokens.expiresAt), gt(authTokens.expiresAt, now)),
      ),
    );
  return row?.user ?? null;
}

export async function revokeToken(db: Db, raw: string): Promise<void> {
  await db.delete(authTokens).where(eq(authTokens.tokenHash, hashToken(raw)));
}

/** Extracts the raw token from an "Authorization: Bearer <token>" header. */
export function bearerFrom(request: Request): string | null {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(\S+)$/i.exec(header);
  return match ? match[1] : null;
}
