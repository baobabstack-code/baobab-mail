import crypto from "crypto";
import { query } from "./database";
import { assertSafePublicUrl } from "./ssrf";

export const WEBHOOK_EVENTS = [
  "email.sent",
  "email.delivered",
  "email.delivery_delayed",
  "email.complained",
  "email.bounced",
  "email.opened",
  "email.clicked",
  "contact.created",
  "contact.updated",
  "contact.deleted",
  "domain.created",
  "domain.updated",
  "domain.deleted",
] as const;

export type OutboundWebhookEvent = (typeof WEBHOOK_EVENTS)[number];

/** Generate a Svix-style webhook signing secret: whsec_<random>. */
export function generateWebhookSecret(): string {
  return `whsec_${crypto.randomBytes(24).toString("base64url")}`;
}

/** Sign a webhook payload using HMAC-SHA256 in Svix standard format. */
export function signWebhookPayload(
  secret: string,
  msgId: string,
  timestampSeconds: number,
  body: string
): string {
  const rawSecret = secret.startsWith("whsec_") ? secret.slice(6) : secret;
  const toSign = `${msgId}.${timestampSeconds}.${body}`;
  const signature = crypto
    .createHmac("sha256", rawSecret)
    .update(toSign)
    .digest("base64");
  return `v1,${signature}`;
}

export interface DeliveryResult {
  webhookId: string;
  success: boolean;
  responseStatus: number | null;
  responseBody: string;
  durationMs: number;
}

/** Send a single signed webhook payload and record the delivery attempt. */
export async function deliverWebhook(
  webhook: { id: string; endpoint_url: string; signing_secret: string },
  eventType: string,
  data: Record<string, unknown>
): Promise<DeliveryResult> {
  const msgId = `msg_${crypto.randomBytes(12).toString("hex")}`;
  const timestamp = Math.floor(Date.now() / 1000);
  const payload = {
    type: eventType,
    created_at: new Date().toISOString(),
    data,
  };
  const body = JSON.stringify(payload);
  const signature = signWebhookPayload(webhook.signing_secret, msgId, timestamp, body);

  const startedAt = Date.now();
  let responseStatus: number | null = null;
  let responseBody = "";
  let success = false;

  try {
    const safeUrl = await assertSafePublicUrl(webhook.endpoint_url, {
      allowHttp: process.env.NODE_ENV !== "production",
    });

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(safeUrl.toString(), {
      method: "POST",
      redirect: "manual",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "BaobabMail-Webhooks/1.0",
        "svix-id": msgId,
        "svix-timestamp": String(timestamp),
        "svix-signature": signature,
        "x-baobab-signature": signature,
      },
      body,
      signal: controller.signal,
    });
    clearTimeout(timeout);
    responseStatus = res.status;
    if (res.status >= 300 && res.status < 400) {
      responseBody = "Webhook redirects are not followed for security reasons.";
      success = false;
    } else {
      responseBody = (await res.text()).slice(0, 2000);
      success = res.ok;
    }
  } catch (err) {
    responseBody = err instanceof Error ? err.message : String(err);
    success = false;
  }

  const durationMs = Date.now() - startedAt;

  try {
    await query(
      `INSERT INTO webhook_deliveries (
        webhook_id, event_type, payload, response_status, response_body, duration_ms, success
      ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        webhook.id,
        eventType,
        JSON.stringify(payload),
        responseStatus,
        responseBody,
        durationMs,
        success,
      ]
    );
  } catch (dbErr) {
    console.error("Failed to record webhook delivery:", dbErr);
  }

  return {
    webhookId: webhook.id,
    success,
    responseStatus,
    responseBody,
    durationMs,
  };
}

/** Fan out an event to all enabled user webhooks subscribed to this event type. */
export async function dispatchOutboundWebhooks(
  userId: string,
  eventType: string,
  data: Record<string, unknown>
): Promise<void> {
  try {
    const result = await query(
      `SELECT id, endpoint_url, signing_secret, events
         FROM webhooks
        WHERE user_id = $1 AND enabled = TRUE`,
      [userId]
    );

    const matching = result.rows.filter((row) => {
      const events: string[] = Array.isArray(row.events)
        ? row.events
        : typeof row.events === "string"
        ? JSON.parse(row.events)
        : [];
      return events.includes(eventType) || events.includes("*");
    });

    await Promise.allSettled(
      matching.map((wh) => deliverWebhook(wh, eventType, data))
    );
  } catch (err) {
    console.error("Outbound webhook fan-out failed:", err);
  }
}
