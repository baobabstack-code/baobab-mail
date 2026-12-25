import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { query } from "@/lib/database";
import { resolveRequestAuth, cors, denyIfSendingOnlyKey } from "@/lib/middleware";
import { enforceRateLimit } from "@/lib/rate-limit";
import {
  ensurePesepayTable,
  getPlanUpgradeAmountUsd,
  initiatePesepayTransaction,
  isPesepayConfigured,
  makePesepaySeamlessPayment,
} from "@/lib/pesepay";
import { site } from "@/config/site";
import { getEffectivePlans } from "@/lib/plans";
import { calculateCheckoutFees, getCheckoutFeeConfig } from "@/lib/checkout-fees";
import { getPlatformSettings } from "@/lib/admin-portal";

export const dynamic = "force-dynamic";

const initiateSchema = z.object({
  purpose: z.enum(["plan_upgrade", "domain_order"]),
  plan: z.enum(["pro", "scale"]).optional(),
  orderId: z.string().uuid().optional(),
  mode: z.enum(["embedded", "seamless"]).default("embedded"),
  paymentMethodCode: z.enum(["PZW211", "PZW212", "PZW216"]).optional(),
  phoneNumber: z
    .string()
    .regex(/^[0-9+\s-]{7,18}$/, "Enter a valid mobile number")
    .optional()
    .or(z.literal("")),
});

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

export async function GET() {
  const [fees, settings] = await Promise.all([
    getCheckoutFeeConfig(),
    getPlatformSettings().catch(() => null),
  ]);
  const paused = settings?.pesepay_enabled === false;
  return cors(
    NextResponse.json({
      success: true,
      data: {
        configured: isPesepayConfigured() && !paused,
        paused,
        sandbox: process.env.PESEPAY_SANDBOX === "true",
        fees,
      },
    })
  );
}

export async function POST(request: NextRequest) {
  const limited = enforceRateLimit(request, { bucket: "payments:pesepay:initiate", limit: 15, windowMs: 10 * 60_000 });
  if (limited) return cors(limited);

  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Authentication required" }, { status: 401 }));
  }
  const sendingKeyDenied = denyIfSendingOnlyKey(auth);
  if (sendingKeyDenied) return sendingKeyDenied;

  const settings = await getPlatformSettings().catch(() => null);
  if (settings?.pesepay_enabled === false) {
    return cors(
      NextResponse.json(
        { error: "Online checkout is temporarily paused by platform administration. Please try again shortly." },
        { status: 503 }
      )
    );
  }

  if (!isPesepayConfigured()) {
    return cors(
      NextResponse.json(
        {
          error:
            "Pesepay is not configured yet. Add PESEPAY_INTEGRATION_KEY and PESEPAY_ENCRYPTION_KEY (32 chars) in Vercel environment variables.",
        },
        { status: 503 }
      )
    );
  }

  try {
    const body = initiateSchema.parse(await request.json());
    await ensurePesepayTable();

    const userRes = await query("SELECT email, name FROM users WHERE id = $1 LIMIT 1", [auth.userId]);
    const user = (userRes.rows[0] || {}) as { email?: string; name?: string };

    let subtotal = 0;
    let reasonForPayment = "";
    let targetPlan: string | null = null;
    let orderId: string | null = null;
    let returnPath = "/";

    if (body.purpose === "plan_upgrade") {
      if (!body.plan) {
        return cors(NextResponse.json({ error: "Select a plan (pro or scale) to upgrade." }, { status: 400 }));
      }
      targetPlan = body.plan;
      const effectivePlans = await getEffectivePlans();
      subtotal = effectivePlans[body.plan]?.priceMonthly ?? getPlanUpgradeAmountUsd(body.plan);
      reasonForPayment = `${site.name} ${body.plan === "scale" ? "Scale" : "Pro"} Plan Monthly`;
      returnPath = "/dashboard";
    } else {
      if (!body.orderId) {
        return cors(NextResponse.json({ error: "orderId is required for domain_order payments." }, { status: 400 }));
      }
      const orderRes = await query(
        "SELECT id, total_amount, payment_status FROM orders WHERE id = $1 AND user_id = $2 LIMIT 1",
        [body.orderId, auth.userId]
      );
      if (orderRes.rows.length === 0) {
        return cors(NextResponse.json({ error: "Domain order not found." }, { status: 404 }));
      }
      const ord = orderRes.rows[0] as { id: string; total_amount: string; payment_status: string };
      if (ord.payment_status === "paid") {
        return cors(NextResponse.json({ error: "This order is already paid." }, { status: 409 }));
      }
      orderId = ord.id;
      // orders.total_amount always stores the domain items subtotal; fees are applied once here.
      subtotal = Number(ord.total_amount);
      reasonForPayment = `${site.name} Domain Order ${ord.id.slice(0, 8)}`;
      returnPath = "/domains";
    }

    if (!Number.isFinite(subtotal) || subtotal <= 0) {
      return cors(NextResponse.json({ error: "Invalid payment amount." }, { status: 400 }));
    }

    const feeConfig = await getCheckoutFeeConfig();
    const feeBreakdown = calculateCheckoutFees(subtotal, feeConfig);
    const amount = feeBreakdown.totalBeforeGatewayUsd;

    const baseUrl = (process.env.NEXTAUTH_URL || request.nextUrl.origin || site.url).replace(/\/$/, "");
    const resultUrl = `${baseUrl}/api/webhooks/pesepay`;
    const returnUrl = `${baseUrl}${returnPath}`;
    const merchantReference = `BM-${Date.now()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

    if (body.mode === "seamless") {
      const methodCode = (body.paymentMethodCode || "PZW211").trim().toUpperCase();
      const phone = (body.phoneNumber || "").trim();
      const requiredFields: Record<string, string> = {};
      if (methodCode === "PZW211" || methodCode === "PZW201" || methodCode === "PZW216" || methodCode === "PZW217") {
        if (!phone) {
          return cors(NextResponse.json({ error: "Enter your mobile money phone number (e.g. 0771234567)." }, { status: 400 }));
        }
        requiredFields.customerPhoneNumber = phone;
      }

      const tx = await makePesepaySeamlessPayment({
        amount,
        currencyCode: "USD",
        reasonForPayment,
        resultUrl,
        returnUrl,
        merchantReference,
        paymentMethodCode: methodCode,
        customer: {
          email: user.email || "customer@baobabmail.dev",
          phoneNumber: phone || undefined,
          name: user.name || undefined,
        },
        paymentMethodRequiredFields: requiredFields,
      });

      await query(
        `INSERT INTO pesepay_transactions
          (reference_number, merchant_reference, user_id, purpose, target_plan, order_id, amount, subtotal_amount, bank_fee_amount, tax_amount, bank_fee_label, tax_label, currency, payment_mode, payment_method_code, status, poll_url)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'USD','seamless',$13,$14,$15)`,
        [
          tx.referenceNumber,
          merchantReference,
          auth.userId,
          body.purpose,
          targetPlan,
          orderId,
          amount,
          feeBreakdown.subtotalUsd,
          feeBreakdown.bankFeeUsd,
          feeBreakdown.taxUsd,
          feeBreakdown.bankFeeLabel,
          feeBreakdown.taxLabel,
          methodCode,
          tx.transactionStatus || "PROCESSING",
          tx.pollUrl || null,
        ]
      );

      return cors(
        NextResponse.json({
          success: true,
          data: {
            mode: "seamless",
            referenceNumber: tx.referenceNumber,
            transactionStatus: tx.transactionStatus,
            description: tx.transactionStatusDescription || "Approve the prompt on your phone to complete payment.",
            amount,
            currency: "USD",
            feeBreakdown,
          },
        })
      );
    }

    // Default: Embedded Checkout Elements (supports Cards, EcoCash, InnBucks, O'mari, Zimswitch in-app)
    const init = await initiatePesepayTransaction({
      amount,
      currencyCode: "USD",
      reasonForPayment,
      resultUrl,
      returnUrl,
      merchantReference,
    });

    await query(
      `INSERT INTO pesepay_transactions
        (reference_number, merchant_reference, user_id, purpose, target_plan, order_id, amount, subtotal_amount, bank_fee_amount, tax_amount, bank_fee_label, tax_label, currency, payment_mode, status, poll_url, redirect_url)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'USD','embedded','INITIATED',$13,$14)`,
      [
        init.referenceNumber,
        merchantReference,
        auth.userId,
        body.purpose,
        targetPlan,
        orderId,
        amount,
        feeBreakdown.subtotalUsd,
        feeBreakdown.bankFeeUsd,
        feeBreakdown.taxUsd,
        feeBreakdown.bankFeeLabel,
        feeBreakdown.taxLabel,
        init.pollUrl || null,
        init.redirectUrl || null,
      ]
    );

    return cors(
      NextResponse.json({
        success: true,
        data: {
          mode: "embedded",
          referenceNumber: init.referenceNumber,
          redirectUrl: init.redirectUrl,
          amount,
          currency: "USD",
          sandbox: process.env.PESEPAY_SANDBOX === "true",
          feeBreakdown,
        },
      })
    );
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : "Failed to initiate Pesepay payment";
    console.error("POST /api/payments/pesepay/initiate error:", error);
    return cors(NextResponse.json({ error: msg }, { status: 400 }));
  }
}
