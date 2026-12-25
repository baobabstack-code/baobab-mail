import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { db, query } from "@/lib/database";
import { resolveRequestAuth, cors, denyIfSendingOnlyKey } from "@/lib/middleware";
import { extractTld, getRegistrarProvider } from "@/lib/registrar";
import { site } from "@/config/site";
import { calculateCheckoutFees, getCheckoutFeeConfig } from "@/lib/checkout-fees";

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

/**
 * POST /api/reseller/domains/[id]/renew
 * Runs `checkRenewability` first (per DNA best practices), then creates a pending renewal order.
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Authentication required" }, { status: 401 }));
  }
  const sendingKeyDenied = denyIfSendingOnlyKey(auth);
  if (sendingKeyDenied) return sendingKeyDenied;

  try {
    const { id } = await context.params;
    const body = await request.json().catch(() => ({}));
    const years = Math.max(1, Math.min(5, Math.floor(Number(body.years) || 1)));

    const domRes = await query(
      "SELECT * FROM registered_domains WHERE id = $1 AND user_id = $2 LIMIT 1",
      [id, auth.userId]
    );
    if (domRes.rows.length === 0) {
      return cors(NextResponse.json({ error: "Domain not found" }, { status: 404 }));
    }
    const domain = domRes.rows[0];
    const provider = getRegistrarProvider();

    // Always dry-run checkRenewability before creating a paid renewal order
    const check = await provider.checkRenewability(domain.domain_name, years);
    if (!check.renewable) {
      return cors(
        NextResponse.json(
          {
            error: check.renewalLock
              ? "This domain has a registry renewal lock."
              : `Domain cannot be renewed for ${years} year(s) (${check.errorCode || "registry restriction"}).`,
            code: check.errorCode,
          },
          { status: 400 }
        )
      );
    }

    const tld = extractTld(domain.domain_name);
    const priceRes = await query("SELECT retail_renew_price FROM tld_pricing WHERE tld = $1 LIMIT 1", [tld]);
    const baseRenew = priceRes.rows[0] ? Number(priceRes.rows[0].retail_renew_price) : 14.99;
    const totalAmount =
      check.isPremium && typeof check.premiumPrice === "number"
        ? Math.round(check.premiumPrice * 1.2 * 100) / 100
        : Math.round(baseRenew * years * 100) / 100;

    const idempotencyKey = `ren-${crypto.randomUUID()}`;
    const providerMode = provider.name === "mock" ? "mock" : `${provider.name}-${provider.mode}`;

    const client = await db.connect();
    let orderRow: Record<string, unknown>;
    try {
      await client.query("BEGIN");
      const ord = await client.query(
        `INSERT INTO orders (user_id, registrant_contact_id, total_amount, currency, payment_status, idempotency_key, provider_mode)
         VALUES ($1, $2, $3, 'USD', 'pending', $4, $5)
         RETURNING *`,
        [auth.userId, domain.registrant_contact_id || null, totalAmount, idempotencyKey, providerMode]
      );
      orderRow = ord.rows[0];
      await client.query(
        `INSERT INTO order_items (order_id, domain_name, action, years, price, provisioning_status)
         VALUES ($1, $2, 'renew', $3, $4, 'queued')`,
        [orderRow.id, domain.domain_name, years, totalAmount]
      );
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }

    const feeBreakdown = calculateCheckoutFees(totalAmount, await getCheckoutFeeConfig());

    // Create Stripe checkout session if Stripe is configured
    let checkoutUrl: string | null = null;
    const stripeKey = process.env.STRIPE_SECRET_KEY;
    if (stripeKey) {
      const origin = (process.env.NEXTAUTH_URL || site.url).replace(/\/$/, "");
      const form = new URLSearchParams();
      form.set("mode", "payment");
      form.set("success_url", `${origin}/dashboard?order=${orderRow.id}&payment=success`);
      form.set("cancel_url", `${origin}/dashboard?order=${orderRow.id}&payment=cancelled`);
      form.set("metadata[order_id]", String(orderRow.id));
      form.set("client_reference_id", String(orderRow.id));
      form.set("line_items[0][price_data][currency]", "usd");
      form.set("line_items[0][price_data][product_data][name]", `Renew ${domain.domain_name} (${years} yr)`);
      form.set("line_items[0][price_data][unit_amount]", String(Math.round(totalAmount * 100)));
      form.set("line_items[0][quantity]", "1");

      let lineIdx = 1;
      if (feeBreakdown.bankFeeUsd > 0) {
        form.set(`line_items[${lineIdx}][price_data][currency]`, "usd");
        form.set(`line_items[${lineIdx}][price_data][product_data][name]`, feeBreakdown.bankFeeLabel);
        form.set(`line_items[${lineIdx}][price_data][unit_amount]`, String(Math.round(feeBreakdown.bankFeeUsd * 100)));
        form.set(`line_items[${lineIdx}][quantity]`, "1");
        lineIdx += 1;
      }

      if (feeBreakdown.taxUsd > 0) {
        form.set(`line_items[${lineIdx}][price_data][currency]`, "usd");
        form.set(`line_items[${lineIdx}][price_data][product_data][name]`, feeBreakdown.taxLabel);
        form.set(`line_items[${lineIdx}][price_data][unit_amount]`, String(Math.round(feeBreakdown.taxUsd * 100)));
        form.set(`line_items[${lineIdx}][quantity]`, "1");
      }

      const stripeRes = await fetch("https://api.stripe.com/v1/checkout/sessions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${stripeKey}`,
          "Content-Type": "application/x-www-form-urlencoded",
          "Idempotency-Key": idempotencyKey,
        },
        body: form.toString(),
      });
      if (stripeRes.ok) {
        const session = (await stripeRes.json()) as { id: string; url?: string };
        checkoutUrl = session.url || null;
        await query("UPDATE orders SET payment_intent_id = $2 WHERE id = $1", [orderRow.id, session.id]);
      }
    }

    return cors(
      NextResponse.json(
        {
          success: true,
          data: {
            order: orderRow,
            feeBreakdown,
            checkoutUrl,
            sandboxCheckoutEnabled: provider.mode !== "live",
            totalAmount,
            years,
          },
        },
        { status: 201 }
      )
    );
  } catch (error) {
    console.error("POST /api/reseller/domains/[id]/renew error:", error);
    return cors(
      NextResponse.json(
        { error: error instanceof Error ? error.message : "Failed to initiate renewal order" },
        { status: 500 }
      )
    );
  }
}
