import { NextRequest, NextResponse } from "next/server";
import { applyEmailEvent } from "@/lib/email-events";
import { cors } from "@/lib/middleware";
import {
  isValidSnsSubscribeUrl,
  mapSESEvent,
  timingSafeSecretMatch,
  verifySnsMessageSignature,
  type SESMessage,
} from "@/lib/ses-events";

function getAllowedSesTopicArns(): string[] {
  return (process.env.AWS_SNS_SES_TOPIC_ARN || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

async function processSESEvent(message: SESMessage) {
  const mapped = mapSESEvent(message);
  await applyEmailEvent({
    messageId: message.mail.messageId,
    eventType: mapped.eventType,
    status: mapped.status,
    errorMessage: mapped.errorMessage,
    suppress: mapped.suppress,
    raw: message,
  });
}

async function handleSESWebhook(req: NextRequest) {
  try {
    const rawText = await req.text();
    const body = JSON.parse(rawText);

    // Handle SNS topic subscription confirmation automatically (after verifying AWS SNS signature)
    if (body.Type === "SubscriptionConfirmation") {
      if (!isValidSnsSubscribeUrl(body.SubscribeURL)) {
        return NextResponse.json({ error: "Invalid SNS SubscribeURL" }, { status: 400 });
      }
      const sigCheck = await verifySnsMessageSignature(body, getAllowedSesTopicArns());
      if (!sigCheck.valid) {
        return NextResponse.json({ error: sigCheck.reason || "Invalid SNS signature" }, { status: 401 });
      }
      const confirmRes = await fetch(body.SubscribeURL, {
        signal: AbortSignal.timeout(8000),
      });
      if (!confirmRes.ok) {
        console.error("SNS subscription confirmation HTTP error:", confirmRes.status);
      }
      return NextResponse.json({ message: "Subscription confirmed" });
    }

    // Handle SNS notification (cryptographically verified)
    if (body.Type === "Notification" && body.Message) {
      const sigCheck = await verifySnsMessageSignature(body, getAllowedSesTopicArns());
      if (!sigCheck.valid) {
        return NextResponse.json({ error: sigCheck.reason || "Invalid SNS signature" }, { status: 401 });
      }
      const message: SESMessage =
        typeof body.Message === "string" ? JSON.parse(body.Message) : body.Message;
      await processSESEvent(message);
      return NextResponse.json({ message: "Event processed" });
    }

    // Direct SES event payload (only permitted with shared webhook secret)
    if (body.mail?.messageId && (body.eventType || body.notificationType)) {
      const expectedSecret = process.env.SES_WEBHOOK_SECRET || process.env.CRON_SECRET || "";
      const bearer = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") || "";
      if (!expectedSecret || !timingSafeSecretMatch(bearer, expectedSecret)) {
        return NextResponse.json({ error: "Unauthorized direct SES webhook" }, { status: 401 });
      }
      await processSESEvent(body as SESMessage);
      return NextResponse.json({ message: "Event processed" });
    }

    return NextResponse.json({ message: "Event ignored" });
  } catch (error) {
    console.error("SES webhook error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

export async function POST(request: NextRequest) {
  try {
    const result = await handleSESWebhook(request);
    return cors(result);
  } catch (error) {
    console.error("API Error:", error);
    return cors(NextResponse.json({ error: "Internal server error" }, { status: 500 }));
  }
}
