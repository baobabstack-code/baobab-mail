import { NextRequest, NextResponse } from "next/server";
import { resolveRequestAuth, cors, denyIfSendingOnlyKey } from "@/lib/middleware";
import { query } from "@/lib/database";
import { deliverWebhook } from "@/lib/outbound-webhooks";

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 }));
  }
  const sendingKeyDenied = denyIfSendingOnlyKey(auth);
  if (sendingKeyDenied) return sendingKeyDenied;
  const { id } = await params;

  try {
    const res = await query("SELECT * FROM webhooks WHERE id = $1 AND user_id = $2", [id, auth.userId]);
    if (res.rows.length === 0) {
      return cors(NextResponse.json({ error: "Webhook not found" }, { status: 404 }));
    }
    const webhook = res.rows[0];
    const body = await request.json().catch(() => ({}));
    const eventType = typeof body?.event_type === "string" ? body.event_type : "email.delivered";

    const delivery = await deliverWebhook(webhook, eventType, {
      email_id: "00000000-0000-4000-8000-000000000000",
      from: "noreply@yourdomain.com",
      to: ["delivered@baobabmail.dev"],
      subject: "Test webhook event from Baobab Mail",
      test: true,
    });

    return cors(NextResponse.json({ success: delivery.success, data: delivery }));
  } catch (error) {
    console.error("POST /api/webhooks/[id]/test error:", error);
    return cors(NextResponse.json({ error: "Failed to dispatch test webhook" }, { status: 500 }));
  }
}
