import { NextRequest, NextResponse } from "next/server";
import { resolveRequestAuth, cors, denyIfSendingOnlyKey } from "@/lib/middleware";
import { getWorkspaceUsage, PLANS } from "@/lib/plans";

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

export async function GET(request: NextRequest) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 }));
  }
  const sendingKeyDenied = denyIfSendingOnlyKey(auth);
  if (sendingKeyDenied) return sendingKeyDenied;

  try {
    const usage = await getWorkspaceUsage(auth.userId);
    const stripeConfigured = Boolean(
      process.env.STRIPE_SECRET_KEY && (process.env.STRIPE_PRICE_PRO || process.env.STRIPE_PRICE_SCALE)
    );

    return cors(
      NextResponse.json({
        success: true,
        data: {
          usage,
          plans: Object.values(PLANS),
          stripeConfigured,
        },
      })
    );
  } catch (error) {
    console.error("GET /api/billing error:", error);
    return cors(NextResponse.json({ error: "Failed to load billing status" }, { status: 500 }));
  }
}
