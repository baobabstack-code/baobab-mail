import crypto from "crypto";
import { query } from "./database";
import { dispatchOutboundWebhooks } from "./outbound-webhooks";
import { recordContactEngagement } from "./engagement";

function getTrackingSecret(): string {
  const secret = process.env.NEXTAUTH_SECRET || process.env.JWT_SECRET;
  if (secret) return secret;
  if (process.env.NODE_ENV === "production") {
    throw new Error("NEXTAUTH_SECRET or JWT_SECRET must be configured in production");
  }
  return "baobab-tracking-dev-secret";
}

export function signTrackingToken(kind: "open" | "click", emailLogId: string, url = ""): string {
  return crypto
    .createHmac("sha256", getTrackingSecret())
    .update(`${kind}:${emailLogId}:${url}`)
    .digest("hex")
    .slice(0, 32);
}

export function verifyTrackingToken(
  kind: "open" | "click",
  emailLogId: string,
  token: string,
  url = ""
): boolean {
  if (!token || !emailLogId) return false;
  const expected = signTrackingToken(kind, emailLogId, url);
  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * Injects a signed 1x1 open-tracking pixel and/or signed click-tracking redirects
 * into outbound HTML emails when enabled on the sending domain.
 */
export function injectEmailTracking(
  html: string,
  emailLogId: string,
  baseUrl: string,
  options: { openTracking?: boolean; clickTracking?: boolean }
): string {
  let out = html;
  const cleanBase = baseUrl.replace(/\/$/, "");

  if (options.clickTracking) {
    out = out.replace(
      /(<a\b[^>]*?\bhref=)(["'])(https?:\/\/[^"']+)\2/gi,
      (full, prefix: string, quote: string, href: string) => {
        // Never rewrite unsubscribe links or our own tracking endpoints
        if (href.includes("/unsubscribe/") || href.includes("/api/t/")) {
          return full;
        }
        const sig = signTrackingToken("click", emailLogId, href);
        const trackedUrl = `${cleanBase}/api/t/c/${encodeURIComponent(emailLogId)}?u=${encodeURIComponent(
          href
        )}&t=${sig}`;
        return `${prefix}${quote}${trackedUrl}${quote}`;
      }
    );
  }

  if (options.openTracking) {
    const sig = signTrackingToken("open", emailLogId);
    const pixel = `<img src="${cleanBase}/api/t/o/${encodeURIComponent(
      emailLogId
    )}?t=${sig}" width="1" height="1" alt="" style="display:none;width:1px;height:1px;border:0;" />`;
    if (/<\/body>/i.test(out)) {
      out = out.replace(/<\/body>/i, `${pixel}</body>`);
    } else {
      out = `${out}${pixel}`;
    }
  }

  return out;
}

/** 1x1 transparent GIF binary */
export const TRANSPARENT_GIF_BUFFER = Buffer.from(
  "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
  "base64"
);

export async function recordTrackedEvent(
  emailLogId: string,
  eventType: "opened" | "clicked",
  extra?: { url?: string; userAgent?: string }
): Promise<void> {
  try {
    const res = await query(
      `SELECT el.id, el.from_email, el.to_emails, el.subject, el.ses_message_id, d.user_id
         FROM email_logs el
         JOIN domains d ON el.domain_id = d.id
        WHERE el.id = $1
        LIMIT 1`,
      [emailLogId]
    );
    if (res.rows.length === 0) return;

    const row = res.rows[0] as {
      id: string;
      from_email: string;
      to_emails: string[];
      subject: string;
      ses_message_id?: string | null;
      user_id: string;
    };

    const newStatus = eventType === "clicked" ? "clicked" : "opened";
    await query(
      `UPDATE email_logs
          SET status = CASE
            WHEN status IN ('bounced', 'complained') THEN status
            WHEN status = 'clicked' AND $2 = 'opened' THEN status
            ELSE $2
          END
        WHERE id = $1`,
      [row.id, newStatus]
    ).catch(() => {});

    await query(
      `INSERT INTO webhook_events (email_log_id, event_type, ses_message_id, raw_payload)
       VALUES ($1, $2, $3, $4)`,
      [
        row.id,
        eventType,
        row.ses_message_id || null,
        JSON.stringify({
          source: "baobab-native-tracking",
          eventType,
          url: extra?.url || null,
          userAgent: extra?.userAgent || null,
          timestamp: new Date().toISOString(),
        }),
      ]
    ).catch(() => {});

    void recordContactEngagement(
      row.user_id,
      Array.isArray(row.to_emails) ? row.to_emails : [],
      eventType === "clicked" ? "click" : "open"
    ).catch(() => {});

    void dispatchOutboundWebhooks(row.user_id, `email.${eventType}`, {
      email_id: row.id,
      from: row.from_email,
      to: row.to_emails,
      subject: row.subject,
      ...(extra?.url ? { click: { link: extra.url } } : {}),
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.warn(`[Tracking] recordTrackedEvent(${eventType}) failed:`, err);
  }
}
