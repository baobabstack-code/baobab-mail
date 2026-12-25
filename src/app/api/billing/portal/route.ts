import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { resolveRequestAuth, cors, denyIfSendingOnlyKey } from "@/lib/middleware";
import { query } from "@/lib/database";
import { site } from "@/config/site";

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

export async function POST(request: NextRequest) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 }));
  }
  const sendingKeyDenied = denyIfSendingOnlyKey(auth);
  if (sendingKeyDenied) return sendingKeyDenied;

  try {
    const secretKey = process.env.STRIPE_SECRET_KEY;
    if (!secretKey) {
      return cors(NextResponse.json({ error: "Billing portal is not configured yet." }, { status: 503 }));
    }

    const userRes = await query("SELECT stripe_customer_id FROM users WHERE id = $1 LIMIT 1", [auth.userId]);
    const customerId = userRes.rows[0]?.stripe_customer_id;
    if (!customerId) {
      return cors(NextResponse.json({ error: "No active subscription found." }, { status: 400 }));
    }

    const stripe = new Stripe(secretKey);
    const origin = (process.env.NEXTAUTH_URL || site.url).replace(/\/$/, "");
    const portal = await stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: `${origin}/`,
    });

    return cors(NextResponse.json({ success: true, data: { url: portal.url } }));
  } catch (error: unknown) {
    console.error("POST /api/billing/portal error:", error);
    return cors(
      NextResponse.json(
        { error: error instanceof Error ? error.message : "Failed to open billing portal" },
        { status: 500 }
      )
    );
  }
}
