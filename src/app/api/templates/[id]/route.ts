import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { resolveRequestAuth, cors, denyIfSendingOnlyKey } from "@/lib/middleware";
import { query } from "@/lib/database";
import { extractTemplateVariables } from "@/lib/template-engine";

const updateTemplateSchema = z.object({
  name: z.string().min(1).max(255).optional(),
  alias: z.string().max(255).optional().nullable(),
  domain_id: z.string().uuid().optional().nullable(),
  category: z.string().max(64).optional(),
  subject: z.string().max(500).optional(),
  from_email: z.string().max(255).optional().nullable(),
  html_content: z.string().optional(),
  text_content: z.string().optional().nullable(),
  variables: z
    .array(
      z.object({
        key: z.string().min(1),
        fallback: z.string().optional(),
        type: z.enum(["string", "number"]).optional().default("string"),
      })
    )
    .optional(),
  status: z.enum(["draft", "published"]).optional(),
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
  const { id } = await params;

  const result = await query(
    `SELECT t.*, d.domain AS domain_name, d.brand_profile->>'primary_color' AS brand_primary_color
       FROM templates t
       LEFT JOIN domains d ON t.domain_id = d.id
      WHERE t.id = $1 AND t.user_id = $2`,
    [id, auth.userId]
  );
  if (result.rows.length === 0) {
    return cors(NextResponse.json({ error: "Template not found" }, { status: 404 }));
  }
  const tpl = result.rows[0];
  tpl.variables = typeof tpl.variables === "string" ? JSON.parse(tpl.variables) : tpl.variables || [];
  return cors(NextResponse.json({ object: "template", id: tpl.id, data: tpl }));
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
    const existing = await query("SELECT * FROM templates WHERE id = $1 AND user_id = $2", [id, auth.userId]);
    if (existing.rows.length === 0) {
      return cors(NextResponse.json({ error: "Template not found" }, { status: 404 }));
    }
    const cur = existing.rows[0];
    const body = updateTemplateSchema.parse(await request.json());

    let nextDomainId = cur.domain_id ?? null;
    if (body.domain_id !== undefined) {
      if (body.domain_id === null) {
        nextDomainId = null;
      } else {
        const domCheck = await query("SELECT id FROM domains WHERE id = $1 AND user_id = $2 LIMIT 1", [
          body.domain_id,
          auth.userId,
        ]);
        if (domCheck.rows.length === 0) {
          return cors(NextResponse.json({ error: "Selected domain not found" }, { status: 404 }));
        }
        nextDomainId = body.domain_id;
      }
    }

    const nextSubject = body.subject ?? cur.subject;
    const nextHtml = body.html_content ?? cur.html_content;
    const nextText = body.text_content !== undefined ? body.text_content : cur.text_content;

    const detected = extractTemplateVariables(nextSubject, nextHtml, nextText);
    const prevVars: Array<{ key: string; fallback?: string; type?: "string" | "number" }> =
      body.variables ?? (typeof cur.variables === "string" ? JSON.parse(cur.variables) : cur.variables || []);
    const varMap = new Map(prevVars.map((v) => [v.key, v]));
    const mergedVars = detected.map((key) => varMap.get(key) ?? { key, type: "string" as const, fallback: "" });

    const result = await query(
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
        body.name?.trim() ?? cur.name,
        body.alias !== undefined ? body.alias : cur.alias,
        nextDomainId,
        body.category ?? cur.category ?? "custom",
        nextSubject,
        body.from_email !== undefined ? body.from_email : cur.from_email,
        nextHtml,
        nextText ?? "",
        JSON.stringify(mergedVars),
        body.status ?? cur.status,
        id,
        auth.userId,
      ]
    );

    const updated = { ...result.rows[0], variables: mergedVars };
    return cors(NextResponse.json({ object: "template", id: updated.id, data: updated }));
  } catch (error) {
    console.error("PATCH /api/templates/[id] error:", error);
    return cors(NextResponse.json({ error: "Failed to update template" }, { status: 400 }));
  }
}

export async function DELETE(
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

  const result = await query("DELETE FROM templates WHERE id = $1 AND user_id = $2 RETURNING id", [id, auth.userId]);
  if (result.rows.length === 0) {
    return cors(NextResponse.json({ error: "Template not found" }, { status: 404 }));
  }
  return cors(NextResponse.json({ object: "template", id, deleted: true }));
}
