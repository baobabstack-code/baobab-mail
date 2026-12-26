import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { resolveRequestAuth, cors, denyIfSendingOnlyKey } from "@/lib/middleware";
import { query } from "@/lib/database";
import {
  buildBrandedTemplate,
  normalizeBrandProfile,
  type DomainBrandProfile,
  type TemplateBlueprintKey,
} from "@/lib/brand-templates";
import { extractBrandFromWebsite } from "@/lib/brand-extractor";

export const runtime = "nodejs";

const BLUEPRINT_KEYS = [
  "welcome",
  "verification",
  "password_reset",
  "invoice_receipt",
  "newsletter",
  "reminder",
  "support_reply",
] as const;

const generateSchema = z.object({
  domain_ids: z.array(z.string().uuid()).min(1, "Select at least one domain").max(50),
  categories: z.array(z.enum(BLUEPRINT_KEYS)).min(1, "Select at least one template type"),
  auto_scan_missing: z.boolean().optional().default(true),
  overwrite_existing: z.boolean().optional().default(false),
  status: z.enum(["draft", "published"]).optional().default("published"),
  brand_override: z
    .object({
      brand_name: z.string().max(120).optional(),
      tagline: z.string().max(240).optional(),
      product_description: z.string().max(1000).optional(),
      website_url: z.string().max(255).optional(),
      logo_url: z.string().max(500).optional(),
      primary_color: z.string().max(20).optional(),
      accent_color: z.string().max(20).optional(),
      theme: z.enum(["light", "dark", "minimal", "bold"]).optional(),
      sender_name: z.string().max(120).optional(),
      sender_email: z.string().max(255).optional(),
      support_email: z.string().max(255).optional(),
      footer_text: z.string().max(300).optional(),
    })
    .optional(),
});

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

/**
 * POST /api/templates/generate
 * Generates professional, brand-matched responsive email templates across 1 or more domains in bulk.
 */
export async function POST(request: NextRequest) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 }));
  }
  const sendingKeyDenied = denyIfSendingOnlyKey(auth);
  if (sendingKeyDenied) return sendingKeyDenied;

  try {
    const body = generateSchema.parse(await request.json());

    const domRes = await query(
      `SELECT id, domain, brand_profile
         FROM domains
        WHERE user_id = $1 AND id = ANY($2::uuid[])`,
      [auth.userId, body.domain_ids]
    );

    if (domRes.rows.length === 0) {
      return cors(NextResponse.json({ error: "No matching domains found in your workspace." }, { status: 404 }));
    }

    const created: unknown[] = [];
    const updated: unknown[] = [];
    const skipped: Array<{ domain: string; category: string; reason: string }> = [];
    const domainSummaries: Array<{
      domain_id: string;
      domain: string;
      brand_name: string;
      primary_color: string;
      theme: string;
      scanned: boolean;
      created: number;
      updated: number;
      skipped: number;
    }> = [];

    const isSingleDomain = domRes.rows.length === 1;

    for (const row of domRes.rows as Array<{
      id: string;
      domain: string;
      brand_profile?: Partial<DomainBrandProfile> | null;
    }>) {
      let profileObj: Partial<DomainBrandProfile> = row.brand_profile || {};
      let scanned = false;

      if (isSingleDomain && body.brand_override) {
        profileObj = { ...profileObj, ...body.brand_override };
      } else if (body.auto_scan_missing && !profileObj.scanned_at) {
        const scanResult = await extractBrandFromWebsite(row.domain, profileObj);
        profileObj = scanResult.profile;
        scanned = scanResult.scanned;
      }

      const normalized = normalizeBrandProfile(row.domain, profileObj);

      // Persist updated brand profile on domain
      await query(
        "UPDATE domains SET brand_profile = $1::jsonb, updated_at = NOW() WHERE id = $2 AND user_id = $3",
        [JSON.stringify(normalized), row.id, auth.userId]
      );

      let domCreated = 0;
      let domUpdated = 0;
      let domSkipped = 0;

      for (const category of body.categories as TemplateBlueprintKey[]) {
        const built = buildBrandedTemplate(row.domain, normalized, category);

        const existingRes = await query(
          `SELECT id FROM templates
            WHERE user_id = $1 AND (alias = $2 OR (domain_id = $3 AND category = $4))
            LIMIT 1`,
          [auth.userId, built.alias, row.id, category]
        );

        if (existingRes.rows.length > 0) {
          if (!body.overwrite_existing) {
            domSkipped++;
            skipped.push({ domain: row.domain, category, reason: "Template already exists (enable overwrite to refresh)" });
            continue;
          }
          const existingId = existingRes.rows[0].id;
          const upd = await query(
            `UPDATE templates
                SET name = $1,
                    alias = $2,
                    domain_id = $3,
                    category = $4,
                    subject = $5,
                    from_email = $6,
                    html_content = $7,
                    text_content = $8,
                    variables = $9,
                    status = $10,
                    updated_at = NOW()
              WHERE id = $11 AND user_id = $12
              RETURNING *`,
            [
              built.name,
              built.alias,
              row.id,
              built.category,
              built.subject,
              built.from_email,
              built.html_content,
              built.text_content,
              JSON.stringify(built.variables),
              body.status,
              existingId,
              auth.userId,
            ]
          );
          domUpdated++;
          updated.push({ ...upd.rows[0], domain_name: row.domain, brand_primary_color: normalized.primary_color, variables: built.variables });
        } else {
          const ins = await query(
            `INSERT INTO templates
               (user_id, domain_id, category, name, alias, subject, from_email, html_content, text_content, variables, status)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
             RETURNING *`,
            [
              auth.userId,
              row.id,
              built.category,
              built.name,
              built.alias,
              built.subject,
              built.from_email,
              built.html_content,
              built.text_content,
              JSON.stringify(built.variables),
              body.status,
            ]
          );
          domCreated++;
          created.push({ ...ins.rows[0], domain_name: row.domain, brand_primary_color: normalized.primary_color, variables: built.variables });
        }
      }

      domainSummaries.push({
        domain_id: row.id,
        domain: row.domain,
        brand_name: normalized.brand_name,
        primary_color: normalized.primary_color,
        theme: normalized.theme,
        scanned,
        created: domCreated,
        updated: domUpdated,
        skipped: domSkipped,
      });
    }

    return cors(
      NextResponse.json(
        {
          success: true,
          data: {
            created_count: created.length,
            updated_count: updated.length,
            skipped_count: skipped.length,
            domains: domainSummaries,
            templates: [...created, ...updated],
            skipped,
          },
        },
        { status: 201 }
      )
    );
  } catch (error: unknown) {
    const errObj = error as { issues?: unknown; errors?: unknown; message?: string };
    if ((errObj.issues || errObj.errors)) {
      return cors(NextResponse.json({ error: "Invalid generation request", details: (errObj.issues || errObj.errors) }, { status: 400 }));
    }
    console.error("POST /api/templates/generate error:", error);
    return cors(NextResponse.json({ error: "Failed to generate branded templates" }, { status: 500 }));
  }
}
