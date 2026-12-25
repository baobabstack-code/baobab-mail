import { NextRequest, NextResponse } from "next/server";
import { resolveRequestAuth, cors, denyIfSendingOnlyKey } from "@/lib/middleware";
import { query } from "@/lib/database";
import { extractBrandFromWebsite } from "@/lib/brand-extractor";
import type { DomainBrandProfile } from "@/lib/brand-templates";

export const runtime = "nodejs";

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

/**
 * POST /api/domains/[id]/brand/extract
 * Scans `https://<domain>` to extract brand name, description, logo, brand colors, and light/dark theme.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 }));
  }
  const sendingKeyDenied = denyIfSendingOnlyKey(auth);
  if (sendingKeyDenied) return sendingKeyDenied;
  const { id } = await params;

  try {
    const res = await query(
      "SELECT id, domain, brand_profile FROM domains WHERE id = $1 AND user_id = $2 LIMIT 1",
      [id, auth.userId]
    );
    if (res.rows.length === 0) {
      return cors(NextResponse.json({ error: "Domain not found" }, { status: 404 }));
    }

    let save = true;
    try {
      const body = await request.json();
      if (body && body.save === false) save = false;
    } catch {
      // Optional JSON body
    }

    const row = res.rows[0] as { id: string; domain: string; brand_profile?: Partial<DomainBrandProfile> | null };
    const { profile, scanned, notes } = await extractBrandFromWebsite(row.domain, row.brand_profile);

    if (save) {
      await query("UPDATE domains SET brand_profile = $1::jsonb, updated_at = NOW() WHERE id = $2 AND user_id = $3", [
        JSON.stringify(profile),
        id,
        auth.userId,
      ]);
    }

    return cors(
      NextResponse.json({
        success: true,
        data: {
          domain_id: row.id,
          domain: row.domain,
          scanned,
          notes,
          brand_profile: profile,
        },
      })
    );
  } catch (error) {
    console.error("POST /api/domains/[id]/brand/extract error:", error);
    return cors(NextResponse.json({ error: "Failed to scan website brand" }, { status: 500 }));
  }
}
