import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { resolveRequestAuth, cors } from "@/lib/middleware";
import { query } from "@/lib/database";
import { getEmailProvider } from "@/lib/email-provider";
import { parseAddress } from "@/lib/email-provider/brevo";
import { renderTemplateString } from "@/lib/template-engine";
import { dispatchOutboundWebhooks } from "@/lib/outbound-webhooks";
import { findSuppressedRecipients } from "@/lib/suppressions";
import { assertCanSendEmails, QuotaExceededError } from "@/lib/plans";
import { buildListUnsubscribeHeaders, buildUnsubscribeUrl } from "@/lib/unsubscribe";
import { injectEmailTracking } from "@/lib/email-tracking";
import { site } from "@/config/site";

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

/** POST /api/broadcasts/:id/send — Dispatch a broadcast to all subscribed contacts in its audience */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 }));
  }
  const { id } = await params;

  try {
    const bRes = await query("SELECT * FROM broadcasts WHERE id = $1 AND user_id = $2", [id, auth.userId]);
    if (bRes.rows.length === 0) {
      return cors(NextResponse.json({ error: "Broadcast not found" }, { status: 404 }));
    }
    const broadcast = bRes.rows[0];
    if (broadcast.status === "sent" || broadcast.status === "sending") {
      return cors(NextResponse.json({ error: "Broadcast has already been sent" }, { status: 400 }));
    }
    if (!broadcast.audience_id) {
      return cors(NextResponse.json({ error: "Please select an audience before sending" }, { status: 400 }));
    }
    if (!broadcast.from_email || !broadcast.subject || (!broadcast.html_content && !broadcast.text_content)) {
      return cors(
        NextResponse.json({ error: "From address, subject, and content are required to send" }, { status: 400 })
      );
    }

    const fromDomain = parseAddress(broadcast.from_email).email.split("@")[1]?.toLowerCase();
    const domRes = await query(
      "SELECT * FROM domains WHERE user_id = $1 AND LOWER(domain) = $2 AND status = 'verified' LIMIT 1",
      [auth.userId, fromDomain]
    );
    if (domRes.rows.length === 0) {
      return cors(
        NextResponse.json(
          { error: `Sending domain "${fromDomain}" must be added and verified before sending a broadcast.` },
          { status: 400 }
        )
      );
    }
    const domain = domRes.rows[0];

    const contactsRes = await query(
      "SELECT * FROM contacts WHERE audience_id = $1 AND unsubscribed = FALSE",
      [broadcast.audience_id]
    );
    const suppressed = new Set(
      await findSuppressedRecipients(
        auth.userId,
        contactsRes.rows.map((c) => c.email)
      )
    );
    const recipients = contactsRes.rows.filter((c) => !suppressed.has(String(c.email).toLowerCase()));
    if (recipients.length === 0) {
      return cors(
        NextResponse.json(
          { error: "This audience has no active unsuppressed contacts to send to." },
          { status: 400 }
        )
      );
    }

    try {
      await assertCanSendEmails(auth.userId, recipients.length);
    } catch (qErr) {
      if (qErr instanceof QuotaExceededError) {
        return cors(NextResponse.json({ error: qErr.message }, { status: 429 }));
      }
      throw qErr;
    }

    await query(
      "UPDATE broadcasts SET status = 'sending', domain_id = $1, total_recipients = $2 WHERE id = $3",
      [domain.id, recipients.length, id]
    );

    const provider = getEmailProvider();
    let sentCount = 0;
    let failedCount = 0;

    for (const contact of recipients) {
      const unsubPayload = {
        u: auth.userId,
        e: contact.email,
        a: broadcast.audience_id,
        c: contact.id,
      };
      const unsubscribeUrl = buildUnsubscribeUrl(unsubPayload);
      const unsubHeaders = buildListUnsubscribeHeaders(unsubPayload);

      const vars = {
        email: contact.email,
        first_name: contact.first_name || "",
        last_name: contact.last_name || "",
        FIRST_NAME: contact.first_name || "",
        LAST_NAME: contact.last_name || "",
        unsubscribe_url: unsubscribeUrl,
      };

      const renderedSubject = renderTemplateString(broadcast.subject, vars);
      const renderedHtml = broadcast.html_content
        ? renderTemplateString(broadcast.html_content, vars, { escape: true })
        : undefined;
      const renderedText = broadcast.text_content
        ? renderTemplateString(broadcast.text_content, vars)
        : undefined;

      const emailLogId = crypto.randomUUID();
      const trackingBase = (process.env.NEXTAUTH_URL || site.url).replace(/\/$/, "");
      const trackedHtml =
        renderedHtml && (domain.open_tracking || domain.click_tracking)
          ? injectEmailTracking(renderedHtml, emailLogId, trackingBase, {
              openTracking: Boolean(domain.open_tracking),
              clickTracking: Boolean(domain.click_tracking),
            })
          : renderedHtml;

      try {
        const messageId = await provider.sendEmail({
          from: broadcast.from_email,
          to: [contact.email],
          replyTo: broadcast.reply_to ? [broadcast.reply_to] : undefined,
          subject: renderedSubject,
          html: trackedHtml,
          text: renderedText,
          headers: unsubHeaders,
          configurationSet: domain.ses_configuration_set || undefined,
        });

        await query(
          `INSERT INTO email_logs (
            id, domain_id, from_email, to_emails, subject, html_content, text_content,
            status, last_event, message_id, ses_message_id, provider, broadcast_id
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,'sent','sent',$8,$9,$10,$11)`,
          [
            emailLogId,
            domain.id,
            broadcast.from_email,
            JSON.stringify([contact.email]),
            renderedSubject,
            renderedHtml ?? null,
            renderedText ?? null,
            messageId,
            provider.name === "ses" ? messageId : null,
            provider.name,
            id,
          ]
        );
        sentCount++;
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        await query(
          `INSERT INTO email_logs (
            domain_id, from_email, to_emails, subject, html_content, text_content,
            status, last_event, provider, error_message, broadcast_id
          ) VALUES ($1,$2,$3,$4,$5,$6,'failed','failed',$7,$8,$9)`,
          [
            domain.id,
            broadcast.from_email,
            JSON.stringify([contact.email]),
            renderedSubject,
            renderedHtml ?? null,
            renderedText ?? null,
            provider.name,
            reason,
            id,
          ]
        );
        failedCount++;
      }
    }

    const finalStatus = sentCount > 0 ? "sent" : "failed";
    const updatedRes = await query(
      `UPDATE broadcasts
          SET status = $1, sent_at = NOW(), sent_count = $2, failed_count = $3
        WHERE id = $4
        RETURNING *`,
      [finalStatus, sentCount, failedCount, id]
    );

    dispatchOutboundWebhooks(auth.userId, "email.sent", {
      broadcast_id: id,
      sent_count: sentCount,
      failed_count: failedCount,
      total_recipients: recipients.length,
    }).catch(() => {});

    return cors(
      NextResponse.json({
        object: "broadcast",
        id,
        data: updatedRes.rows[0],
        sent_count: sentCount,
        failed_count: failedCount,
      })
    );
  } catch (error) {
    console.error("POST /api/broadcasts/[id]/send error:", error);
    return cors(NextResponse.json({ error: "Failed to send broadcast" }, { status: 500 }));
  }
}
