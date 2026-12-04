import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { query } from "@/lib/database";
import { normalizePlanTier } from "@/lib/plans";

export async function POST(request: NextRequest) {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secretKey || !webhookSecret) {
    return NextResponse.json({ error: "Stripe webhook not configured" }, { status: 503 });
  }

  const sig = request.headers.get("stripe-signature");
  if (!sig) {
    return NextResponse.json({ error: "Missing stripe-signature header" }, { status: 400 });
  }

  try {
    const rawBody = await request.text();
    const stripe = new Stripe(secretKey);
    const event = stripe.webhooks.constructEvent(rawBody, sig, webhookSecret);

    if (event.type === "checkout.session.completed") {
      const session = event.data.object as Stripe.Checkout.Session;
      const userId = session.metadata?.userId;
      const plan = normalizePlanTier(session.metadata?.plan);
      if (userId) {
        await query(
          `UPDATE users
              SET plan = $1,
                  stripe_customer_id = COALESCE($2, stripe_customer_id),
                  stripe_subscription_id = COALESCE($3, stripe_subscription_id),
                  subscription_status = 'active',
                  updated_at = NOW()
            WHERE id = $4`,
          [
            plan,
            typeof session.customer === "string" ? session.customer : null,
            typeof session.subscription === "string" ? session.subscription : null,
            userId,
          ]
        );
      }
    } else if (event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") {
      const sub = event.data.object as Stripe.Subscription;
      const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer?.id;
      const isCancelled = event.type === "customer.subscription.deleted" || sub.status === "canceled";
      const plan = isCancelled ? "free" : normalizePlanTier(sub.metadata?.plan);
      const periodEndUnix = (sub as unknown as { current_period_end?: number }).current_period_end;
      const periodEnd = periodEndUnix ? new Date(periodEndUnix * 1000).toISOString() : null;

      if (customerId) {
        await query(
          `UPDATE users
              SET plan = $1,
                  stripe_subscription_id = $2,
                  subscription_status = $3,
                  current_period_end = $4,
                  updated_at = NOW()
            WHERE stripe_customer_id = $5`,
          [plan, sub.id, sub.status, periodEnd, customerId]
        );
      }
    }

    return NextResponse.json({ received: true });
  } catch (error) {
    console.error("Stripe webhook error:", error);
    return NextResponse.json({ error: "Invalid Stripe webhook signature" }, { status: 400 });
  }
}
