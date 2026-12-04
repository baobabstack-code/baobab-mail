import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { resolveRequestAuth, cors } from "@/lib/middleware";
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
    const result = await query(
      `SELECT * FROM templates WHERE user_id = $1 ORDER BY updated_at DESC`,
      [auth.userId]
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

  try {
    const body = createTemplateSchema.parse(await request.json());
    const detectedKeys = extractTemplateVariables(body.subject, body.html_content, body.text_content);
    const providedMap = new Map((body.variables ?? []).map((v) => [v.key, v]));
    const variables = detectedKeys.map((key) => providedMap.get(key) ?? { key, type: "string" as const, fallback: "" });

    const result = await query(
      `INSERT INTO templates (user_id, name, alias, subject, from_email, html_content, text_content, variables, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [
        auth.userId,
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
    const errObj = error as { errors?: unknown; message?: string };
    if (errObj.errors) {
      return cors(NextResponse.json({ error: "Invalid template data", details: errObj.errors }, { status: 400 }));
    }
    console.error("POST /api/templates error:", error);
    return cors(NextResponse.json({ error: "Failed to create template" }, { status: 500 }));
  }
}
