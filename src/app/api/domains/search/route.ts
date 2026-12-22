import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/database";
import { cors } from "@/lib/middleware";
import { enforceRateLimit } from "@/lib/rate-limit";
import {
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

function sanitizeLabel(raw: string): { sld: string; requestedTld: string | null } {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/.*$/, "")
    .trim();

  const dotIdx = cleaned.indexOf(".");
  if (dotIdx > 0 && dotIdx < cleaned.length - 1) {
    const sld = cleaned.slice(0, dotIdx).replace(/[^a-z0-9-]/g, "");
    const tld = normalizeTld(cleaned.slice(dotIdx).replace(/[^a-z0-9.-]/g, ""));
    return { sld, requestedTld: tld };
  }
  return {
    sld: cleaned.replace(/[^a-z0-9-]/g, ""),
    requestedTld: null,
  };
}

/**
 * GET /api/domains/search?q=example
 * Public endpoint: checks availability across active TLDs in `tld_pricing`
 * via the configured RegistrarProvider (Mock sandbox or DomainNameAPI REST API).
 */
export async function GET(request: NextRequest) {
  const limited = enforceRateLimit(request, { bucket: "public:domain-search", limit: 30, windowMs: 60_000 });
  if (limited) return cors(limited);

  try {
    const q = request.nextUrl.searchParams.get("q") || "";
    const { sld, requestedTld } = sanitizeLabel(q);

    if (requestedTld && isBlockedAdultTld(requestedTld)) {
      return cors(
        NextResponse.json(
          { error: "Adult-content domains are not permitted on Baobab Mail." },
          { status: 400 }
        )
      );
    }

    if (!sld || sld.length < 2 || sld.length > 63 || sld.startsWith("-") || sld.endsWith("-")) {
      return cors(
        NextResponse.json(
          { error: "Enter a valid domain label (2–63 letters, digits, or hyphens)." },
          { status: 400 }
        )
      );
    }

    await Promise.all([
      ensureBlockedAdultTldsPurged(),
      ensureNameComTldCataloguePruned(),
      ensureCompetitiveTldPricingApplied(),
    ]);
    const pricingRes = await query(
      `SELECT id, tld, wholesale_cost, retail_register_price, retail_renew_price, retail_transfer_price,
              currency, min_years, max_years, is_privacy_available, is_active
         FROM tld_pricing
        WHERE is_active = TRUE
        ORDER BY CASE tld
          WHEN '.co.zw' THEN 1
          WHEN '.co.za' THEN 2
          WHEN '.africa' THEN 3
          WHEN '.com' THEN 4
          WHEN '.co.ke' THEN 5
          WHEN '.com.ng' THEN 6
          WHEN '.ng' THEN 7
          WHEN '.co.bw' THEN 8
          WHEN '.io' THEN 9
          WHEN '.co' THEN 10
          WHEN '.dev' THEN 11
          WHEN '.app' THEN 12
          WHEN '.net' THEN 13
          WHEN '.org' THEN 14
          ELSE 50
        END, tld ASC`
    );

    const activeTlds = (pricingRes.rows as Array<{
      id: string;
      tld: string;
      wholesale_cost: string;
      retail_register_price: string;
      retail_renew_price: string;
      retail_transfer_price: string;
      currency: string;
      min_years: number;
      max_years: number;
      is_privacy_available: boolean;
    }>).filter((row) => !isBlockedAdultTld(row.tld));

    if (activeTlds.length === 0) {
      return cors(
        NextResponse.json({
          success: true,
          data: { query: sld, provider: "mock", mode: "mock", results: [] },
        })
      );
    }

    // Prioritize exact requested TLD first if it's in our active pricing catalogue
    const orderedTlds = [...activeTlds].sort((a, b) => {
      if (requestedTld && a.tld === requestedTld) return -1;
      if (requestedTld && b.tld === requestedTld) return 1;
      return 0;
    });

    const pricingByDomain = new Map<string, (typeof activeTlds)[number]>();
    const candidates: string[] = [];
    for (const row of orderedTlds) {
      const full = `${sld}${row.tld}`;
      candidates.push(full);
      pricingByDomain.set(full, row);
    }

    const provider = getRegistrarProvider();
    const availability = await provider.checkAvailability(candidates);
    const availByDomain = new Map(availability.map((a) => [a.domainName.toLowerCase(), a]));

    const results = candidates.map((domainName) => {
      const pricing = pricingByDomain.get(domainName)!;
      const av = availByDomain.get(domainName);
      const baseReg = Number(pricing.retail_register_price);
      const baseRen = Number(pricing.retail_renew_price);
      const baseTrn = Number(pricing.retail_transfer_price);
      const baseWholesale = Number(pricing.wholesale_cost);

      // Apply ~20% retail margin on top of registry quote for premium domains
      const isPremium = Boolean(av?.isPremium);
      const registerPrice =
        isPremium && typeof av?.wholesalePrice === "number"
          ? Math.round(av.wholesalePrice * 1.2 * 100) / 100
          : baseReg;
      const renewPrice =
        isPremium && typeof av?.wholesalePrice === "number"
          ? Math.round(av.wholesalePrice * 1.2 * 100) / 100
          : baseRen;

      return {
        domainName,
        tld: pricing.tld,
        status: av?.status || "UNKNOWN",
        available: Boolean(av?.available),
        isPremium,
        isDocumentRequired: Boolean(av?.isDocumentRequired),
        registerPrice,
        renewPrice,
        transferPrice: baseTrn,
        wholesaleCost: baseWholesale,
        currency: av?.currency || pricing.currency || "USD",
        minYears: pricing.min_years || 1,
        maxYears: isPremium ? 1 : pricing.max_years || 10,
        isPrivacyAvailable: Boolean(pricing.is_privacy_available),
        reason: av?.reason ?? null,
      };
    });

    return cors(
      NextResponse.json({
        success: true,
        data: {
          query: sld,
          requestedTld,
          provider: provider.name,
          mode: provider.mode,
          results,
        },
      })
    );
  } catch (error) {
    console.error("GET /api/domains/search error:", error);
    return cors(
      NextResponse.json(
        { error: error instanceof Error ? error.message : "Failed to search domain availability" },
        { status: 500 }
      )
    );
  }
}
