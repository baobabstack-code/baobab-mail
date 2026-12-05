/** @jest-environment node */
import { checkRateLimit, getClientIp, resetRateLimitStore } from "../rate-limit";

describe("rate-limit utility", () => {
  beforeEach(() => {
    resetRateLimitStore();
  });

  it("allows requests within the limit and blocks once exceeded", () => {
    const cfg = { bucket: "test:login", limit: 3, windowMs: 60_000 };
    const t0 = 1_000_000;

    expect(checkRateLimit("1.2.3.4", cfg, t0)).toMatchObject({ allowed: true, remaining: 2 });
    expect(checkRateLimit("1.2.3.4", cfg, t0 + 10)).toMatchObject({ allowed: true, remaining: 1 });
    expect(checkRateLimit("1.2.3.4", cfg, t0 + 20)).toMatchObject({ allowed: true, remaining: 0 });

    const blocked = checkRateLimit("1.2.3.4", cfg, t0 + 30);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);

    // Separate IP is unaffected
    expect(checkRateLimit("5.6.7.8", cfg, t0 + 30).allowed).toBe(true);
  });

  it("resets the bucket after window expiration", () => {
    const cfg = { bucket: "test:reset", limit: 1, windowMs: 10_000 };
    const t0 = 2_000_000;

    expect(checkRateLimit("9.9.9.9", cfg, t0).allowed).toBe(true);
    expect(checkRateLimit("9.9.9.9", cfg, t0 + 5_000).allowed).toBe(false);
    expect(checkRateLimit("9.9.9.9", cfg, t0 + 10_001).allowed).toBe(true);
  });

  it("extracts client IP from x-forwarded-for and x-real-ip headers", () => {
    const req1 = new Request("https://mail.baobabstack.co.zw/api/auth/login", {
      headers: { "x-forwarded-for": "203.0.113.10, 10.0.0.1" },
    });
    expect(getClientIp(req1)).toBe("203.0.113.10");

    const req2 = new Request("https://mail.baobabstack.co.zw/api/auth/login", {
      headers: { "x-real-ip": "198.51.100.7" },
    });
    expect(getClientIp(req2)).toBe("198.51.100.7");
  });
});
