import { NextRequest, NextResponse } from "next/server";
import { resolveRequestAuth, cors, denyIfSendingOnlyKey } from "@/lib/middleware";
import { query } from "@/lib/database";
import { extractTemplateVariables } from "@/lib/template-engine";
import { parseCsvObjects } from "@/lib/bulk-csv";

interface BulkTemplateRow {
  name: string;
  alias?: string;
  domain?: string;
  domain_id?: string;
  category?: string;
  subject: string;
  from_email?: string;
  html_content: string;
  text_content?: string;
  status?: "draft" | "published";
}

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

/**
 * POST /api/templates/bulk
 * Bulk imports up to 100 email templates from a JSON array or CSV string.
 */
export async function POST(request: NextRequest) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 }));
  }
  const sendingKeyDenied = denyIfSendingOnlyKey(auth);
  if (sendingKeyDenied) return sendingKeyDenied;

  try {
    const body = await request.json();
    const rows: BulkTemplateRow[] = [];

    if (Array.isArray(body.templates)) {
      for (const item of body.templates) {
        if (!item || typeof item !== "object" || !item.name) continue;
        rows.push({
          name: String(item.name).trim(),
          alias: item.alias ? String(item.alias).trim() : undefined,
          domain: item.domain ? String(item.domain).trim().toLowerCase() : undefined,
          domain_id: item.domain_id ? String(item.domain_id).trim() : undefined,
          category: item.category ? String(item.category).trim() : "custom",
          subject: String(item.subject || ""),
          from_email: item.from_email ? String(item.from_email).trim() : undefined,
          html_content: String(item.html_content || item.html || ""),
          text_content: item.text_content || item.text ? String(item.text_content || item.text) : "",
          status: item.status === "draft" ? "draft" : "published",
        });
      }
    } else if (typeof body.csv === "string") {
      const parsed = parseCsvObjects(body.csv, [
        "name",
        "subject",
        "domain",
        "category",
        "html_content",
        "text_content",
        "status",
        "alias",
        "from_email",
      ]);
      for (const r of parsed) {
        if (!r.name) continue;
        rows.push({
          name: r.name.trim(),
          alias: r.alias?.trim(),
          domain: r.domain?.trim().toLowerCase(),
          category: r.category?.trim() || "custom",
          subject: r.subject || "",
          from_email: r.from_email?.trim(),
          html_content: r.html_content || `<p>${r.text_content || r.subject || r.name}</p>`,
          text_content: r.text_content || "",
          status: r.status === "draft" ? "draft" : "published",
        });
      }
    }

    if (rows.length === 0) {
      return cors(NextResponse.json({ error: "Provide at least one template to import." }, { status: 400 }));
    }
    if (rows.length > 100) {
      return cors(NextResponse.json({ error: "Maximum 100 templates per bulk import." }, { status: 400 }));
    }

    const domRes = await query("SELECT id, domain FROM domains WHERE user_id = $1", [auth.userId]);
    const domainByName = new Map<string, string>(
      (domRes.rows as Array<{ id: string; domain: string }>).map((d) => [d.domain.toLowerCase(), d.id])
    );
    const validDomainIds = new Set<string>(
      (domRes.rows as Array<{ id: string }>).map((d) => d.id)
    );

    let created = 0;
    let failed = 0;
    const errors: Array<{ name: string; error: string }> = [];

    for (const item of rows) {
      try {
        let domainId: string | null = null;
        if (item.domain_id && validDomainIds.has(item.domain_id)) {
          domainId = item.domain_id;
        } else if (item.domain && domainByName.has(item.domain)) {
          domainId = domainByName.get(item.domain)!;
        }

        const keys = extractTemplateVariables(item.subject, item.html_content, item.text_content);
        const variables = keys.map((key) => ({ key, fallback: "", type: "string" as const }));

        await query(
          `INSERT INTO templates
             (user_id, domain_id, category, name, alias, subject, from_email, html_content, text_content, variables, status)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
          [
            auth.userId,
            domainId,
            item.category || "custom",
            item.name.slice(0, 255),
            item.alias?.slice(0, 255) || null,
            item.subject.slice(0, 500),
            item.from_email?.slice(0, 255) || null,
            item.html_content,
            item.text_content || "",
            JSON.stringify(variables),
            item.status || "published",
          ]
        );
        created++;
      } catch (err) {
        failed++;
        errors.push({ name: item.name, error: err instanceof Error ? err.message : "Insert failed" });
      }
    }

    return cors(
      NextResponse.json(
        {
          success: true,
          data: { total: rows.length, created, failed, errors },
        },
        { status: created > 0 ? 201 : 200 }
      )
    );
  } catch (error) {
    console.error("POST /api/templates/bulk error:", error);
    return cors(NextResponse.json({ error: "Failed to bulk import templates" }, { status: 500 }));
  }
}
