import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { resolveRequestAuth, cors, denyIfSendingOnlyKey } from "@/lib/middleware";
import { query } from "@/lib/database";
import { extractTemplateVariables } from "@/lib/template-engine";

const variableSchema = z.object({
  key: z.string().min(1),
  fallback: z.string().optional(),
  type: z.enum(["string", "number"]).optional().default("string"),
});

const createTemplateSchema = z.object({
  name: z.string().min(1, "Template name is required").max(255),
  alias: z.string().max(255).optional().nullable(),
  domain_id: z.string().uuid().optional().nullable(),
  category: z.string().max(64).optional().default("custom"),
  subject: z.string().max(500).default(""),
  from_email: z.string().max(255).optional().nullable(),
  html_content: z.string().default(""),
  text_content: z.string().optional().nullable(),
  variables: z.array(variableSchema).optional(),
  status: z.enum(["draft", "published"]).optional().default("draft"),
});

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

export async function GET(request: NextRequest) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 }));
  }

  try {
    const domainId = request.nextUrl.searchParams.get("domain_id");
    const params: unknown[] = [auth.userId];
    let where = "t.user_id = $1";
    if (domainId === "unassigned") {
      where += " AND t.domain_id IS NULL";
    } else if (domainId) {
      params.push(domainId);
      where += ` AND t.domain_id = $${params.length}`;
    }

    const result = await query(
      `SELECT t.*,
              d.domain AS domain_name,
              d.brand_profile->>'primary_color' AS brand_primary_color
         FROM templates t
         LEFT JOIN domains d ON t.domain_id = d.id
        WHERE ${where}
        ORDER BY t.updated_at DESC`,
      params
    );
    const data = result.rows.map((r) => ({
      ...r,
      variables: typeof r.variables === "string" ? JSON.parse(r.variables) : r.variables || [],
    }));
    return cors(NextResponse.json({ object: "list", data }));
  } catch (error) {
    console.error("GET /api/templates error:", error);
    return cors(NextResponse.json({ error: "Failed to load templates" }, { status: 500 }));
  }
}

export async function POST(request: NextRequest) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 }));
  }
  const sendingKeyDenied = denyIfSendingOnlyKey(auth);
  if (sendingKeyDenied) return sendingKeyDenied;

  try {
    const body = createTemplateSchema.parse(await request.json());

    let validDomainId: string | null = null;
    if (body.domain_id) {
      const domCheck = await query("SELECT id FROM domains WHERE id = $1 AND user_id = $2 LIMIT 1", [
        body.domain_id,
        auth.userId,
      ]);
      if (domCheck.rows.length === 0) {
        return cors(NextResponse.json({ error: "Selected domain not found" }, { status: 404 }));
      }
      validDomainId = body.domain_id;
    }

    const detectedKeys = extractTemplateVariables(body.subject, body.html_content, body.text_content);
    const providedMap = new Map((body.variables ?? []).map((v) => [v.key, v]));
    const variables = detectedKeys.map((key) => providedMap.get(key) ?? { key, type: "string" as const, fallback: "" });

    const result = await query(
      `INSERT INTO templates (user_id, domain_id, category, name, alias, subject, from_email, html_content, text_content, variables, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING *`,
      [
        auth.userId,
        validDomainId,
        body.category || "custom",
        body.name.trim(),
        body.alias?.trim() || null,
        body.subject,
        body.from_email?.trim() || null,
        body.html_content,
        body.text_content || "",
        JSON.stringify(variables),
        body.status,
      ]
    );

    const template = { ...result.rows[0], variables };
    return cors(NextResponse.json({ object: "template", id: template.id, data: template }, { status: 201 }));
  } catch (error: unknown) {
    const errObj = error as { issues?: unknown; errors?: unknown; message?: string };
    if ((errObj.issues || errObj.errors)) {
      return cors(NextResponse.json({ error: "Invalid template data", details: (errObj.issues || errObj.errors) }, { status: 400 }));
    }
    console.error("POST /api/templates error:", error);
    return cors(NextResponse.json({ error: "Failed to create template" }, { status: 500 }));
  }
}
