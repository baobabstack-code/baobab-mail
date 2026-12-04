import { NextRequest } from "next/server";
import { query } from "./database";

const SENSITIVE_KEYS = new Set([
  "password",
  "password_hash",
  "secret",
  "signing_secret",
  "key",
  "api_key",
  "token",
]);

function sanitizePayload(value: unknown, depth = 0): unknown {
  if (depth > 4 || value === null || value === undefined) return value;
  if (typeof value === "string") {
    return value.length > 4000 ? `${value.slice(0, 4000)}… [truncated]` : value;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 50).map((item) => sanitizePayload(item, depth + 1));
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = SENSITIVE_KEYS.has(k.toLowerCase()) ? "[redacted]" : sanitizePayload(v, depth + 1);
    }
    return out;
  }
  return value;
}

export interface LogApiRequestInput {
  req: NextRequest;
  userId?: string | null;
  apiKeyId?: string | null;
  endpoint: string;
  statusCode: number;
  requestBody?: unknown;
  responseBody?: unknown;
  startedAt: number;
}

/** Persist an API request/response record for the dashboard Logs inspector. Never throws. */
export async function logApiRequest(input: LogApiRequestInput): Promise<void> {
  try {
    const ip =
      input.req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      input.req.headers.get("x-real-ip") ||
      null;
    const ua = input.req.headers.get("user-agent") || null;
    const durationMs = Math.max(0, Date.now() - input.startedAt);

    await query(
      `INSERT INTO api_request_logs (
        user_id, api_key_id, method, endpoint, status_code,
        request_body, response_body, user_agent, ip_address, duration_ms
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        input.userId ?? null,
        input.apiKeyId ?? null,
        input.req.method,
        input.endpoint,
        input.statusCode,
        input.requestBody !== undefined ? JSON.stringify(sanitizePayload(input.requestBody)) : null,
        input.responseBody !== undefined ? JSON.stringify(sanitizePayload(input.responseBody)) : null,
        ua,
        ip,
        durationMs,
      ]
    );
  } catch (err) {
    // Logging should never fail an API request (e.g., before migration is applied)
    console.warn("Skipped api_request_logs insert:", err instanceof Error ? err.message : err);
  }
}
