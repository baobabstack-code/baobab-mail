import { NextRequest, NextResponse } from "next/server";
import { applyEmailEvent } from "@/lib/email-events";
import { cors } from "@/lib/middleware";
import { isValidSnsSubscribeUrl, mapSESEvent, type SESMessage } from "@/lib/ses-events";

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

    // Handle SNS topic subscription confirmation automatically
    if (body.Type === "SubscriptionConfirmation") {
      if (isValidSnsSubscribeUrl(body.SubscribeURL)) {
        const confirmRes = await fetch(body.SubscribeURL, {
          signal: AbortSignal.timeout(8000),
        });
        if (!confirmRes.ok) {
          console.error("SNS subscription confirmation HTTP error:", confirmRes.status);
        }
      }
      return NextResponse.json({ message: "Subscription confirmed" });
    }

    // Handle SNS notification (or direct SES event payload)
    if (body.Type === "Notification" && body.Message) {
      const message: SESMessage =
        typeof body.Message === "string" ? JSON.parse(body.Message) : body.Message;
      await processSESEvent(message);
      return NextResponse.json({ message: "Event processed" });
    }

    if (body.mail?.messageId && (body.eventType || body.notificationType)) {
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
