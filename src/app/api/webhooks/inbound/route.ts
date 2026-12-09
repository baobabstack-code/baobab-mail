import { NextRequest, NextResponse } from "next/server";
import { cors } from "@/lib/middleware";
import { deliverInboundMessage, parseRawMime } from "@/lib/inboxes";
import {
  isValidSnsSubscribeUrl,
  timingSafeSecretMatch,
  verifySnsMessageSignature,
} from "@/lib/ses-events";

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

function getAllowedInboundTopicArns(): string[] {
  return (process.env.AWS_SNS_INBOUND_TOPIC_ARN || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * POST /api/webhooks/inbound
 * Receives live incoming email via:
 *  1. Amazon SES Receipt Rule → Amazon SNS HTTPS Notification (cryptographically verified via AWS X.509 cert)
 *  2. Cloudflare Email Workers / custom JSON webhook (`Authorization: Bearer <INBOUND_WEBHOOK_SECRET>` or `?token=...`)
 */
export async function POST(request: NextRequest) {
  try {
    const rawText = await request.text();
    const payload = JSON.parse(rawText || "{}") as Record<string, unknown>;

    // 1. Amazon SNS Subscription Confirmation (for AWS SES Receipt Rule -> SNS topic)
    if (payload.Type === "SubscriptionConfirmation" && typeof payload.SubscribeURL === "string") {
      if (!isValidSnsSubscribeUrl(payload.SubscribeURL)) {
        return cors(NextResponse.json({ error: "Invalid SNS SubscribeURL" }, { status: 400 }));
      }
      const sigCheck = await verifySnsMessageSignature(payload, getAllowedInboundTopicArns());
      if (!sigCheck.valid) {
        return cors(NextResponse.json({ error: sigCheck.reason || "Invalid SNS signature" }, { status: 401 }));
      }
      const confirmRes = await fetch(payload.SubscribeURL, { signal: AbortSignal.timeout(10000) });
      return cors(
        NextResponse.json({
          confirmed: confirmRes.ok,
          topicArn: payload.TopicArn || null,
        })
      );
    }

    // 2. Amazon SNS Notification wrapping an SES Inbound Receipt event
    if (payload.Type === "Notification" && typeof payload.Message === "string") {
      const sigCheck = await verifySnsMessageSignature(payload, getAllowedInboundTopicArns());
      if (!sigCheck.valid) {
        return cors(NextResponse.json({ error: sigCheck.reason || "Invalid SNS signature" }, { status: 401 }));
      }

      const sesNotification = JSON.parse(payload.Message) as {
        notificationType?: string;
        mail?: {
          source?: string;
          destination?: string[];
          commonHeaders?: {
            from?: string[];
            to?: string[];
            cc?: string[];
            replyTo?: string[];
            subject?: string;
            messageId?: string;
          };
          headers?: Array<{ name: string; value: string }>;
        };
        content?: string;
      };

      const mail = sesNotification.mail || {};
      const ch = mail.commonHeaders || {};
      const rawMime = typeof sesNotification.content === "string" ? sesNotification.content : "";
      const parsedMime = rawMime ? parseRawMime(rawMime) : { headers: {}, text: null, html: null };

      const hdrMap: Record<string, string> = { ...parsedMime.headers };
      for (const h of mail.headers || []) {
        if (h.name) hdrMap[h.name.toLowerCase()] = h.value;
      }

      const fromEmail = ch.from?.[0] || mail.source || hdrMap["from"] || "";
      const toEmails =
        (mail.destination && mail.destination.length > 0 ? mail.destination : ch.to) || [];

      const delivered = await deliverInboundMessage({
        fromEmail,
        toEmails,
        ccEmails: ch.cc || [],
        replyTo: ch.replyTo?.[0] || hdrMap["reply-to"] || null,
        subject: ch.subject || hdrMap["subject"] || "(no subject)",
        text: parsedMime.text,
        html: parsedMime.html,
        headers: hdrMap,
        messageId: ch.messageId || hdrMap["message-id"] || null,
        inReplyTo: hdrMap["in-reply-to"] || null,
      });

      return cors(NextResponse.json({ received: true, source: "aws-ses-sns", ...delivered }));
    }

    // 3. Direct JSON / Cloudflare Email Worker Webhook
    const expectedSecret = process.env.INBOUND_WEBHOOK_SECRET || process.env.CRON_SECRET || "";
    if (!expectedSecret && process.env.NODE_ENV === "production") {
      return cors(NextResponse.json({ error: "Inbound webhook secret is not configured" }, { status: 503 }));
    }
    if (expectedSecret) {
      const bearer = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") || "";
      const queryToken = request.nextUrl.searchParams.get("token") || "";
      if (
        !timingSafeSecretMatch(bearer, expectedSecret) &&
        !timingSafeSecretMatch(queryToken, expectedSecret)
      ) {
        return cors(NextResponse.json({ error: "Unauthorized inbound webhook token" }, { status: 401 }));
      }
    }

    const rawMime = typeof payload.raw === "string" ? payload.raw : "";
    const parsedMime = rawMime ? parseRawMime(rawMime) : { headers: {}, text: null, html: null };

    const fromEmail = String(payload.from || payload.fromEmail || parsedMime.headers["from"] || "").trim();
    const toRaw = payload.to ?? payload.toEmails ?? parsedMime.headers["to"] ?? [];
    const toEmails = Array.isArray(toRaw)
      ? toRaw.map(String)
      : String(toRaw)
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);

    if (!fromEmail || toEmails.length === 0) {
      return cors(NextResponse.json({ error: "Missing from or to fields" }, { status: 400 }));
    }

    const delivered = await deliverInboundMessage({
      fromEmail,
      fromName: payload.fromName ? String(payload.fromName) : null,
      toEmails,
      ccEmails: Array.isArray(payload.cc) ? payload.cc.map(String) : [],
      replyTo: payload.replyTo ? String(payload.replyTo) : parsedMime.headers["reply-to"] || null,
      subject: String(payload.subject || parsedMime.headers["subject"] || "(no subject)"),
      text: payload.text !== undefined ? String(payload.text) : parsedMime.text,
      html: payload.html !== undefined ? String(payload.html) : parsedMime.html,
      headers: {
        ...parsedMime.headers,
        ...(typeof payload.headers === "object" && payload.headers ? (payload.headers as Record<string, string>) : {}),
      },
      messageId: payload.messageId ? String(payload.messageId) : parsedMime.headers["message-id"] || null,
      inReplyTo: payload.inReplyTo ? String(payload.inReplyTo) : parsedMime.headers["in-reply-to"] || null,
    });

    return cors(NextResponse.json({ received: true, source: "webhook", ...delivered }));
  } catch (error) {
    console.error("POST /api/webhooks/inbound error:", error);
    return cors(NextResponse.json({ error: "Failed to process inbound email" }, { status: 500 }));
  }
}
