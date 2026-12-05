import { NextRequest, NextResponse } from "next/server";

export interface RateLimitConfig {
  /** Logical bucket namespace, e.g. "auth:login" or "public:domain-search" */
  bucket: string;
  /** Maximum requests allowed within the window */
  limit: number;
  /** Window duration in milliseconds */
  windowMs: number;
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAt: number;
  retryAfterSeconds: number;
}

interface CounterEntry {
  count: number;
  resetAt: number;
}

const MAX_ENTRIES = 10_000;
const store = new Map<string, CounterEntry>();
let lastPruneAt = 0;

function pruneExpired(now: number) {
  if (now - lastPruneAt < 60_000 && store.size < MAX_ENTRIES) return;
  lastPruneAt = now;
  for (const [k, entry] of store.entries()) {
    if (entry.resetAt <= now) {
      store.delete(k);
    }
  }
  // Safety cap against unbounded memory growth under DDoS with spoofed IPs
  if (store.size > MAX_ENTRIES) {
    const excess = store.size - MAX_ENTRIES;
    let deleted = 0;
    for (const k of store.keys()) {
      store.delete(k);
      if (++deleted >= excess) break;
    }
  }
}

/** Extract best-effort client IP from Vercel / reverse-proxy headers. */
export function getClientIp(request: NextRequest | Request): string {
  const headers = request.headers;
  const xff = headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  const cfIp = headers.get("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp;
  return "unknown";
}

/** Check and increment a rate-limit bucket for a client key. */
export function checkRateLimit(key: string, config: RateLimitConfig, now = Date.now()): RateLimitResult {
  pruneExpired(now);
  const fullKey = `${config.bucket}:${key}`;
  const existing = store.get(fullKey);

  if (!existing || existing.resetAt <= now) {
    const resetAt = now + config.windowMs;
    store.set(fullKey, { count: 1, resetAt });
    return {
      allowed: true,
      limit: config.limit,
      remaining: Math.max(0, config.limit - 1),
      resetAt,
      retryAfterSeconds: Math.ceil(config.windowMs / 1000),
    };
  }

  existing.count += 1;
  const remaining = Math.max(0, config.limit - existing.count);
  const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));

  return {
    allowed: existing.count <= config.limit,
    limit: config.limit,
    remaining,
    resetAt: existing.resetAt,
    retryAfterSeconds,
  };
}

/** Convenience helper for Next.js Route Handlers: returns a 429 NextResponse if limit exceeded, else null. */
export function enforceRateLimit(
  request: NextRequest,
  config: RateLimitConfig,
  customKey?: string
): NextResponse | null {
  if (process.env.DISABLE_RATE_LIMIT === "true") return null;
  const key = customKey || getClientIp(request);
  const result = checkRateLimit(key, config);
  if (result.allowed) return null;

  return NextResponse.json(
    {
      error: `Too many requests. Please wait ${result.retryAfterSeconds} second${result.retryAfterSeconds === 1 ? "" : "s"} and try again.`,
    },
    {
      status: 429,
      headers: {
        "Retry-After": String(result.retryAfterSeconds),
        "X-RateLimit-Limit": String(result.limit),
        "X-RateLimit-Remaining": "0",
        "X-RateLimit-Reset": String(Math.ceil(result.resetAt / 1000)),
      },
    }
  );
}

/** Reset in-memory rate-limit counters (intended for unit tests). */
export function resetRateLimitStore() {
  store.clear();
  lastPruneAt = 0;
}
