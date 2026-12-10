import { NextRequest, NextResponse } from "next/server";
import { cors } from "@/lib/middleware";
import { deliverInboundMessage, parseRawMime, type InboundDeliveryResult } from "@/lib/inboxes";
import { decodeInboundMimeContent, fetchRawMimeFromS3 } from "@/lib/inbound-s3";
import { logApiRequest } from "@/lib/api-logs";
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

async function logInboundReceipt(params: {
  req: NextRequest;
  startedAt: number;
  source: string;
  fromEmail: string;
  toEmails: string[];
  subject: string;
  delivered: InboundDeliveryResult;
  s3Info?: { bucketName: string; objectKey: string; fetched: boolean; error?: string };
}) {
  const { req, startedAt, source, fromEmail, toEmails, subject, delivered, s3Info } = params;
  const statusCode = delivered.deliveredCount > 0 ? 200 : 422;
  const requestBody = {
    source,
    from: fromEmail,
    to: toEmails,
    subject,
    ...(s3Info ? { s3: s3Info } : {}),
  };
  const responseBody = {
    received: true,
    source,
    deliveredCount: delivered.deliveredCount,
    matchedInboxes: delivered.matchedInboxes,
    unmatchedRecipients: delivered.unmatchedRecipients,
    messageIds: delivered.messageIds,
  };

  if (delivered.ownerUserIds.length === 0) {
    await logApiRequest({
      req,
      userId: null,
      endpoint: "/api/webhooks/inbound",
      statusCode,
      requestBody,
      responseBody,
      startedAt,
    });
    return;
  }

  await Promise.all(
    delivered.ownerUserIds.map((userId) =>
      logApiRequest({
        req,
        userId,
        endpoint: "/api/webhooks/inbound",
        statusCode,
        requestBody,
        responseBody,
        startedAt,
      })
    )
  );
}

/**
 * POST /api/webhooks/inbound
 * Receives live incoming email via:
 *  1. Amazon SES Receipt Rule → Amazon SNS HTTPS Notification (UTF-8 or Base64, cryptographically verified via AWS X.509 cert)
 *  2. Amazon SES Receipt Rule → Amazon S3 + SNS Notification (for large emails >150 KB, fetched via AWS SigV4)
 *  3. Cloudflare Email Workers / custom JSON webhook (`Authorization: Bearer <INBOUND_WEBHOOK_SECRET>` or `?token=...`)
 */
export async function POST(request: NextRequest) {
  const startedAt = Date.now();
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

    // 2. Amazon SNS Notification wrapping an SES Inbound Receipt event (SNS inline or S3 + SNS)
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
        receipt?: {
          recipients?: string[];
          action?: {
            type?: string;
            encoding?: string;
            bucketName?: string;
            objectKey?: string;
            topicArn?: string;
          };
        };
        content?: string;
      };

      const mail = sesNotification.mail || {};
      const ch = mail.commonHeaders || {};
      const action = sesNotification.receipt?.action;
      let source: "aws-ses-sns" | "aws-ses-s3" = "aws-ses-sns";
      let rawMime = "";
      let s3Info: { bucketName: string; objectKey: string; fetched: boolean; error?: string } | undefined;

      if (typeof sesNotification.content === "string" && sesNotification.content.trim()) {
        rawMime = decodeInboundMimeContent(sesNotification.content, action?.encoding);
      } else if (
        action?.type === "S3" &&
        typeof action.bucketName === "string" &&
        typeof action.objectKey === "string"
      ) {
        source = "aws-ses-s3";
        const s3Res = await fetchRawMimeFromS3({
          bucketName: action.bucketName,
          objectKey: action.objectKey,
        });
        if (s3Res.ok) {
          rawMime = s3Res.rawMime;
          s3Info = { bucketName: action.bucketName, objectKey: action.objectKey, fetched: true };
        } else {
          s3Info = {
            bucketName: action.bucketName,
            objectKey: action.objectKey,
            fetched: false,
            error: s3Res.error,
          };
          console.warn("[Inbound S3] Fetch failed:", s3Res.error);
        }
      }

      const parsedMime = rawMime ? parseRawMime(rawMime) : { headers: {}, text: null, html: null };

      const hdrMap: Record<string, string> = { ...parsedMime.headers };
      for (const h of mail.headers || []) {
        if (h.name) hdrMap[h.name.toLowerCase()] = h.value;
      }

      const fromEmail = ch.from?.[0] || mail.source || hdrMap["from"] || "";
      const toEmails =
        (sesNotification.receipt?.recipients && sesNotification.receipt.recipients.length > 0
          ? sesNotification.receipt.recipients
          : mail.destination && mail.destination.length > 0
          ? mail.destination
          : ch.to) || [];
      const subject = ch.subject || hdrMap["subject"] || "(no subject)";

      const fallbackNotice =
        !parsedMime.text && !parsedMime.html && s3Info && !s3Info.fetched
          ? `[Email body stored in S3 (${s3Info.bucketName}/${s3Info.objectKey}) could not be fetched automatically: ${s3Info.error}. Grant s3:GetObject on this bucket to your AWS_ACCESS_KEY_ID.]`
          : null;

      const delivered = await deliverInboundMessage({
        fromEmail,
        toEmails,
        ccEmails: ch.cc || [],
        replyTo: ch.replyTo?.[0] || hdrMap["reply-to"] || null,
        subject,
        text: parsedMime.text || fallbackNotice,
        html: parsedMime.html,
        headers: hdrMap,
        messageId: ch.messageId || hdrMap["message-id"] || null,
        inReplyTo: hdrMap["in-reply-to"] || null,
      });

      await logInboundReceipt({
        req: request,
        startedAt,
        source,
        fromEmail,
        toEmails,
        subject,
        delivered,
        s3Info,
      });

      return cors(
        NextResponse.json({
          received: true,
          source,
          deliveredCount: delivered.deliveredCount,
          messageIds: delivered.messageIds,
          matchedInboxes: delivered.matchedInboxes,
          unmatchedRecipients: delivered.unmatchedRecipients,
        })
      );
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

    const rawMime =
      typeof payload.raw === "string" ? decodeInboundMimeContent(payload.raw, String(payload.encoding || "")) : "";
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

    const subject = String(payload.subject || parsedMime.headers["subject"] || "(no subject)");
    const delivered = await deliverInboundMessage({
      fromEmail,
      fromName: payload.fromName ? String(payload.fromName) : null,
      toEmails,
      ccEmails: Array.isArray(payload.cc) ? payload.cc.map(String) : [],
      replyTo: payload.replyTo ? String(payload.replyTo) : parsedMime.headers["reply-to"] || null,
      subject,
      text: payload.text !== undefined ? String(payload.text) : parsedMime.text,
      html: payload.html !== undefined ? String(payload.html) : parsedMime.html,
      headers: {
        ...parsedMime.headers,
        ...(typeof payload.headers === "object" && payload.headers ? (payload.headers as Record<string, string>) : {}),
      },
      messageId: payload.messageId ? String(payload.messageId) : parsedMime.headers["message-id"] || null,
      inReplyTo: payload.inReplyTo ? String(payload.inReplyTo) : parsedMime.headers["in-reply-to"] || null,
    });

    await logInboundReceipt({
      req: request,
      startedAt,
      source: "webhook",
      fromEmail,
      toEmails,
      subject,
      delivered,
    });

    return cors(
      NextResponse.json({
        received: true,
        source: "webhook",
        deliveredCount: delivered.deliveredCount,
        messageIds: delivered.messageIds,
        matchedInboxes: delivered.matchedInboxes,
        unmatchedRecipients: delivered.unmatchedRecipients,
      })
    );
  } catch (error) {
    console.error("POST /api/webhooks/inbound error:", error);
    return cors(NextResponse.json({ error: "Failed to process inbound email" }, { status: 500 }));
  }
}
