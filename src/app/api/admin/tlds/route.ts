import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/database";
import { cors } from "@/lib/middleware";
import { recordAdminAudit, requireAdminActor } from "@/lib/admin-portal";
import {
  MAX_SYNC_WHOLESALE_USD,
  NAMECOM_UNSUPPORTED_TLDS,
  OVERPRICED_NICHE_TLDS,
  computeCompetitiveRetailPrice,
  ensureBlockedAdultTldsPurged,
  ensureCompetitiveTldPricingApplied,
  ensureNameComTldCataloguePruned,
  getRegistrarProvider,
  isBlockedAdultTld,
  normalizeTld,
} from "@/lib/registrar";

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

export async function GET(request: NextRequest) {
  const actor = await requireAdminActor(request, "tlds:manage");
  if (!actor) {
    return cors(NextResponse.json({ error: "Admin access required (tlds:manage)" }, { status: 403 }));
  }

  try {
    await Promise.all([
      ensureBlockedAdultTldsPurged(),
      ensureNameComTldCataloguePruned(),
      ensureCompetitiveTldPricingApplied(),
    ]);
    const [tldsRes, ordersRes] = await Promise.all([
      query("SELECT * FROM tld_pricing ORDER BY is_active DESC, tld ASC"),
      query(
        `SELECT o.id, o.total_amount, o.currency, o.payment_status, o.provider_mode, o.refund_flagged, o.created_at,
                u.email AS user_email,
                COALESCE(
                  json_agg(
                    json_build_object(
                      'domain_name', oi.domain_name,
                      'action', oi.action,
                      'years', oi.years,
                      'price', oi.price,
                      'provisioning_status', oi.provisioning_status,
                      'error_code', oi.error_code,
                      'error_message', oi.error_message
                    ) ORDER BY oi.created_at ASC
                  ) FILTER (WHERE oi.id IS NOT NULL),
                  '[]'::json
                ) AS items
           FROM orders o
           JOIN users u ON o.user_id = u.id
           LEFT JOIN order_items oi ON oi.order_id = o.id
          GROUP BY o.id, u.email
          ORDER BY o.created_at DESC
          LIMIT 30`
      ),
    ]);

    const provider = getRegistrarProvider();
    return cors(
      NextResponse.json({
        success: true,
        data: {
          provider: provider.name,
          mode: provider.mode,
          canSyncCatalogue: typeof provider.fetchTldCatalogue === "function",
          tlds: (tldsRes.rows as Array<{ tld: string }>).filter((row) => !isBlockedAdultTld(row.tld)),
          recentOrders: ordersRes.rows,
        },
      })
    );
  } catch (error) {
    console.error("GET /api/admin/tlds error:", error);
    return cors(NextResponse.json({ error: "Failed to load admin pricing data" }, { status: 500 }));
  }
}

export async function POST(request: NextRequest) {
  const actor = await requireAdminActor(request, "tlds:manage");
  if (!actor) {
    return cors(NextResponse.json({ error: "Admin access required (tlds:manage)" }, { status: 403 }));
  }

  try {
    const body = await request.json();

    // Optional action: sync wholesale costs from configured live registrar catalogue
    if (body.action === "sync_catalogue") {
      const provider = getRegistrarProvider();
      if (!provider.fetchTldCatalogue) {
        return cors(
          NextResponse.json(
            { error: "TLD catalogue sync requires live registrar credentials (Name.com or DomainNameAPI)." },
            { status: 400 }
          )
        );
      }

      const marginOpts = {
        percent: typeof body.percent === "number" ? body.percent : undefined,
        minMarginUsd: typeof body.minMarginUsd === "number" ? body.minMarginUsd : undefined,
        maxMarginUsd: typeof body.maxMarginUsd === "number" ? body.maxMarginUsd : undefined,
      };
      const catalogue = await provider.fetchTldCatalogue(body.filterText ? String(body.filterText) : undefined);
      let synced = 0;

      for (const item of catalogue.slice(0, 50)) {
        const normalizedTld = normalizeTld(item.tld);
        if (isBlockedAdultTld(normalizedTld)) continue;
        if (OVERPRICED_NICHE_TLDS.has(normalizedTld)) continue;
        if (provider.name === "namecom" && NAMECOM_UNSUPPORTED_TLDS.has(normalizedTld)) continue;
        if (
          typeof item.wholesaleRegister !== "number" ||
          item.wholesaleRegister <= 0 ||
          item.wholesaleRegister > MAX_SYNC_WHOLESALE_USD
        ) {
          continue;
        }
        const reg = computeCompetitiveRetailPrice(item.wholesaleRegister, marginOpts);
        const ren = computeCompetitiveRetailPrice(item.wholesaleRenew ?? item.wholesaleRegister, marginOpts);
        const trn = computeCompetitiveRetailPrice(item.wholesaleTransfer ?? item.wholesaleRegister, marginOpts);

        await query(
          `INSERT INTO tld_pricing
             (tld, wholesale_cost, retail_register_price, retail_renew_price, retail_transfer_price, currency, min_years, max_years, is_privacy_available, is_active)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, TRUE)
           ON CONFLICT (tld) DO UPDATE SET
             wholesale_cost = EXCLUDED.wholesale_cost,
             retail_register_price = EXCLUDED.retail_register_price,
             retail_renew_price = EXCLUDED.retail_renew_price,
             retail_transfer_price = EXCLUDED.retail_transfer_price,
             min_years = EXCLUDED.min_years,
             max_years = EXCLUDED.max_years,
             is_privacy_available = EXCLUDED.is_privacy_available,
             updated_at = NOW()`,
          [
            item.tld,
            item.wholesaleRegister,
            reg,
            ren,
            trn,
            item.currency || "USD",
            item.minYears,
            item.maxYears,
            item.isPrivacyAvailable,
          ]
        );
        synced++;
      }

      await recordAdminAudit({
        actorUserId: actor.userId,
        actorEmail: actor.email,
        action: "tld.catalogue_synced",
        targetType: "tld_pricing",
        metadata: { synced, provider: provider.name },
      });

      return cors(NextResponse.json({ success: true, synced }));
    }

    const tld = normalizeTld(String(body.tld || ""));
    if (!/^\.[a-z0-9-]+(\.[a-z0-9-]+)?$/.test(tld)) {
      return cors(NextResponse.json({ error: "Enter a valid TLD such as .com or .co.zw" }, { status: 400 }));
    }
    if (isBlockedAdultTld(tld)) {
      return cors(NextResponse.json({ error: "Adult-content TLDs are permanently blocked." }, { status: 400 }));
    }

    const wholesale_cost = Number(body.wholesale_cost);
    const retail_register_price = Number(body.retail_register_price);
    const retail_renew_price = Number(body.retail_renew_price);
    const retail_transfer_price = Number(body.retail_transfer_price ?? retail_register_price);

    if (
      [wholesale_cost, retail_register_price, retail_renew_price, retail_transfer_price].some(
        (n) => Number.isNaN(n) || n < 0
      )
    ) {
      return cors(NextResponse.json({ error: "All pricing fields must be valid non-negative numbers." }, { status: 400 }));
    }

    const ins = await query(
      `INSERT INTO tld_pricing
         (tld, wholesale_cost, retail_register_price, retail_renew_price, retail_transfer_price, is_privacy_available, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (tld) DO UPDATE SET
         wholesale_cost = EXCLUDED.wholesale_cost,
         retail_register_price = EXCLUDED.retail_register_price,
         retail_renew_price = EXCLUDED.retail_renew_price,
         retail_transfer_price = EXCLUDED.retail_transfer_price,
         is_privacy_available = EXCLUDED.is_privacy_available,
         is_active = EXCLUDED.is_active,
         updated_at = NOW()
       RETURNING *`,
      [
        tld,
        wholesale_cost,
        retail_register_price,
        retail_renew_price,
        retail_transfer_price,
        body.is_privacy_available !== false,
        body.is_active !== false,
      ]
    );

    await recordAdminAudit({
      actorUserId: actor.userId,
      actorEmail: actor.email,
      action: "tld.upserted",
      targetType: "tld_pricing",
      targetId: ins.rows[0]?.id,
      metadata: { tld, wholesale_cost, retail_register_price, retail_renew_price },
    });

    return cors(NextResponse.json({ success: true, data: { tld: ins.rows[0] } }, { status: 201 }));
  } catch (error) {
    console.error("POST /api/admin/tlds error:", error);
    return cors(NextResponse.json({ error: "Failed to save TLD pricing" }, { status: 500 }));
  }
}
