import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/database";
import { getEmailProvider } from "@/lib/email-provider";
import { dispatchOutboundWebhooks } from "@/lib/outbound-webhooks";
import { findSuppressedRecipients } from "@/lib/suppressions";
import { resolveRequestAuth } from "@/lib/middleware";
import { timingSafeSecretMatch } from "@/lib/ses-events";
import { dispatchCampaign, processDueAbTests } from "@/lib/campaigns";
import { processDueAutomationEnrollments } from "@/lib/automations";
import { applyAudienceSunsetPolicies } from "@/lib/engagement";
import { injectEmailTracking } from "@/lib/email-tracking";
import { site } from "@/config/site";

export const dynamic = "force-dynamic";

function parseJsonArray<T = string>(val: unknown): T[] {
  if (!val) return [];
  if (Array.isArray(val)) return val as T[];
  if (typeof val === "string") {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? (parsed as T[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

function parseJsonObj(val: unknown): Record<string, string> | undefined {
  if (!val) return undefined;
  if (typeof val === "object" && !Array.isArray(val)) return val as Record<string, string>;
  if (typeof val === "string") {
    try {
      const parsed = JSON.parse(val);
      return typeof parsed === "object" && parsed ? parsed : undefined;
    } catch {
      return undefined;
    }
  }
  return undefined;
}

async function processDueScheduledEmails(scopeUserId?: string) {
  const params: unknown[] = [];
  let userClause = "";
  if (scopeUserId) {
    params.push(scopeUserId);
    userClause = `AND d2.user_id = $${params.length}`;
  }

  // Atomically claim due scheduled emails so overlapping cron runs cannot double-send
  const dueRes = await query(
    `UPDATE email_logs el
        SET status = 'sending'
       FROM domains d
      WHERE el.domain_id = d.id
        AND el.id IN (
          SELECT el2.id
            FROM email_logs el2
            JOIN domains d2 ON el2.domain_id = d2.id
           WHERE el2.status = 'scheduled'
             AND el2.scheduled_at <= NOW()
             ${userClause}
           ORDER BY el2.scheduled_at ASC
           LIMIT 50
           FOR UPDATE OF el2 SKIP LOCKED
        )
     RETURNING el.*, d.user_id AS domain_user_id, d.ses_configuration_set, d.open_tracking, d.click_tracking`,
    params
  );

  const provider = getEmailProvider();
  const trackingBase = (process.env.NEXTAUTH_URL || site.url).replace(/\/$/, "");
  let sent = 0;
  let failed = 0;

  for (const row of dueRes.rows) {
    const to = parseJsonArray<string>(row.to_emails);
    const cc = parseJsonArray<string>(row.cc_emails);
    const bcc = parseJsonArray<string>(row.bcc_emails);
    const replyTo = parseJsonArray<string>(row.reply_to);
    const headers = parseJsonObj(row.headers);
    const attachments = parseJsonArray<{ filename: string; content: string; contentType?: string; content_type?: string }>(
      row.attachments
    ).map((a) => ({
      filename: a.filename,
      content: a.content,
      contentType: a.contentType || a.content_type || "application/octet-stream",
    }));

    try {
      const suppressed = await findSuppressedRecipients(row.domain_user_id, [...to, ...cc, ...bcc]);
      if (suppressed.length > 0) {
        throw new Error(`Suppressed recipient(s): ${suppressed.join(", ")}`);
      }

      const rawHtml = row.html_content ?? undefined;
      const outboundHtml =
        rawHtml && (row.open_tracking || row.click_tracking)
          ? injectEmailTracking(rawHtml, row.id, trackingBase, {
              openTracking: Boolean(row.open_tracking),
              clickTracking: Boolean(row.click_tracking),
            })
          : rawHtml;

      const messageId = await provider.sendEmail({
        from: row.from_email,
        to,
        cc: cc.length ? cc : undefined,
        bcc: bcc.length ? bcc : undefined,
        replyTo: replyTo.length ? replyTo : undefined,
        subject: row.subject || "(no subject)",
        html: outboundHtml,
        text: row.text_content ?? undefined,
        attachments: attachments.length ? attachments : undefined,
        headers,
        configurationSet: row.ses_configuration_set || undefined,
      });

      await query(
        `UPDATE email_logs
            SET status = 'sent', last_event = 'sent', message_id = $1,
                ses_message_id = $2, error_message = NULL
          WHERE id = $3`,
        [messageId, provider.name === "ses" ? messageId : null, row.id]
      );

      dispatchOutboundWebhooks(row.domain_user_id, "email.sent", {
        email_id: row.id,
        from: row.from_email,
        to,
        subject: row.subject,
        scheduled: true,
      }).catch(() => {});

      sent++;
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      await query(
        `UPDATE email_logs SET status = 'failed', last_event = 'failed', error_message = $1 WHERE id = $2`,
        [reason, row.id]
      );
      failed++;
    }
  }

  const campaignsRes = await query(
    `SELECT id, user_id
       FROM broadcasts
      WHERE status = 'scheduled'
        AND scheduled_at IS NOT NULL
        AND scheduled_at <= NOW()
        ${scopeUserId ? "AND user_id = $1" : ""}
      ORDER BY scheduled_at ASC
      LIMIT 20`,
    scopeUserId ? [scopeUserId] : []
  );

  let campaignsSent = 0;
  let campaignsFailed = 0;
  for (const camp of campaignsRes.rows as Array<{ id: string; user_id: string }>) {
    try {
      await dispatchCampaign(camp.id, camp.user_id);
      campaignsSent++;
    } catch (err) {
      console.error(`Scheduled campaign ${camp.id} failed:`, err);
      campaignsFailed++;
    }
  }

  const abTests = await processDueAbTests(scopeUserId).catch((err) => {
    console.error("processDueAbTests error:", err);
    return { evaluated: 0, completed: 0, failed: 0 };
  });

  const automations = await processDueAutomationEnrollments(scopeUserId).catch((err) => {
    console.error("processDueAutomationEnrollments error:", err);
    return { processed: 0, emails_sent: 0, delayed: 0, completed: 0, exited: 0, failed: 0 };
  });

  const sunset = await applyAudienceSunsetPolicies(scopeUserId).catch((err) => {
    console.error("applyAudienceSunsetPolicies error:", err);
    return { audiences_checked: 0, contacts_sunset: 0, unsubscribed: 0 };
  });

  return {
    processed: dueRes.rows.length,
    sent,
    failed,
    campaigns_processed: campaignsRes.rows.length,
    campaigns_sent: campaignsSent,
    campaigns_failed: campaignsFailed,
    ab_tests: abTests,
    automations,
    sunset,
  };
}

/** GET /api/cron/process-scheduled — Cron worker dispatching due scheduled emails & campaigns. */
export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET || "";
  if (!cronSecret && process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "Cron secret not configured" }, { status: 503 });
  }
  if (cronSecret) {
    const authHeader = request.headers.get("authorization") || "";
    if (!timingSafeSecretMatch(authHeader, `Bearer ${cronSecret}`)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  try {
    const result = await processDueScheduledEmails();
    return NextResponse.json({ success: true, ...result, ran_at: new Date().toISOString() });
  } catch (error) {
    console.error("GET /api/cron/process-scheduled error:", error);
    return NextResponse.json({ error: "Failed to process scheduled emails" }, { status: 500 });
  }
}

/** POST /api/cron/process-scheduled — Authenticated workspace user can flush their own due scheduled emails. */
export async function POST(request: NextRequest) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 });
  }

  try {
    const result = await processDueScheduledEmails(auth.userId);
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    console.error("POST /api/cron/process-scheduled error:", error);
    return NextResponse.json({ error: "Failed to process scheduled emails" }, { status: 500 });
  }
}
