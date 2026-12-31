import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/database";
import { resolveRequestAuth, cors, denyIfSendingOnlyKey } from "@/lib/middleware";
import { assertCanSendEmails, QuotaExceededError } from "@/lib/plans";
import { sendEmail } from "@/lib/ses";

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

/**
 * POST /api/inboxes/messages/[id]/reply
 * Sends a reply directly from the linked domain Inbox via AWS SES,
 * sets In-Reply-To / References headers, logs into email_logs, and saves to the thread.
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Authentication required" }, { status: 401 }));
  }
  const sendingKeyDenied = denyIfSendingOnlyKey(auth);
  if (sendingKeyDenied) return sendingKeyDenied;

  try {
    const { id } = await context.params;
    const body = await request.json();
    const text = String(body.text || "").trim();
    const html = body.html ? String(body.html).trim() : "";
    const isSandbox = Boolean(body.sandbox === true || auth.apiKey?.is_sandbox);

    if (!text && !html) {
      return cors(NextResponse.json({ error: "Reply body cannot be empty." }, { status: 400 }));
    }

    const msgRes = await query(
      `SELECT m.*,
              i.address AS inbox_address,
              i.display_name AS inbox_display_name,
              i.is_catch_all AS inbox_is_catch_all,
              d.domain AS domain_name,
              d.status AS domain_status,
              d.ses_configuration_set
         FROM inbound_messages m
         JOIN inboxes i ON m.inbox_id = i.id
         JOIN domains d ON m.domain_id = d.id
        WHERE m.id = $1 AND m.user_id = $2
        LIMIT 1`,
      [id, auth.userId]
    );
    if (msgRes.rows.length === 0) {
      return cors(NextResponse.json({ error: "Message not found" }, { status: 404 }));
    }

    const orig = msgRes.rows[0] as {
      id: string;
      inbox_id: string;
      domain_id: string;
      from_email: string;
      reply_to?: string | null;
      subject: string;
      message_id?: string | null;
      thread_id?: string | null;
      inbox_address: string;
      inbox_display_name?: string | null;
      inbox_is_catch_all: boolean;
      domain_name: string;
      domain_status: string;
      ses_configuration_set?: string | null;
    };

    if (!isSandbox && orig.domain_status !== "verified") {
      return cors(
        NextResponse.json(
          { error: `Verify domain ${orig.domain_name} in the Domains tab before sending replies.` },
          { status: 400 }
        )
      );
    }

    if (!isSandbox) {
      try {
        await assertCanSendEmails(auth.userId, 1);
      } catch (qErr) {
        if (qErr instanceof QuotaExceededError) {
          return cors(NextResponse.json({ error: qErr.message }, { status: 429 }));
        }
        throw qErr;
      }
    }

    const toEmail = String(body.to || orig.reply_to || orig.from_email).trim();
    const senderAddress = orig.inbox_is_catch_all
      ? `hello@${orig.domain_name}`
      : orig.inbox_address;
    const fromHeader = orig.inbox_display_name
      ? `${orig.inbox_display_name} <${senderAddress}>`
      : senderAddress;
    const replySubject =
      String(body.subject || "").trim() ||
      (orig.subject.toLowerCase().startsWith("re:") ? orig.subject : `Re: ${orig.subject}`);

    const headers: Record<string, string> = {};
    if (orig.message_id) {
      headers["In-Reply-To"] = orig.message_id;
      headers["References"] = orig.message_id;
    }

    const htmlBody =
      html ||
      `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;line-height:1.6;">${text
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/\n/g, "<br/>")}</div>`;

    const sesMessageId = isSandbox
      ? `sbx_${crypto.randomUUID()}`
      : await sendEmail({
          from: fromHeader,
          to: [toEmail],
          subject: replySubject,
          text: text || undefined,
          html: htmlBody,
          headers: Object.keys(headers).length ? headers : undefined,
          configurationSet: orig.ses_configuration_set || undefined,
        });

    // Log outbound reply in email_logs
    await query(
      `INSERT INTO email_logs
         (domain_id, from_email, to_emails, subject, html_content, text_content, status, last_event, provider, is_sandbox, ses_message_id, message_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $7, $8, $9, $10, $10)`,
      [
        orig.domain_id,
        fromHeader,
        [toEmail],
        replySubject,
        htmlBody,
        text || null,
        isSandbox ? "sandboxed" : "sent",
        isSandbox ? "sandbox" : "ses",
        isSandbox,
        sesMessageId || null,
      ]
    ).catch(() => {});

    // Record reply inside the inbox thread
    const outMsgId = sesMessageId ? `<${sesMessageId}@${orig.domain_name}>` : `<out-${crypto.randomUUID()}@${orig.domain_name}>`;
    const ins = await query(
      `INSERT INTO inbound_messages
         (user_id, inbox_id, domain_id, direction, from_email, from_name, to_emails, subject,
          text_content, html_content, message_id, in_reply_to, thread_id, folder, is_read)
       VALUES ($1,$2,$3,'outbound',$4,$5,$6,$7,$8,$9,$10,$11,$12,'sent',TRUE)
       RETURNING *`,
      [
        auth.userId,
        orig.inbox_id,
        orig.domain_id,
        senderAddress,
        orig.inbox_display_name || null,
        [toEmail],
        replySubject,
        text || null,
        htmlBody,
        outMsgId,
        orig.message_id || null,
        orig.thread_id || orig.id,
      ]
    );

    return cors(
      NextResponse.json(
        {
          success: true,
          data: {
            reply: ins.rows[0],
            messageId: sesMessageId,
            sandbox: isSandbox,
          },
        },
        { status: 201 }
      )
    );
  } catch (error) {
    console.error("POST /api/inboxes/messages/[id]/reply error:", error);
    return cors(
      NextResponse.json(
        { error: error instanceof Error ? error.message : "Failed to send reply" },
        { status: 500 }
      )
    );
  }
}
