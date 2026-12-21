import { beforeEach, describe, expect, it } from "vitest";
import { HttpError } from "@/lib/http";
import { clientIp, rateLimit, resetRateLimits } from "@/lib/rate-limit";

describe("rateLimit", () => {
  beforeEach(() => resetRateLimits());

  it("allows the limit, refuses the next call with 429, and opens again after the window", () => {
    for (let i = 0; i < 3; i++) rateLimit("k", 3, 1000, 0);
    let err: unknown;
    try {
      rateLimit("k", 3, 1000, 500);
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(HttpError);
    expect((err as HttpError).status).toBe(429);
    expect(() => rateLimit("k", 3, 1000, 1000)).not.toThrow();
  });

  it("counts keys separately", () => {
    rateLimit("a", 1, 1000, 0);
    expect(() => rateLimit("b", 1, 1000, 0)).not.toThrow();
  });

  it("reads the client IP from the first X-Forwarded-For entry", () => {
    const req = new Request("http://x", { headers: { "x-forwarded-for": "1.2.3.4, 10.0.0.1" } });
    expect(clientIp(req)).toBe("1.2.3.4");
  });
});
