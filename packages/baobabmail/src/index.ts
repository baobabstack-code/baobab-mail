import crypto from "node:crypto";

export interface BaobabMailOptions {
  /** Base API URL. Defaults to "https://baobabmail.dev/api". */
  baseUrl?: string;
  /** Custom fetch implementation (defaults to global fetch). */
  fetch?: typeof fetch;
}

export interface SendEmailInput {
  from: string;
  to: string | string[];
  subject: string;
  html?: string;
  text?: string;
  cc?: string | string[];
  bcc?: string | string[];
  reply_to?: string;
  scheduled_at?: string;
  tags?: Array<{ name: string; value: string }>;
  headers?: Record<string, string>;
  attachments?: Array<{ filename: string; content: string; contentType?: string }>;
  idempotencyKey?: string;
}

export interface CreateTemplateInput {
  name: string;
  subject: string;
  html: string;
  text?: string;
}

export interface TrackEventInput {
  email: string;
  event_name: string;
  properties?: Record<string, unknown>;
  attributes?: Record<string, unknown>;
  audience_id?: string | null;
}

export interface SegmentRuleInput {
  field: string;
  operator:
    | "equals"
    | "not_equals"
    | "contains"
    | "not_contains"
    | "gt"
    | "gte"
    | "lt"
    | "lte"
    | "exists"
    | "not_exists"
    | "in";
  value?: string | number | boolean | string[];
}

export interface CreateSegmentInput {
  audience_id: string;
  name: string;
  description?: string;
  match_type?: "all" | "any";
  rules: SegmentRuleInput[];
}

export interface ApiResponse<T = unknown> {
  success?: boolean;
  data?: T;
  error?: string;
  [key: string]: unknown;
}

export class BaobabMailError extends Error {
  readonly status: number;
  readonly body: unknown;

  constructor(message: string, status: number, body?: unknown) {
    super(message);
    this.name = "BaobabMailError";
    this.status = status;
    this.body = body;
  }
}

export class BaobabMail {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;

  readonly emails: {
    send: (input: SendEmailInput) => Promise<ApiResponse>;
    batch: (emails: SendEmailInput[]) => Promise<ApiResponse>;
    list: (params?: { limit?: number; offset?: number }) => Promise<ApiResponse>;
    get: (id: string) => Promise<ApiResponse>;
    cancel: (id: string) => Promise<ApiResponse>;
  };

  readonly domains: {
    list: () => Promise<ApiResponse>;
    create: (domain: string) => Promise<ApiResponse>;
    verify: (id: string) => Promise<ApiResponse>;
  };

  readonly templates: {
    list: () => Promise<ApiResponse>;
    create: (input: CreateTemplateInput) => Promise<ApiResponse>;
  };

  readonly inboxes: {
    list: () => Promise<ApiResponse>;
    messages: (params?: { inbox_id?: string; folder?: string; limit?: number }) => Promise<ApiResponse>;
  };

  readonly events: {
    track: (input: TrackEventInput) => Promise<ApiResponse>;
    list: (params?: { event_name?: string; email?: string }) => Promise<ApiResponse>;
  };

  readonly automations: {
    list: () => Promise<ApiResponse>;
    get: (id: string) => Promise<ApiResponse>;
    create: (input: Record<string, unknown>) => Promise<ApiResponse>;
    trigger: (id: string, input: { email: string; properties?: Record<string, unknown> }) => Promise<ApiResponse>;
  };

  readonly segments: {
    list: (audienceId?: string) => Promise<ApiResponse>;
    get: (id: string) => Promise<ApiResponse>;
    create: (input: CreateSegmentInput) => Promise<ApiResponse>;
  };

  readonly broadcasts: {
    list: () => Promise<ApiResponse>;
    create: (input: Record<string, unknown>) => Promise<ApiResponse>;
    send: (id: string) => Promise<ApiResponse>;
    selectAbWinner: (id: string, winner?: "A" | "B") => Promise<ApiResponse>;
  };

  readonly analytics: {
    lifecycle: () => Promise<ApiResponse>;
  };

  readonly metrics: {
    get: () => Promise<ApiResponse>;
  };

  readonly webhooks: {
    verifySignature: (payload: string, signatureHeader: string, secret: string) => boolean;
  };

  constructor(apiKey: string, options: BaobabMailOptions = {}) {
    if (!apiKey || !apiKey.trim()) {
      throw new Error("BaobabMail requires an API key (bm_...).");
    }
    this.apiKey = apiKey.trim();
    this.baseUrl = (options.baseUrl || "https://baobabmail.dev/api").replace(/\/$/, "");
    this.fetchImpl = options.fetch || globalThis.fetch;

    this.emails = {
      send: (input) => {
        const { idempotencyKey, ...payload } = input;
        const headers: Record<string, string> = {};
        if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;
        return this.request("/emails", { method: "POST", body: JSON.stringify(payload), headers });
      },
      batch: (emails) =>
        this.request("/emails/batch", { method: "POST", body: JSON.stringify({ emails }) }),
      list: (params) => {
        const qs = new URLSearchParams();
        if (params?.limit) qs.set("limit", String(params.limit));
        if (params?.offset) qs.set("offset", String(params.offset));
        const suffix = qs.toString() ? `?${qs.toString()}` : "";
        return this.request(`/emails${suffix}`);
      },
      get: (id) => this.request(`/emails/${encodeURIComponent(id)}`),
      cancel: (id) => this.request(`/emails/${encodeURIComponent(id)}/cancel`, { method: "POST" }),
    };

    this.domains = {
      list: () => this.request("/domains"),
      create: (domain) => this.request("/domains", { method: "POST", body: JSON.stringify({ domain }) }),
      verify: (id) => this.request(`/domains/${encodeURIComponent(id)}/verify`, { method: "POST" }),
    };

    this.templates = {
      list: () => this.request("/templates"),
      create: (input) => this.request("/templates", { method: "POST", body: JSON.stringify(input) }),
    };

    this.inboxes = {
      list: () => this.request("/inboxes"),
      messages: (params) => {
        const qs = new URLSearchParams();
        if (params?.inbox_id) qs.set("inbox_id", params.inbox_id);
        if (params?.folder) qs.set("folder", params.folder);
        if (params?.limit) qs.set("limit", String(params.limit));
        const suffix = qs.toString() ? `?${qs.toString()}` : "";
        return this.request(`/inboxes/messages${suffix}`);
      },
    };

    this.events = {
      track: (input) => this.request("/events", { method: "POST", body: JSON.stringify(input) }),
      list: (params) => {
        const qs = new URLSearchParams();
        if (params?.event_name) qs.set("event_name", params.event_name);
        if (params?.email) qs.set("email", params.email);
        const suffix = qs.toString() ? `?${qs.toString()}` : "";
        return this.request(`/events${suffix}`);
      },
    };

    this.automations = {
      list: () => this.request("/automations"),
      get: (id) => this.request(`/automations/${encodeURIComponent(id)}`),
      create: (input) => this.request("/automations", { method: "POST", body: JSON.stringify(input) }),
      trigger: (id, input) =>
        this.request(`/automations/${encodeURIComponent(id)}/trigger`, {
          method: "POST",
          body: JSON.stringify(input),
        }),
    };

    this.segments = {
      list: (audienceId) => {
        const suffix = audienceId ? `?audience_id=${encodeURIComponent(audienceId)}` : "";
        return this.request(`/segments${suffix}`);
      },
      get: (id) => this.request(`/segments/${encodeURIComponent(id)}`),
      create: (input) => this.request("/segments", { method: "POST", body: JSON.stringify(input) }),
    };

    this.broadcasts = {
      list: () => this.request("/broadcasts"),
      create: (input) => this.request("/broadcasts", { method: "POST", body: JSON.stringify(input) }),
      send: (id) => this.request(`/broadcasts/${encodeURIComponent(id)}/send`, { method: "POST" }),
      selectAbWinner: (id, winner) =>
        this.request(`/broadcasts/${encodeURIComponent(id)}/ab-winner`, {
          method: "POST",
          body: JSON.stringify(winner ? { winner } : {}),
        }),
    };

    this.analytics = {
      lifecycle: () => this.request("/analytics/lifecycle"),
    };

    this.metrics = {
      get: () => this.request("/metrics"),
    };

    this.webhooks = {
      verifySignature: verifyWebhookSignature,
    };
  }

  private async request(path: string, init: RequestInit = {}): Promise<ApiResponse> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.apiKey}`,
      "Content-Type": "application/json",
      "User-Agent": "baobabmail-js/1.1.0",
      ...((init.headers as Record<string, string>) || {}),
    };

    const res = await this.fetchImpl(`${this.baseUrl}${path}`, {
      ...init,
      headers,
    });

    const text = await res.text();
    let parsed: ApiResponse;
    try {
      parsed = text ? (JSON.parse(text) as ApiResponse) : {};
    } catch {
      parsed = { error: text || `HTTP ${res.status}` };
    }

    if (!res.ok) {
      throw new BaobabMailError(
        String(parsed.error || `Baobab Mail API request failed (${res.status})`),
        res.status,
        parsed
      );
    }

    return parsed;
  }
}

/**
 * Verifies an HMAC-SHA256 webhook signature from Baobab Mail (`x-baobab-signature` or `v1,<base64>`).
 */
export function verifyWebhookSignature(
  payload: string,
  signatureHeader: string,
  secret: string
): boolean {
  if (!signatureHeader || !secret) return false;
  const cleanSecret = secret.startsWith("whsec_") ? secret.slice(6) : secret;
  const expectedHex = crypto.createHmac("sha256", cleanSecret).update(payload, "utf8").digest("hex");
  const expectedB64 = crypto.createHmac("sha256", cleanSecret).update(payload, "utf8").digest("base64");

  const candidates = signatureHeader
    .split(/\s+/)
    .map((part) => part.replace(/^(sha256=|v1,)/i, "").trim())
    .filter(Boolean);

  for (const candidate of candidates) {
    for (const expected of [expectedHex, expectedB64]) {
      const a = Buffer.from(candidate);
      const b = Buffer.from(expected);
      if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
        return true;
      }
    }
  }
  return false;
}

export default BaobabMail;
