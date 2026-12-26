import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { resolveRequestAuth, cors } from "@/lib/middleware";
import { getEmailProvider } from "@/lib/email-provider";
import { parseAddress } from "@/lib/email-provider/brevo";
import { getDomainById } from "@/lib/domains";
import { query } from "@/lib/database";
import { logApiRequest } from "@/lib/api-logs";
import { dispatchOutboundWebhooks } from "@/lib/outbound-webhooks";
import { findSuppressedRecipients } from "@/lib/suppressions";
import { assertCanSendEmails, QuotaExceededError } from "@/lib/plans";
import { sendEmailSchema } from "../route";

const batchSchema = z.array(sendEmailSchema).min(1).max(100);

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

/** Batch Email API: POST /api/emails/batch (up to 100 emails) */
export async function POST(request: NextRequest) {
  const startedAt = Date.now();
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 }));
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
    const items = batchSchema.parse(rawBody);

    try {
      await assertCanSendEmails(auth.userId, items.length);
    } catch (qErr) {
      if (qErr instanceof QuotaExceededError) {
        return cors(NextResponse.json({ error: qErr.message }, { status: 429 }));
      }
      throw qErr;
    }

    const provider = getEmailProvider();

    const userDomainsRes = await query("SELECT * FROM domains WHERE user_id = $1 AND status = 'verified'", [
      auth.userId,
    ]);
    const domainMap = new Map<string, (typeof userDomainsRes.rows)[number]>();
    for (const d of userDomainsRes.rows) {
      domainMap.set(d.domain.toLowerCase(), d);
    }
    const pinnedDomain = auth.apiKey?.domain_id ? await getDomainById(auth.apiKey.domain_id) : null;

    const allRecipients = items.flatMap((it) => [...it.to, ...(it.cc || []), ...(it.bcc || [])]);
    const suppressedSet = new Set(await findSuppressedRecipients(auth.userId, allRecipients));

    const results: Array<{ id: string }> = [];

    for (const item of items) {
      const fromDomain = parseAddress(item.from).email.split("@")[1]?.toLowerCase();
      const domain = pinnedDomain || domainMap.get(fromDomain);
      if (!domain || domain.status !== "verified" || domain.domain.toLowerCase() !== fromDomain) {
        return cors(
          NextResponse.json(
            { error: `Domain "${fromDomain}" is not verified or not authorized for this key` },
            { status: 400 }
          )
        );
      }

      const itemSuppressed = [...item.to, ...(item.cc || []), ...(item.bcc || [])].filter((r) =>
        suppressedSet.has(parseAddress(r).email.toLowerCase())
      );
      if (itemSuppressed.length > 0) {
        return cors(
          NextResponse.json(
            { error: `Suppressed recipient(s) in batch: ${itemSuppressed.join(", ")}` },
            { status: 422 }
          )
        );
      }

      const subject = item.subject || "(no subject)";
      const messageId = await provider.sendEmail({
        from: item.from,
        to: item.to,
        cc: item.cc,
        bcc: item.bcc,
        subject,
        html: item.html,
        text: item.text,
        replyTo: item.reply_to,
        headers: item.headers,
        configurationSet: domain.ses_configuration_set || undefined,
      });

      const logged = await query(
        `INSERT INTO email_logs (
          api_key_id, domain_id, from_email, to_emails, cc_emails, bcc_emails, reply_to,
          subject, html_content, text_content, status, last_event, message_id, ses_message_id, provider
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'sent','sent',$11,$12,$13)
        RETURNING id`,
        [
          auth.apiKey?.id ?? null,
          domain.id,
          item.from,
          JSON.stringify(item.to),
          JSON.stringify(item.cc || []),
          JSON.stringify(item.bcc || []),
          JSON.stringify(item.reply_to || []),
          subject,
          item.html ?? null,
          item.text ?? null,
          messageId,
          provider.name === "ses" ? messageId : null,
          provider.name,
        ]
      );

      const id = logged.rows[0]?.id || messageId;
      results.push({ id });
      dispatchOutboundWebhooks(auth.userId, "email.sent", {
        email_id: id,
        from: item.from,
        to: item.to,
        subject,
      }).catch(() => {});
    }

    const payload = { data: results };
    await logApiRequest({
      req: request,
      userId: auth.userId,
      apiKeyId: auth.apiKey?.id,
      endpoint: "/api/emails/batch",
      statusCode: 200,
      requestBody: { count: items.length },
      responseBody: payload,
      startedAt,
    });

    return cors(NextResponse.json(payload));
  } catch (error: unknown) {
    const errObj = error as { issues?: unknown; errors?: unknown; message?: string };
    if ((errObj.issues || errObj.errors)) {
      return cors(
        NextResponse.json({ error: "Invalid batch payload", details: (errObj.issues || errObj.errors) }, { status: 400 })
      );
    }
    console.error("Batch email error:", error);
    return cors(
      NextResponse.json({ error: errObj.message || "Failed to send batch emails" }, { status: 500 })
    );
  }
}
