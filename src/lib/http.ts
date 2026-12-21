import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import type { User } from "@/db/schema";
import { getDb } from "@/db/client";
import { DomainError, type DomainErrorCode } from "@/domain/errors";
import { sessionUser } from "./auth/session";
import { bearerFrom, userForToken } from "./auth/tokens";

const STATUS: Partial<Record<DomainErrorCode, number>> = {
  INVALID_INPUT: 400,
  UNSUPPORTED_CITY: 400,
  NOT_FOUND: 404,
  CART_RESTAURANT_CONFLICT: 409,
  CONFIRMATION_INVALID: 409,
  CONFIRMATION_EXPIRED: 409,
  CONFIRMATION_USED: 409,
  CART_CHANGED: 409,
  HIGH_VALUE_CONFIRMATION_REQUIRED: 409,
  CANNOT_CANCEL: 409,
};

export class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export function json(data: unknown, status = 200): Response {
  return Response.json(data, { status });
}

/** Wraps a route handler so domain, validation and auth errors become JSON responses. */
export function route<Args extends unknown[]>(handler: (...args: Args) => Promise<Response>) {
  return async (...args: Args): Promise<Response> => {
    try {
      return await handler(...args);
    } catch (err) {
      // Let Next.js internal control-flow errors through (for example the one it
      // throws at build time to mark a GET handler as dynamic).
      unstable_rethrow(err);
      if (err instanceof DomainError) {
        // Guardrail refusals (diet, allergen, closed) default to 422.
        return json({ error: { code: err.code, message: err.message, details: err.details } }, STATUS[err.code] ?? 422);
      }
      if (err instanceof z.ZodError) {
        return json({ error: { code: "INVALID_INPUT", message: "Invalid request", issues: err.issues } }, 400);
      }
      if (err instanceof HttpError) {
        return json({ error: { code: "HTTP_" + err.status, message: err.message } }, err.status);
      }
      console.error(err);
      return json({ error: { code: "INTERNAL", message: "Something went wrong" } }, 500);
    }
  };
}

export async function readJson<T extends z.ZodType>(request: Request, schema: T): Promise<z.infer<T>> {
  const body: unknown = await request.json().catch(() => {
    throw new HttpError(400, "Body must be valid JSON");
  });
  return schema.parse(body);
}

/** Commerce API callers authenticate with the web session cookie or an API bearer token. */
export async function requireUser(request: Request): Promise<User> {
  const db = getDb();
  const bearer = bearerFrom(request);
  const user = bearer ? await userForToken(db, bearer, "api") : await sessionUser(db);
  if (!user) throw new HttpError(401, "Sign in or send a valid Bearer token");
  return user;
}
