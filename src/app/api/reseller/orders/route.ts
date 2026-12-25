import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { db, query } from "@/lib/database";
import { resolveRequestAuth, cors, denyIfSendingOnlyKey } from "@/lib/middleware";
import { extractTld, getRegistrarProvider, isBlockedAdultTld } from "@/lib/registrar";
import { site } from "@/config/site";
import { calculateCheckoutFees, getCheckoutFeeConfig } from "@/lib/checkout-fees";

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

export async function GET(request: NextRequest) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Authentication required" }, { status: 401 }));
  }
  const sendingKeyDenied = denyIfSendingOnlyKey(auth);
  if (sendingKeyDenied) return sendingKeyDenied;

  try {
    const ordersRes = await query(
      `SELECT o.*,
              COALESCE(
                json_agg(
                  json_build_object(
                    'id', oi.id,
                    'domain_name', oi.domain_name,
                    'action', oi.action,
                    'years', oi.years,
                    'price', oi.price,
                    'provisioning_status', oi.provisioning_status,
                    'registrar_domain_id', oi.registrar_domain_id,
                    'correlation_id', oi.correlation_id,
                    'error_code', oi.error_code,
                    'error_message', oi.error_message
                  ) ORDER BY oi.created_at ASC
                ) FILTER (WHERE oi.id IS NOT NULL),
                '[]'::json
              ) AS items
         FROM orders o
         LEFT JOIN order_items oi ON oi.order_id = o.id
        WHERE o.user_id = $1
        GROUP BY o.id
        ORDER BY o.created_at DESC
        LIMIT 50`,
      [auth.userId]
    );

    return cors(NextResponse.json({ success: true, data: { orders: ordersRes.rows } }));
  } catch (error) {
    console.error("GET /api/reseller/orders error:", error);
    return cors(NextResponse.json({ error: "Failed to load orders" }, { status: 500 }));
  }
}

interface CartInputItem {
  domainName: string;
  action?: "register" | "renew" | "transfer";
  years?: number;
}

/**
 * POST /api/reseller/orders
 * Creates a `pending` order with server-computed pricing from `tld_pricing`,
 * and starts Stripe Checkout if configured (or returns sandbox payment checkout info).
 */
export async function POST(request: NextRequest) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Authentication required" }, { status: 401 }));
  }
  const sendingKeyDenied = denyIfSendingOnlyKey(auth);
  if (sendingKeyDenied) return sendingKeyDenied;

  try {
    const body = await request.json();
    const rawItems: CartInputItem[] = Array.isArray(body.items) ? body.items : [];
    const registrantContactId: string | null = body.registrantContactId ? String(body.registrantContactId) : null;

    if (rawItems.length === 0 || rawItems.length > 20) {
      return cors(
        NextResponse.json({ error: "Provide between 1 and 20 domains in your order." }, { status: 400 })
      );
    }

    if (rawItems.some((it) => isBlockedAdultTld(String(it.domainName || "")))) {
      return cors(
        NextResponse.json(
          { error: "Adult-content domains are not permitted on Baobab Mail." },
          { status: 400 }
        )
      );
    }

    // Verify registrant contact belongs to user if registering new domains
    const needsContact = rawItems.some((it) => (it.action || "register") === "register");
    if (needsContact) {
      if (!registrantContactId) {
        return cors(
          NextResponse.json(
            { error: "ICANN registrant contact details are required before checkout." },
            { status: 400 }
          )
        );
      }
      const cCheck = await query(
        "SELECT id FROM registrant_contacts WHERE id = $1 AND user_id = $2 LIMIT 1",
        [registrantContactId, auth.userId]
      );
      if (cCheck.rows.length === 0) {
        return cors(NextResponse.json({ error: "Registrant contact not found." }, { status: 404 }));
      }
    }

    // Load active pricing table for authoritative server-side price calculation
    const pricingRes = await query("SELECT * FROM tld_pricing WHERE is_active = TRUE");
    const pricingMap = new Map(
      pricingRes.rows.map((r: { tld: string }) => [r.tld.toLowerCase(), r as Record<string, unknown>])
    );

    const provider = getRegistrarProvider();
    const resolvedItems: Array<{
      domainName: string;
      action: "register" | "renew" | "transfer";
      years: number;
      price: number;
    }> = [];

    for (const raw of rawItems) {
      const domainName = String(raw.domainName || "").trim().toLowerCase();
      const action: "register" | "renew" | "transfer" =
        raw.action === "renew" || raw.action === "transfer" ? raw.action : "register";
      const tld = extractTld(domainName);
      const pricing = pricingMap.get(tld);

      if (!pricing) {
        return cors(
          NextResponse.json({ error: `Unsupported or inactive extension for ${domainName}` }, { status: 400 })
        );
      }

      const minYears = Math.max(1, Number(pricing.min_years) || 1);
      const maxYears = Math.max(minYears, Math.min(10, Number(pricing.max_years) || 10));
      const years = Math.max(minYears, Math.min(maxYears, Math.floor(Number(raw.years) || minYears)));

      const regYear1 = Number(pricing.retail_register_price);
      const renewYear = Number(pricing.retail_renew_price);
      const transferYear = Number(pricing.retail_transfer_price);

      let unitTotal = regYear1;
      if (action === "register") {
        unitTotal = years === 1 ? regYear1 : regYear1 + renewYear * (years - 1);
      } else if (action === "renew") {
        unitTotal = renewYear * years;
      } else {
        unitTotal = transferYear * years;
      }

      resolvedItems.push({
        domainName,
        action,
        years,
        price: Math.round(unitTotal * 100) / 100,
      });
    }

    const totalAmount =
      Math.round(resolvedItems.reduce((sum, it) => sum + it.price, 0) * 100) / 100;
    const idempotencyKey = `ord-${crypto.randomUUID()}`;
    const providerMode = provider.name === "mock" ? "mock" : `${provider.name}-${provider.mode}`;

    const client = await db.connect();
    let orderRow: Record<string, unknown>;
    try {
      await client.query("BEGIN");
      const ordIns = await client.query(
        `INSERT INTO orders (user_id, registrant_contact_id, total_amount, currency, payment_status, idempotency_key, provider_mode)
         VALUES ($1, $2, $3, 'USD', 'pending', $4, $5)
         RETURNING *`,
        [auth.userId, registrantContactId, totalAmount, idempotencyKey, providerMode]
      );
      orderRow = ordIns.rows[0];

      for (const item of resolvedItems) {
        await client.query(
          `INSERT INTO order_items (order_id, domain_name, action, years, price, provisioning_status)
           VALUES ($1, $2, $3, $4, $5, 'queued')`,
          [orderRow.id, item.domainName, item.action, item.years, item.price]
        );
      }
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }

    const feeBreakdown = calculateCheckoutFees(totalAmount, await getCheckoutFeeConfig());

    // Optionally create a Stripe Checkout Session if STRIPE_SECRET_KEY is configured
    let checkoutUrl: string | null = null;
    const stripeKey = process.env.STRIPE_SECRET_KEY;
    if (stripeKey) {
      const origin = (process.env.NEXTAUTH_URL || site.url).replace(/\/$/, "");
      const form = new URLSearchParams();
      form.set("mode", "payment");
      form.set("success_url", `${origin}/dashboard?order=${orderRow.id}&payment=success`);
      form.set("cancel_url", `${origin}/domains?order=${orderRow.id}&payment=cancelled`);
      form.set("metadata[order_id]", String(orderRow.id));
      form.set("metadata[user_id]", auth.userId);
      form.set("client_reference_id", String(orderRow.id));

      let lineIdx = 0;
      resolvedItems.forEach((item) => {
        form.set(`line_items[${lineIdx}][price_data][currency]`, "usd");
        form.set(
          `line_items[${lineIdx}][price_data][product_data][name]`,
          `${item.action === "renew" ? "Renew" : "Register"} ${item.domainName} (${item.years} yr)`
        );
        form.set(`line_items[${lineIdx}][price_data][unit_amount]`, String(Math.round(item.price * 100)));
        form.set(`line_items[${lineIdx}][quantity]`, "1");
        lineIdx += 1;
      });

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
      } else {
        console.error("Stripe checkout creation failed:", await stripeRes.text());
      }
    }

    return cors(
      NextResponse.json(
        {
          success: true,
          data: {
            order: orderRow,
            items: resolvedItems,
            feeBreakdown,
            checkoutUrl,
            sandboxCheckoutEnabled: provider.mode !== "live",
            providerMode,
          },
        },
        { status: 201 }
      )
    );
  } catch (error) {
    console.error("POST /api/reseller/orders error:", error);
    return cors(
      NextResponse.json(
        { error: error instanceof Error ? error.message : "Failed to create order" },
        { status: 500 }
      )
    );
  }
}
