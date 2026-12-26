import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { z } from "zod";
import { resolveRequestAuth, cors, denyIfSendingOnlyKey } from "@/lib/middleware";
import { query } from "@/lib/database";
import { PLANS } from "@/lib/plans";
import { site } from "@/config/site";

const checkoutSchema = z.object({
  plan: z.enum(["pro", "scale"]),
});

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
    const { plan } = checkoutSchema.parse(await request.json());
    const secretKey = process.env.STRIPE_SECRET_KEY;
    const priceEnv = PLANS[plan].stripePriceEnv;
    const priceId = priceEnv ? process.env[priceEnv] : undefined;

    if (!secretKey || !priceId) {
      return cors(
        NextResponse.json(
          {
            error: "Online billing checkout is being activated. Contact sales to upgrade immediately.",
            contactUrl: site.contactUrl,
          },
          { status: 503 }
        )
      );
    }

    const stripe = new Stripe(secretKey);
    const userRes = await query("SELECT email, stripe_customer_id FROM users WHERE id = $1 LIMIT 1", [
      auth.userId,
    ]);
    const userRow = userRes.rows[0];
    if (!userRow) {
      return cors(NextResponse.json({ error: "User not found" }, { status: 404 }));
    }

    let customerId: string | undefined = userRow.stripe_customer_id || undefined;
    if (!customerId) {
      const customer = await stripe.customers.create({
        email: userRow.email,
        metadata: { userId: auth.userId },
      });
      customerId = customer.id;
      await query("UPDATE users SET stripe_customer_id = $1 WHERE id = $2", [customerId, auth.userId]);
    }

    const origin = (process.env.NEXTAUTH_URL || site.url).replace(/\/$/, "");
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${origin}/?billing=success`,
      cancel_url: `${origin}/?billing=cancelled`,
      metadata: { userId: auth.userId, plan },
      subscription_data: {
        metadata: { userId: auth.userId, plan },
      },
    });

    return cors(NextResponse.json({ success: true, data: { url: session.url } }));
  } catch (error: unknown) {
    const err = error as { issues?: unknown; errors?: unknown; message?: string };
    if ((err.issues || err.errors)) {
      return cors(NextResponse.json({ error: "Invalid plan selected" }, { status: 400 }));
    }
    console.error("POST /api/billing/checkout error:", error);
    return cors(NextResponse.json({ error: err.message || "Checkout failed" }, { status: 500 }));
  }
}
