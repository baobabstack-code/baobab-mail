import { NextRequest, NextResponse } from "next/server";
import { resolveRequestAuth, cors, denyIfSendingOnlyKey } from "@/lib/middleware";
import { query } from "@/lib/database";

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

export async function GET(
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
    const owned = await query("SELECT id FROM webhooks WHERE id = $1 AND user_id = $2", [id, auth.userId]);
    if (owned.rows.length === 0) {
      return cors(NextResponse.json({ error: "Webhook not found" }, { status: 404 }));
    }

    const result = await query(
      `SELECT * FROM webhook_deliveries
        WHERE webhook_id = $1
        ORDER BY created_at DESC
        LIMIT 50`,
      [id]
    );
    return cors(NextResponse.json({ object: "list", data: result.rows }));
  } catch (error) {
    console.error("GET webhook deliveries error:", error);
    return cors(NextResponse.json({ error: "Failed to load deliveries" }, { status: 500 }));
  }
}
