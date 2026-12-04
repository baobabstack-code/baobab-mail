import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/database";
import { resolveRequestAuth, cors } from "@/lib/middleware";
import { getRegistrarProvider } from "@/lib/registrar";
import { processPaidOrder } from "@/lib/registrar/provisioning";

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

function verifyStripeSignature(rawBody: string, header: string | null, secret: string): boolean {
  if (!header) return false;
  const parts = Object.fromEntries(
    header.split(",").map((kv) => {
      const [k, ...v] = kv.trim().split("=");
      return [k, v.join("=")];
    })
  );
  const timestamp = parts["t"];
  const sig = parts["v1"];
  if (!timestamp || !sig) return false;

  const expected = crypto
    .createHmac("sha256", secret)
    .update(`${timestamp}.${rawBody}`)
    .digest("hex");

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  return sigBuf.length === expBuf.length && crypto.timingSafeEqual(sigBuf, expBuf);
}

/**
 * POST /api/webhooks/payment
 * Handles payment confirmation & idempotent domain provisioning:
 * 1. Stripe webhooks (`checkout.session.completed`, `payment_intent.succeeded`) verified via `STRIPE_WEBHOOK_SECRET`.
 * 2. Beta sandbox test payment confirmation (when registrar mode is `mock` or `ote` and the
 *    authenticated user owns the pending order). Never allowed in `live` mode without Stripe/webhook signature.
 */
export async function POST(request: NextRequest) {
  try {
    const rawBody = await request.text();
    const stripeSig = request.headers.get("stripe-signature");
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET || process.env.PAYMENT_WEBHOOK_SECRET || "";

    // Path A: Signed Stripe Webhook
    if (stripeSig) {
      if (!webhookSecret || !verifyStripeSignature(rawBody, stripeSig, webhookSecret)) {
        return cors(NextResponse.json({ error: "Invalid webhook signature" }, { status: 400 }));
      }

      const event = JSON.parse(rawBody) as {
        type: string;
        data?: {
          object?: {
            id?: string;
            payment_intent?: string;
            client_reference_id?: string;
            metadata?: { order_id?: string };
          };
        };
      };

      if (event.type === "checkout.session.completed" || event.type === "payment_intent.succeeded") {
        const obj = event.data?.object;
        const orderId = obj?.metadata?.order_id || obj?.client_reference_id;
        if (!orderId) {
          return cors(NextResponse.json({ received: true, skipped: "No order_id in metadata" }));
        }

        const result = await processPaidOrder(orderId, obj?.payment_intent || obj?.id || null);
        return cors(NextResponse.json({ received: true, data: result }));
      }

      return cors(NextResponse.json({ received: true, ignored: event.type }));
    }

    // Path B: Authenticated Beta Sandbox Payment Confirmation (Mock / OTE only)
    const provider = getRegistrarProvider();
    if (provider.mode === "live") {
      return cors(
        NextResponse.json(
          { error: "Live mode requires a verified Stripe payment webhook signature." },
          { status: 403 }
        )
      );
    }

    const auth = await resolveRequestAuth(request);
    if (!auth) {
      return cors(NextResponse.json({ error: "Authentication or webhook signature required" }, { status: 401 }));
    }

    const parsed = JSON.parse(rawBody || "{}") as { orderId?: string };
    const orderId = String(parsed.orderId || "").trim();
    if (!orderId) {
      return cors(NextResponse.json({ error: "orderId is required" }, { status: 400 }));
    }

    const ownership = await query("SELECT id FROM orders WHERE id = $1 AND user_id = $2 LIMIT 1", [
      orderId,
      auth.userId,
    ]);
    if (ownership.rows.length === 0) {
      return cors(NextResponse.json({ error: "Order not found" }, { status: 404 }));
    }

    const result = await processPaidOrder(orderId, `sandbox_pi_${crypto.randomBytes(8).toString("hex")}`);
    return cors(NextResponse.json({ success: true, data: result }));
  } catch (error) {
    console.error("POST /api/webhooks/payment error:", error);
    return cors(
      NextResponse.json(
        { error: error instanceof Error ? error.message : "Payment webhook processing failed" },
        { status: 500 }
      )
    );
  }
}
