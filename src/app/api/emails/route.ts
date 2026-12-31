import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { resolveRequestAuth, cors } from "@/lib/middleware";
import { getEmailProvider } from "@/lib/email-provider";
import { parseAddress } from "@/lib/email-provider/brevo";
import { getDomainById } from "@/lib/domains";
import { query } from "@/lib/database";
import { logApiRequest } from "@/lib/api-logs";
import { dispatchOutboundWebhooks } from "@/lib/outbound-webhooks";
import { renderTemplateString } from "@/lib/template-engine";
import { findSuppressedRecipients } from "@/lib/suppressions";
import { assertCanSendEmails, QuotaExceededError } from "@/lib/plans";
import { injectEmailTracking } from "@/lib/email-tracking";
import { site } from "@/config/site";

const attachmentSchema = z.object({
  filename: z.string(),
  content: z.string(), // Base64 encoded
  contentType: z.string().optional(),
  content_type: z.string().optional(),
});

// Accepts "user@example.com" or "Name <user@example.com>"
const addressSchema = (label: string) =>
  z
    .string()
    .refine((v) => z.string().email().safeParse(parseAddress(v).email).success, {
      message: `Invalid ${label} email`,
    });

const addressListSchema = (label: string) =>
  z
    .union([addressSchema(label), z.array(addressSchema(label))])
    .transform((v) => (Array.isArray(v) ? v : [v]));

const tagsSchema = z
  .union([
    z.record(z.string(), z.string()),
    z.array(z.object({ name: z.string(), value: z.string() })),
  ])
  .optional();

export const sendEmailSchema = z
  .object({
    from: addressSchema("from"),
    to: addressListSchema("to").refine((v) => v.length > 0, {
      message: "At least one recipient is required",
    }),
    cc: addressListSchema("cc").optional(),
    bcc: addressListSchema("bcc").optional(),
    subject: z.string().optional(),
    html: z.string().optional(),
    text: z.string().optional(),
    attachments: z.array(attachmentSchema).optional(),
    reply_to: addressListSchema("reply_to").optional(),
    headers: z.record(z.string(), z.string()).optional(),
    tags: tagsSchema,
    scheduled_at: z.string().optional(),
    template_id: z.string().uuid().optional(),
    variables: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
    inbox_id: z.string().uuid().optional(),
    sandbox: z.boolean().optional(),
  })
  .refine((data) => data.html || data.text || data.template_id, {
    message: "Either html, text, or template_id is required",
  });

function normalizeTags(
  tags?: Record<string, string> | Array<{ name: string; value: string }>
): { record?: Record<string, string>; list: Array<{ name: string; value: string }> } {
  if (!tags) return { list: [] };
  if (Array.isArray(tags)) {
    const record: Record<string, string> = {};
    for (const t of tags) record[t.name] = t.value;
    return { record, list: tags };
  }
  const list = Object.entries(tags).map(([name, value]) => ({ name, value }));
  return { record: tags, list };
}

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

export async function GET(request: NextRequest) {
  const startedAt = Date.now();
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 }));
  }

  try {
    const { searchParams } = new URL(request.url);
    const limit = Math.min(parseInt(searchParams.get("limit") || "50", 10), 100);
    const sandboxParam = searchParams.get("sandbox");
    const domainsRes = await query("SELECT id FROM domains WHERE user_id = $1", [auth.userId]);
    const domainIds = auth.apiKey?.domain_id
      ? [auth.apiKey.domain_id]
      : domainsRes.rows.map((r) => r.id);

    if (domainIds.length === 0) {
      return cors(NextResponse.json({ object: "list", data: [] }));
    }

    const where = ["domain_id = ANY($1)"];
    const params: unknown[] = [domainIds];
    if (sandboxParam === "true" || sandboxParam === "1") {
      where.push("COALESCE(is_sandbox, FALSE) = TRUE");
    } else if (sandboxParam === "false" || sandboxParam === "0") {
      where.push("COALESCE(is_sandbox, FALSE) = FALSE");
    }
    params.push(limit);

    const res = await query(
      `SELECT id, from_email, to_emails, cc_emails, bcc_emails, reply_to, subject,
              status, last_event, is_sandbox, scheduled_at, created_at
         FROM email_logs
        WHERE ${where.join(" AND ")}
        ORDER BY created_at DESC
        LIMIT $${params.length}`,
      params
    );

    const payload = {
      object: "list",
      data: res.rows.map((r) => ({
        id: r.id,
        from: r.from_email,
        to: typeof r.to_emails === "string" ? JSON.parse(r.to_emails) : r.to_emails,
        cc: typeof r.cc_emails === "string" ? JSON.parse(r.cc_emails) : r.cc_emails,
        bcc: typeof r.bcc_emails === "string" ? JSON.parse(r.bcc_emails) : r.bcc_emails,
        reply_to: typeof r.reply_to === "string" ? JSON.parse(r.reply_to) : r.reply_to || [],
        subject: r.subject,
        last_event: r.last_event || r.status,
        sandbox: Boolean(r.is_sandbox),
        scheduled_at: r.scheduled_at,
        created_at: r.created_at,
      })),
    };

    await logApiRequest({
      req: request,
      userId: auth.userId,
      apiKeyId: auth.apiKey?.id,
      endpoint: "/api/emails",
      statusCode: 200,
      responseBody: { count: payload.data.length },
      startedAt,
    });

    return cors(NextResponse.json(payload));
  } catch (error) {
    console.error("GET /api/emails error:", error);
    return cors(NextResponse.json({ error: "Internal server error" }, { status: 500 }));
  }
}

export async function POST(request: NextRequest) {
  const startedAt = Date.now();
  let rawBody: unknown;

  try {
    const auth = await resolveRequestAuth(request);
    if (!auth) {
      return cors(NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 }));
    }

    if (auth.apiKey && !auth.apiKey.permissions.includes("send") && !auth.apiKey.permissions.includes("full_access")) {
      return cors(NextResponse.json({ error: "API key does not have send permission" }, { status: 403 }));
    }

    rawBody = await request.json();
    const validatedData = sendEmailSchema.parse(rawBody);

    const idempotencyKey = request.headers.get("idempotency-key")?.trim() || null;
    if (idempotencyKey) {
      const existing = await query(
        `SELECT id, from_email, to_emails, created_at
           FROM email_logs
          WHERE idempotency_key = $1
          LIMIT 1`,
        [idempotencyKey]
      );
      if (existing.rows.length > 0) {
        const row = existing.rows[0];
        const resPayload = {
          id: row.id,
          from: row.from_email,
          to: typeof row.to_emails === "string" ? JSON.parse(row.to_emails) : row.to_emails,
          created_at: row.created_at,
          idempotent: true,
        };
        return cors(NextResponse.json(resPayload));
      }
    }

    let { subject, html, text } = validatedData;
    const {
      from,
      to,
      cc,
      bcc,
      attachments,
      reply_to,
      headers,
      tags,
      scheduled_at,
      template_id,
      variables,
      inbox_id,
      sandbox: requestedSandbox,
    } = validatedData;
    const isSandbox = Boolean(requestedSandbox === true || auth.apiKey?.is_sandbox);

    // Optional template resolution (also interpolates variables into edited overrides)
    if (template_id) {
      const tplRes = await query(
        "SELECT * FROM templates WHERE id = $1 AND user_id = $2 LIMIT 1",
        [template_id, auth.userId]
      );
      if (tplRes.rows.length === 0) {
        return cors(NextResponse.json({ error: "Template not found" }, { status: 404 }));
      }
      const tpl = tplRes.rows[0];
      const tplVars = Array.isArray(tpl.variables) ? tpl.variables : [];
      subject = renderTemplateString(subject || tpl.subject || "", variables, { fallbacks: tplVars });
      html = renderTemplateString(html || tpl.html_content || "", variables, { escape: true, fallbacks: tplVars });
      const rawText = text || tpl.text_content || "";
      text = rawText ? renderTemplateString(rawText, variables, { fallbacks: tplVars }) : undefined;
    } else if (variables && Object.keys(variables).length > 0) {
      if (subject) subject = renderTemplateString(subject, variables);
      if (html) html = renderTemplateString(html, variables, { escape: true });
      if (text) text = renderTemplateString(text, variables);
    }

    if (!subject || !subject.trim()) {
      return cors(NextResponse.json({ error: "Subject is required" }, { status: 400 }));
    }

    const fromDomain = parseAddress(from).email.split("@")[1]?.toLowerCase();

    // Resolve sending domain: either API key's pinned domain OR matching domain for the user
    let domain = auth.apiKey?.domain_id ? await getDomainById(auth.apiKey.domain_id) : null;
    if (!domain) {
      const domRes = await query(
        "SELECT * FROM domains WHERE user_id = $1 AND LOWER(domain) = $2 LIMIT 1",
        [auth.userId, fromDomain]
      );
      domain = domRes.rows[0] || null;
    }

    if (!domain) {
      return cors(
        NextResponse.json(
          { error: `No verified domain found matching "${fromDomain}". Add and verify the domain first.` },
          { status: 404 }
        )
      );
    }

    if (!isSandbox && domain.status !== "verified") {
      return cors(NextResponse.json({ error: "Domain not verified" }, { status: 400 }));
    }

    if (fromDomain !== domain.domain.toLowerCase()) {
      return cors(
        NextResponse.json({ error: `From email must be from domain: ${domain.domain}` }, { status: 400 })
      );
    }

    const { record: tagRecord, list: tagList } = normalizeTags(tags);

    // Cloud Sandbox Mode: capture email safely in email_logs without calling AWS SES,
    // bypassing suppression blocks, production quotas, and production webhooks.
    if (isSandbox) {
      const emailLogId = crypto.randomUUID();
      const sbxMessageId = `sbx_${emailLogId}`;
      const sbxRes = await query(
        `INSERT INTO email_logs (
          id, api_key_id, domain_id, from_email, to_emails, cc_emails, bcc_emails, reply_to,
          subject, html_content, text_content, attachments, headers, tags, status, last_event,
          message_id, provider, is_sandbox, idempotency_key, template_id
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'sandboxed','sandboxed',$15,'sandbox',TRUE,$16,$17)
        RETURNING *`,
        [
          emailLogId,
          auth.apiKey?.id ?? null,
          domain.id,
          from,
          JSON.stringify(to),
          JSON.stringify(cc || []),
          JSON.stringify(bcc || []),
          JSON.stringify(reply_to || []),
          subject,
          html ?? null,
          text ?? null,
          JSON.stringify(attachments || []),
          JSON.stringify(headers || {}),
          JSON.stringify(tagList),
          sbxMessageId,
          idempotencyKey,
          template_id ?? null,
        ]
      );
      const saved = sbxRes.rows[0];
      const responsePayload = {
        id: saved?.id || emailLogId,
        from,
        to,
        sandbox: true,
        status: "sandboxed",
        created_at: saved?.created_at || new Date().toISOString(),
      };
      await logApiRequest({
        req: request,
        userId: auth.userId,
        apiKeyId: auth.apiKey?.id,
        endpoint: "/api/emails",
        statusCode: 200,
        requestBody: rawBody,
        responseBody: responsePayload,
        startedAt,
      });
      return cors(NextResponse.json(responsePayload));
    }

    const allRecipients = [...to, ...(cc || []), ...(bcc || [])];
    const suppressedRecipients = await findSuppressedRecipients(auth.userId, allRecipients);
    if (suppressedRecipients.length > 0) {
      return cors(
        NextResponse.json(
          {
            error: `Recipient is on your suppression list: ${suppressedRecipients.join(", ")}. Remove it under Suppressions before sending.`,
          },
          { status: 422 }
        )
      );
    }

    try {
      await assertCanSendEmails(auth.userId, 1);
    } catch (qErr) {
      if (qErr instanceof QuotaExceededError) {
        return cors(NextResponse.json({ error: qErr.message }, { status: 429 }));
      }
      throw qErr;
    }

    const provider = getEmailProvider();

    // Handle scheduled emails (future timestamp)
    const scheduledDate = scheduled_at ? new Date(scheduled_at) : null;
    if (scheduledDate && !Number.isNaN(scheduledDate.getTime()) && scheduledDate.getTime() > Date.now() + 5000) {
      const scheduledRes = await query(
        `INSERT INTO email_logs (
          api_key_id, domain_id, from_email, to_emails, cc_emails, bcc_emails, reply_to,
          subject, html_content, text_content, attachments, headers, tags, status, last_event,
          provider, scheduled_at, idempotency_key, template_id
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'scheduled','scheduled',$14,$15,$16,$17)
        RETURNING *`,
        [
          auth.apiKey?.id ?? null,
          domain.id,
          from,
          JSON.stringify(to),
          JSON.stringify(cc || []),
          JSON.stringify(bcc || []),
          JSON.stringify(reply_to || []),
          subject,
          html ?? null,
          text ?? null,
          JSON.stringify(attachments || []),
          JSON.stringify(headers || {}),
          JSON.stringify(tagList),
          provider.name,
          scheduledDate.toISOString(),
          idempotencyKey,
          template_id ?? null,
        ]
      );

      const scheduledLog = scheduledRes.rows[0];
      const responsePayload = {
        id: scheduledLog.id,
        from,
        to,
        scheduled_at: scheduledDate.toISOString(),
        created_at: scheduledLog.created_at,
      };

      await logApiRequest({
        req: request,
        userId: auth.userId,
        apiKeyId: auth.apiKey?.id,
        endpoint: "/api/emails",
        statusCode: 200,
        requestBody: rawBody,
        responseBody: responsePayload,
        startedAt,
      });

      return cors(NextResponse.json(responsePayload));
    }

    const providerAttachments = attachments?.map((att) => ({
      filename: att.filename,
      content: att.content,
      contentType: att.contentType || att.content_type || "application/octet-stream",
    }));

    const emailLogId = crypto.randomUUID();
    const trackingBase = (process.env.NEXTAUTH_URL || site.url).replace(/\/$/, "");
    const outboundHtml =
      html && (domain.open_tracking || domain.click_tracking)
        ? injectEmailTracking(html, emailLogId, trackingBase, {
            openTracking: Boolean(domain.open_tracking),
            clickTracking: Boolean(domain.click_tracking),
          })
        : html;

    const logEmail = async (
      status: "sent" | "failed",
      messageId: string | null,
      errorMessage: string | null
    ) => {
      try {
        const result = await query(
          `INSERT INTO email_logs (
            id, api_key_id, domain_id, from_email, to_emails, cc_emails, bcc_emails, reply_to,
            subject, html_content, text_content, attachments, headers, tags, status, last_event,
            message_id, ses_message_id, provider, error_message, idempotency_key, template_id
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)
          RETURNING *`,
          [
            emailLogId,
            auth.apiKey?.id ?? null,
            domain.id,
            from,
            JSON.stringify(to),
            JSON.stringify(cc || []),
            JSON.stringify(bcc || []),
            JSON.stringify(reply_to || []),
            subject,
            html ?? null,
            text ?? null,
            JSON.stringify(attachments || []),
            JSON.stringify(headers || {}),
            JSON.stringify(tagList),
            status,
            status,
            messageId,
            provider.name === "ses" ? messageId : null,
            provider.name,
            errorMessage,
            idempotencyKey,
            template_id ?? null,
          ]
        );
        return result.rows[0];
      } catch (logError) {
        console.error("Failed to log email:", logError);
        return null;
      }
    };

    let messageId: string;
    try {
      messageId = await provider.sendEmail({
        from,
        to,
        cc,
        bcc,
        subject,
        html: outboundHtml,
        text,
        attachments: providerAttachments,
        replyTo: reply_to,
        headers,
        tags: tagRecord,
        configurationSet: domain.ses_configuration_set || undefined,
      });
    } catch (sendError) {
      const reason = sendError instanceof Error ? sendError.message : String(sendError);
      console.error(`${provider.label} send failed:`, sendError);
      const failedLog = await logEmail("failed", null, reason);
      const errPayload = {
        error: "Failed to send email",
        details: reason,
        id: failedLog?.id,
      };
      await logApiRequest({
        req: request,
        userId: auth.userId,
        apiKeyId: auth.apiKey?.id,
        endpoint: "/api/emails",
        statusCode: 502,
        requestBody: rawBody,
        responseBody: errPayload,
        startedAt,
      });
      return cors(NextResponse.json(errPayload, { status: 502 }));
    }

    const emailLog = await logEmail("sent", messageId, null);

    // Record a sent copy in the linked Inbox Sent folder when composed from workspace / inbox
    const recordInboxSent = async () => {
      if (!inbox_id && auth.apiKey) return;
      const fromParsed = parseAddress(from);
      let targetInboxId = inbox_id || null;
      if (targetInboxId) {
        const chk = await query(
          "SELECT id FROM inboxes WHERE id = $1 AND user_id = $2 LIMIT 1",
          [targetInboxId, auth.userId]
        );
        if (chk.rows.length === 0) targetInboxId = null;
      }
      if (!targetInboxId) {
        const match = await query(
          `SELECT id FROM inboxes
            WHERE user_id = $1 AND domain_id = $2 AND is_active = TRUE
            ORDER BY (LOWER(address) = LOWER($3)) DESC, is_catch_all DESC, created_at ASC
            LIMIT 1`,
          [auth.userId, domain.id, fromParsed.email]
        );
        targetInboxId = match.rows[0]?.id || null;
      }
      if (!targetInboxId) return;
      const outMsgId = messageId ? `<${messageId}@${domain.domain}>` : `<out-${emailLog?.id || Date.now()}@${domain.domain}>`;
      await query(
        `INSERT INTO inbound_messages
           (user_id, inbox_id, domain_id, direction, from_email, from_name, to_emails, subject,
            text_content, html_content, message_id, thread_id, folder, is_read)
         VALUES ($1,$2,$3,'outbound',$4,$5,$6,$7,$8,$9,$10,$11,'sent',TRUE)`,
        [
          auth.userId,
          targetInboxId,
          domain.id,
          fromParsed.email,
          fromParsed.name || null,
          to,
          subject,
          text || null,
          html || null,
          outMsgId,
          emailLog?.id || outMsgId,
        ]
      );
    };

    const responsePayload = {
      id: emailLog?.id || messageId,
      from,
      to,
      created_at: new Date().toISOString(),
    };

    await Promise.allSettled([
      recordInboxSent(),
      logApiRequest({
        req: request,
        userId: auth.userId,
        apiKeyId: auth.apiKey?.id,
        endpoint: "/api/emails",
        statusCode: 200,
        requestBody: rawBody,
        responseBody: responsePayload,
        startedAt,
      }),
      dispatchOutboundWebhooks(auth.userId, "email.sent", {
        email_id: responsePayload.id,
        from,
        to,
        subject,
        provider: provider.name,
      }),
    ]);

    return cors(NextResponse.json(responsePayload));
  } catch (error: unknown) {
    const errorObj = error as { issues?: unknown; errors?: unknown; message?: string };
    if ((errorObj.issues || errorObj.errors) || errorObj.message?.includes("validation") || errorObj.message?.includes("parse")) {
      return cors(
        NextResponse.json(
          { error: "Invalid request data", details: (errorObj.issues || errorObj.errors) || errorObj.message },
          { status: 400 }
        )
      );
    }

    console.error("API Error:", error);
    return cors(NextResponse.json({ error: "Internal server error" }, { status: 500 }));
  }
}