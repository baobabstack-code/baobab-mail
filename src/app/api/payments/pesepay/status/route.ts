import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/database";
import { resolveRequestAuth, cors, denyIfSendingOnlyKey } from "@/lib/middleware";
import { enforceRateLimit } from "@/lib/rate-limit";
import {
  ensurePesepayTable,
  isPesepayTerminalStatus,
  reconcilePesepayTransaction,
} from "@/lib/pesepay";

export const dynamic = "force-dynamic";

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

export async function GET(request: NextRequest) {
  const limited = enforceRateLimit(request, { bucket: "payments:pesepay:status", limit: 60, windowMs: 5 * 60_000 });
  if (limited) return cors(limited);

  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Authentication required" }, { status: 401 }));
  }
  const sendingKeyDenied = denyIfSendingOnlyKey(auth);
  if (sendingKeyDenied) return sendingKeyDenied;

  const referenceNumber = (request.nextUrl.searchParams.get("referenceNumber") || "").trim();
  if (!referenceNumber) {
    return cors(NextResponse.json({ error: "referenceNumber is required" }, { status: 400 }));
  }

  try {
    await ensurePesepayTable();
    const own = await query(
      "SELECT id FROM pesepay_transactions WHERE reference_number = $1 AND user_id = $2 LIMIT 1",
      [referenceNumber, auth.userId]
    );
    if (own.rows.length === 0) {
      return cors(NextResponse.json({ error: "Transaction not found" }, { status: 404 }));
    }

    const result = await reconcilePesepayTransaction(referenceNumber);
    return cors(
      NextResponse.json({
        success: true,
        data: {
          ...result,
          terminal: isPesepayTerminalStatus(result.status),
        },
      })
    );
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : "Failed to check Pesepay payment status";
    console.error("GET /api/payments/pesepay/status error:", error);
    return cors(NextResponse.json({ error: msg }, { status: 500 }));
  }
}
