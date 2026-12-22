import { NextResponse } from "next/server";
import { query } from "@/lib/database";
import { cors } from "@/lib/middleware";
import { isAfricanTld } from "@/lib/registrar/african-tlds";
import {
  ensureBlockedAdultTldsPurged,
  ensureCompetitiveTldPricingApplied,
  ensureNameComTldCataloguePruned,
  getRegistrarProvider,
  isBlockedAdultTld,
} from "@/lib/registrar";

export const dynamic = "force-dynamic";

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

/**
 * GET /api/domains/tlds
 * Public endpoint returning active TLDs and live retail prices directly from PostgreSQL `tld_pricing`.
 */
export async function GET() {
  try {
    await Promise.all([
      ensureBlockedAdultTldsPurged(),
      ensureNameComTldCataloguePruned(),
      ensureCompetitiveTldPricingApplied(),
    ]);
    const res = await query(
      `SELECT tld, retail_register_price, retail_renew_price, retail_transfer_price,
              currency, min_years, max_years, is_privacy_available
         FROM tld_pricing
        WHERE is_active = TRUE
        ORDER BY CASE tld
          WHEN '.co.zw' THEN 1
          WHEN '.co.za' THEN 2
          WHEN '.africa' THEN 3
          WHEN '.com' THEN 4
          WHEN '.co.ke' THEN 5
          WHEN '.com.ng' THEN 6
          WHEN '.co.bw' THEN 7
          WHEN '.io' THEN 8
          WHEN '.dev' THEN 9
          ELSE 50
        END, tld ASC`
    );

    const tlds = (res.rows as Array<{
      tld: string;
      retail_register_price: string;
      retail_renew_price: string;
      retail_transfer_price: string;
      currency: string;
      min_years: number;
      max_years: number;
      is_privacy_available: boolean;
    }>)
      .filter((r) => !isBlockedAdultTld(r.tld))
      .map((r) => ({
        tld: r.tld,
        retail_register_price: Number(r.retail_register_price),
        retail_renew_price: Number(r.retail_renew_price),
        retail_transfer_price: Number(r.retail_transfer_price),
        currency: r.currency || "USD",
        min_years: Number(r.min_years || 1),
        max_years: Number(r.max_years || 10),
        is_privacy_available: Boolean(r.is_privacy_available),
        is_african: isAfricanTld(r.tld),
      }));

    const registrar = getRegistrarProvider();

    return cors(
      NextResponse.json({
        success: true,
        data: {
          tlds,
          provider: {
            provider: registrar.name,
            mode: registrar.mode,
          },
        },
      })
    );
  } catch (error) {
    console.error("Failed to load active TLDs:", error);
    return cors(NextResponse.json({ error: "Failed to load active TLDs" }, { status: 500 }));
  }
}
