import { z } from "zod";
import { getDb } from "@/db/client";
import { createEvalUser, dietSchema } from "@/domain/users";
import { issueToken } from "@/lib/auth/tokens";
import { json, readJson, route } from "@/lib/http";
import { clientIp, rateLimit } from "@/lib/rate-limit";

// Contract endpoint for the contest's evaluation harness: every call creates a
// fresh user with this profile and returns an MCP bearer token for it.
const body = z.object({
  diet: dietSchema,
  allergens: z.array(z.string().max(40)).max(20).default([]),
  city: z.string().min(1).max(60),
  budget: z.number().int().positive().max(100_000).nullable().optional(),
});

const EVAL_TOKEN_DAYS = 30;

export const POST = route(async (request: Request) => {
  // Generous, because the evaluation harness may create many users quickly.
  rateLimit(`eval-token:${clientIp(request)}`, 120, 60_000);
  const profile = await readJson(request, body);
  const db = getDb();
  const user = await createEvalUser(db, profile);
  const token = await issueToken(db, user.id, "api", EVAL_TOKEN_DAYS);
  return json({ token });
});
