import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { cors, denyIfSendingOnlyKey, resolveRequestAuth } from "@/lib/middleware";
import { CampaignDispatchError, evaluateAndCompleteAbTest } from "@/lib/campaigns";

const bodySchema = z.object({
  winner: z.enum(["A", "B"]).optional(),
});

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

/**
 * POST /api/broadcasts/[id]/ab-winner — Pick the winning A/B variant
 * (automatically by configured metric or explicitly via `{ winner: "A" | "B" }`)
 * and send it to all remaining unsent recipients.
 */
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
    let winner: "A" | "B" | undefined;
    try {
      const raw = await request.json();
      const parsed = bodySchema.parse(raw);
      winner = parsed.winner;
    } catch {
      // Optional JSON body — auto-select winning variant
    }

    const result = await evaluateAndCompleteAbTest(id, auth.userId, winner);
    return cors(
      NextResponse.json({
        object: "broadcast",
        id,
        winner: result.winner,
        stats: result.stats,
        sent_count: result.sent_count,
        failed_count: result.failed_count,
        data: result.broadcast,
      })
    );
  } catch (error) {
    if (error instanceof CampaignDispatchError) {
      return cors(NextResponse.json({ error: error.message }, { status: error.status }));
    }
    console.error("POST /api/broadcasts/[id]/ab-winner error:", error);
    return cors(NextResponse.json({ error: "Failed to complete A/B test" }, { status: 500 }));
  }
}
