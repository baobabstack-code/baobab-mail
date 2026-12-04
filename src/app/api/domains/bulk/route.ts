import { NextRequest, NextResponse } from "next/server";
import { resolveRequestAuth, cors } from "@/lib/middleware";
import { addDomain, getUserDomains } from "@/lib/domains";
import { ensureDefaultInboxForDomain } from "@/lib/inboxes";
import { assertCanAddDomain, QuotaExceededError } from "@/lib/plans";
import { query } from "@/lib/database";
import { parseCsvObjects } from "@/lib/bulk-csv";
import { normalizeBrandProfile, type BrandTheme } from "@/lib/brand-templates";

interface BulkDomainEntry {
  domain: string;
  brand_name?: string;
  product_description?: string;
  primary_color?: string;
  accent_color?: string;
  theme?: BrandTheme;
}

function cleanHostname(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/.*$/, "")
    .trim();
}

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

/**
 * POST /api/domains/bulk
 * Bulk imports up to 50 domains from a JSON array, CSV string, or newline-separated text.
 * Provisions SES identity, DKIM, SNS event tracking, Catch-All inbox, and optional Brand Kit for each domain.
 */
export async function POST(request: NextRequest) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 }));
  }

  if (
    auth.apiKey &&
    auth.apiKey.permission_level === "sending_access" &&
    !auth.apiKey.permissions.includes("full_access")
  ) {
    return cors(NextResponse.json({ error: "This API key is restricted to sending emails only" }, { status: 403 }));
  }

  try {
    const body = await request.json();
    const entries: BulkDomainEntry[] = [];

    if (Array.isArray(body.domains)) {
      for (const item of body.domains) {
        if (typeof item === "string") {
          const d = cleanHostname(item);
          if (d) entries.push({ domain: d });
        } else if (item && typeof item === "object" && item.domain) {
          const d = cleanHostname(String(item.domain));
          if (d) {
            entries.push({
              domain: d,
              brand_name: item.brand_name ? String(item.brand_name) : undefined,
              product_description: item.product_description ? String(item.product_description) : undefined,
              primary_color: item.primary_color ? String(item.primary_color) : undefined,
              accent_color: item.accent_color ? String(item.accent_color) : undefined,
              theme: item.theme as BrandTheme | undefined,
            });
          }
        }
      }
    } else if (typeof body.csv === "string" || typeof body.text === "string") {
      const raw = String(body.csv || body.text || "");
      const parsed = parseCsvObjects(raw, [
        "domain",
        "brand_name",
        "product_description",
        "primary_color",
        "accent_color",
        "theme",
      ]);
      for (const row of parsed) {
        const d = cleanHostname(row.domain || "");
        if (!d) continue;
        entries.push({
          domain: d,
          brand_name: row.brand_name,
          product_description: row.product_description,
          primary_color: row.primary_color,
          accent_color: row.accent_color,
          theme: row.theme as BrandTheme | undefined,
        });
      }
    }

    // Deduplicate input by hostname
    const uniqueEntries = Array.from(new Map(entries.map((e) => [e.domain, e])).values());
    if (uniqueEntries.length === 0) {
      return cors(NextResponse.json({ error: "Provide at least one domain to import." }, { status: 400 }));
    }
    if (uniqueEntries.length > 50) {
      return cors(NextResponse.json({ error: "Maximum 50 domains per bulk import batch." }, { status: 400 }));
    }

    const existingList = await getUserDomains(auth.userId);
    const existingSet = new Set(existingList.map((d) => d.domain.toLowerCase()));

    const results: Array<{
      domain: string;
      status: "created" | "skipped" | "failed";
      id?: string;
      message?: string;
    }> = [];

    let created = 0;
    let skipped = 0;
    let failed = 0;

    for (const entry of uniqueEntries) {
      if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(entry.domain)) {
        failed++;
        results.push({ domain: entry.domain, status: "failed", message: "Invalid domain format" });
        continue;
      }

      if (existingSet.has(entry.domain)) {
        skipped++;
        results.push({ domain: entry.domain, status: "skipped", message: "Already exists in your workspace" });
        continue;
      }

      try {
        await assertCanAddDomain(auth.userId, entry.domain);
        const added = await addDomain(auth.userId, entry.domain);

        if (added?.domain?.id) {
          await ensureDefaultInboxForDomain(auth.userId, added.domain.id, added.domain.domain);

          if (
            entry.brand_name ||
            entry.product_description ||
            entry.primary_color ||
            entry.accent_color ||
            entry.theme
          ) {
            const profile = normalizeBrandProfile(entry.domain, {
              brand_name: entry.brand_name,
              product_description: entry.product_description,
              primary_color: entry.primary_color,
              accent_color: entry.accent_color,
              theme: entry.theme,
            });
            await query("UPDATE domains SET brand_profile = $1::jsonb WHERE id = $2", [
              JSON.stringify(profile),
              added.domain.id,
            ]);
          }
        }

        existingSet.add(entry.domain);
        created++;
        results.push({
          domain: entry.domain,
          status: "created",
          id: added?.domain?.id,
          message: "Provisioned with SES DKIM & Catch-All inbox",
        });
      } catch (err) {
        failed++;
        results.push({
          domain: entry.domain,
          status: "failed",
          message: err instanceof QuotaExceededError ? err.message : err instanceof Error ? err.message : "Failed to add domain",
        });
      }
    }

    return cors(
      NextResponse.json(
        {
          success: true,
          data: {
            total: uniqueEntries.length,
            created,
            skipped,
            failed,
            results,
          },
        },
        { status: created > 0 ? 201 : 200 }
      )
    );
  } catch (error) {
    console.error("POST /api/domains/bulk error:", error);
    return cors(NextResponse.json({ error: "Failed to bulk import domains" }, { status: 500 }));
  }
}
