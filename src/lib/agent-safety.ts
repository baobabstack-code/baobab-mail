/**
 * Agent safety guardrails for MCP tools and the Vercel AI SDK wrapper.
 * Protects against oversized inbound payloads (prompt context overflow),
 * cross-inbox ID injection, sender spoofing, and silent BCC exfiltration.
 */

export const DEFAULT_MAX_BODY_LENGTH = 20_000;
export const MAX_ALLOWED_BODY_LENGTH = 50_000;
export const DEFAULT_MAX_THREAD_LENGTH = 40_000;
export const MAX_ALLOWED_THREAD_LENGTH = 100_000;

const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

export function isSafeResourceId(value: unknown): value is string {
  return typeof value === "string" && SAFE_ID_RE.test(value.trim());
}

export function clampPositiveInt(value: unknown, fallback: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.max(100, Math.min(max, Math.floor(value)));
}

export function truncateTextField(value: unknown, maxLength: number): string | null | undefined {
  if (value === null || value === undefined) return value;
  if (typeof value !== "string") return String(value);
  if (value.length <= maxLength) return value;
  return `${value.slice(0, maxLength)}\n\n[truncated: original length ${value.length} chars]`;
}

export interface AgentInboundMessage {
  id?: string;
  inbox_id?: string;
  text_content?: string | null;
  html_content?: string | null;
  [key: string]: unknown;
}

/**
 * Truncates message body fields (`text_content`, `html_content`) to keep
 * untrusted external email payloads bounded in AI agent contexts.
 */
export function sanitizeInboundMessageForAgent<T extends AgentInboundMessage>(
  msg: T,
  maxBodyLength = DEFAULT_MAX_BODY_LENGTH
): T {
  const limit = clampPositiveInt(maxBodyLength, DEFAULT_MAX_BODY_LENGTH, MAX_ALLOWED_BODY_LENGTH);
  return {
    ...msg,
    ...(msg.text_content !== undefined
      ? { text_content: truncateTextField(msg.text_content, limit) }
      : {}),
    ...(msg.html_content !== undefined
      ? { html_content: truncateTextField(msg.html_content, limit) }
      : {}),
  };
}

/**
 * Applies a total character budget across a thread, filling the newest messages
 * first so the most recent context is always preserved and older messages lose
 * body content once the budget is exhausted.
 */
export function sanitizeThreadForAgent<T extends AgentInboundMessage>(
  thread: T[],
  maxThreadLength = DEFAULT_MAX_THREAD_LENGTH,
  maxBodyLength = DEFAULT_MAX_BODY_LENGTH
): Array<T & { truncated_by_thread_budget?: boolean }> {
  const totalBudget = clampPositiveInt(
    maxThreadLength,
    DEFAULT_MAX_THREAD_LENGTH,
    MAX_ALLOWED_THREAD_LENGTH
  );
  const perMsgLimit = clampPositiveInt(
    maxBodyLength,
    DEFAULT_MAX_BODY_LENGTH,
    MAX_ALLOWED_BODY_LENGTH
  );

  let remaining = totalBudget;
  const out: Array<T & { truncated_by_thread_budget?: boolean }> = new Array(thread.length);

  for (let i = thread.length - 1; i >= 0; i--) {
    const msg = thread[i];
    if (remaining <= 0) {
      out[i] = {
        ...msg,
        text_content: null,
        html_content: null,
        truncated_by_thread_budget: true,
      };
      continue;
    }

    const allowance = Math.min(perMsgLimit, remaining);
    const cleaned = sanitizeInboundMessageForAgent(msg, allowance);
    const used =
      (typeof cleaned.text_content === "string" ? cleaned.text_content.length : 0) +
      (typeof cleaned.html_content === "string" ? cleaned.html_content.length : 0);
    remaining = Math.max(0, remaining - used);
    out[i] = cleaned;
  }

  return out;
}

/**
 * Strips any BCC field from agent-initiated replies to prevent silent data
 * exfiltration via prompt injection.
 */
export function stripDisallowedReplyFields<T extends Record<string, unknown>>(args: T): {
  sanitized: Omit<T, "bcc">;
  strippedBcc: boolean;
} {
  const hasBcc =
    Object.prototype.hasOwnProperty.call(args, "bcc") &&
    args.bcc !== undefined &&
    args.bcc !== null &&
    (!Array.isArray(args.bcc) || args.bcc.length > 0);
  const copy = { ...args };
  delete copy.bcc;
  return {
    sanitized: copy,
    strippedBcc: hasBcc,
  };
}
