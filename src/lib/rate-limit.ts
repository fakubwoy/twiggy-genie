import { HttpError } from "./http";

/**
 * A fixed-window rate limiter kept in memory. That is enough for one server
 * instance (the Railway deploy runs one); with several instances each would
 * count separately, and a shared store such as Redis would be needed.
 */
const windows = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(key: string, limit: number, windowMs: number, now = Date.now()) {
  // Forget finished windows now and then so the map cannot grow without bound.
  if (windows.size > 10_000) {
    for (const [k, w] of windows) if (w.resetAt <= now) windows.delete(k);
  }
  const w = windows.get(key);
  if (!w || w.resetAt <= now) {
    windows.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }
  w.count++;
  if (w.count > limit) {
    const seconds = Math.ceil((w.resetAt - now) / 1000);
    throw new HttpError(429, `Too many requests. Try again in ${seconds} seconds.`);
  }
}

/** The caller's IP as the proxy in front of us reports it (first X-Forwarded-For entry). */
export function clientIp(request: Request): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0].trim() || request.headers.get("x-real-ip") || "unknown";
}

/** For tests only. */
export function resetRateLimits() {
  windows.clear();
}
