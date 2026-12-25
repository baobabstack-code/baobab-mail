import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { resolveRequestAuth, cors, denyIfSendingOnlyKey } from "@/lib/middleware";
import { query } from "@/lib/database";
import { normalizeBrandProfile, type DomainBrandProfile } from "@/lib/brand-templates";

const brandPatchSchema = z.object({
  brand_name: z.string().max(120).optional(),
  tagline: z.string().max(240).optional(),
  product_description: z.string().max(1000).optional(),
  website_url: z.string().max(255).optional(),
  logo_url: z.string().max(500).optional(),
  primary_color: z.string().max(20).optional(),
  accent_color: z.string().max(20).optional(),
  background_color: z.string().max(20).optional(),
  surface_color: z.string().max(20).optional(),
  text_color: z.string().max(20).optional(),
  theme: z.enum(["light", "dark", "minimal", "bold"]).optional(),
  sender_name: z.string().max(120).optional(),
  sender_email: z.string().max(255).optional(),
  support_email: z.string().max(255).optional(),
  footer_text: z.string().max(300).optional(),
});

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

export async function GET(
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

  const res = await query(
    "SELECT id, domain, brand_profile FROM domains WHERE id = $1 AND user_id = $2 LIMIT 1",
    [id, auth.userId]
  );
  if (res.rows.length === 0) {
    return cors(NextResponse.json({ error: "Domain not found" }, { status: 404 }));
  }

  const row = res.rows[0] as { id: string; domain: string; brand_profile?: Partial<DomainBrandProfile> | null };
  const profile = normalizeBrandProfile(row.domain, row.brand_profile);
  return cors(NextResponse.json({ success: true, data: { domain_id: row.id, domain: row.domain, brand_profile: profile } }));
}

export async function PATCH(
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
    const row = res.rows[0] as { id: string; domain: string; brand_profile?: Partial<DomainBrandProfile> | null };
    const patch = brandPatchSchema.parse(await request.json());
    const merged = normalizeBrandProfile(row.domain, { ...(row.brand_profile || {}), ...patch });

    await query("UPDATE domains SET brand_profile = $1::jsonb, updated_at = NOW() WHERE id = $2 AND user_id = $3", [
      JSON.stringify(merged),
      id,
      auth.userId,
    ]);

    return cors(
      NextResponse.json({
        success: true,
        data: { domain_id: row.id, domain: row.domain, brand_profile: merged },
      })
    );
  } catch (error) {
    console.error("PATCH /api/domains/[id]/brand error:", error);
    return cors(NextResponse.json({ error: "Invalid brand profile data" }, { status: 400 }));
  }
}
