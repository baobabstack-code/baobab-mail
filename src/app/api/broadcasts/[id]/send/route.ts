import { NextRequest, NextResponse } from "next/server";
import { resolveRequestAuth, cors, denyIfSendingOnlyKey } from "@/lib/middleware";
import { CampaignDispatchError, dispatchCampaign } from "@/lib/campaigns";

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

/** POST /api/broadcasts/:id/send — Dispatch a campaign to all subscribed contacts in its audience */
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
    const result = await dispatchCampaign(id, auth.userId);
    return cors(
      NextResponse.json({
        object: "broadcast",
        id,
        data: result.broadcast,
        sent_count: result.sent_count,
        failed_count: result.failed_count,
      })
    );
  } catch (error) {
    if (error instanceof CampaignDispatchError) {
      return cors(NextResponse.json({ error: error.message }, { status: error.status }));
    }
    console.error("POST /api/broadcasts/[id]/send error:", error);
    return cors(NextResponse.json({ error: "Failed to send campaign" }, { status: 500 }));
  }
}
