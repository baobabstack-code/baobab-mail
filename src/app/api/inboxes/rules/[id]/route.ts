import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { cors, denyIfSendingOnlyKey, resolveRequestAuth } from "@/lib/middleware";
import { query } from "@/lib/database";
import { isSafeRegexPattern } from "@/lib/inbound-rules";
import { assertSafePublicUrl } from "@/lib/ssrf";

const updateRuleSchema = z.object({
  inbox_id: z.string().uuid().optional().nullable(),
  name: z.string().trim().min(1).max(160).optional(),
  priority: z.number().int().min(1).max(1000).optional(),
  enabled: z.boolean().optional(),
  match_field: z.enum(["from", "to", "subject", "body"]).optional(),
  match_operator: z.enum(["contains", "equals", "ends_with", "regex"]).optional(),
  match_value: z.string().trim().min(1).max(255).optional(),
  action_label: z.string().trim().max(64).optional().nullable(),
  action_folder: z.enum(["inbox", "archived", "trash"]).optional().nullable(),
  action_assign_to: z.string().trim().max(255).optional().nullable(),
  action_forward_to: z.string().trim().email().max(255).optional().nullable().or(z.literal("")),
  action_webhook_url: z.string().trim().max(500).optional().nullable().or(z.literal("")),
});

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Authentication required" }, { status: 401 }));
  }
  const denied = denyIfSendingOnlyKey(auth);
  if (denied) return denied;
  const { id } = await context.params;

  try {
    const body = updateRuleSchema.parse(await request.json());
    const existingRes = await query(
      "SELECT * FROM inbound_rules WHERE id = $1 AND user_id = $2 LIMIT 1",
      [id, auth.userId]
    );
    if (existingRes.rows.length === 0) {
      return cors(NextResponse.json({ error: "Routing rule not found" }, { status: 404 }));
    }
    const cur = existingRes.rows[0];

    const nextOp = body.match_operator ?? cur.match_operator;
    const nextVal = body.match_value ?? cur.match_value;
    if (nextOp === "regex" && !isSafeRegexPattern(nextVal)) {
      return cors(
        NextResponse.json(
          { error: "Regex pattern is invalid or unsafe (max 120 chars, no nested quantifiers)." },
          { status: 400 }
        )
      );
    }

    const nextWebhook =
      body.action_webhook_url !== undefined
        ? body.action_webhook_url?.trim() || null
        : cur.action_webhook_url;
    if (nextWebhook) {
      await assertSafePublicUrl(nextWebhook, { skipDnsLookup: true });
    }

    const upd = await query(
      `UPDATE inbound_rules
          SET inbox_id = $1,
              name = $2,
              priority = $3,
              enabled = $4,
              match_field = $5,
              match_operator = $6,
              match_value = $7,
              action_label = $8,
              action_folder = $9,
              action_assign_to = $10,
              action_forward_to = $11,
              action_webhook_url = $12,
              updated_at = NOW()
        WHERE id = $13 AND user_id = $14
        RETURNING *`,
      [
        body.inbox_id !== undefined ? body.inbox_id : cur.inbox_id,
        body.name ?? cur.name,
        body.priority ?? cur.priority,
        body.enabled ?? cur.enabled,
        body.match_field ?? cur.match_field,
        nextOp,
        nextVal,
        body.action_label !== undefined ? body.action_label?.trim() || null : cur.action_label,
        body.action_folder !== undefined ? body.action_folder : cur.action_folder,
        body.action_assign_to !== undefined
          ? body.action_assign_to?.trim().toLowerCase() || null
          : cur.action_assign_to,
        body.action_forward_to !== undefined
          ? body.action_forward_to?.trim() || null
          : cur.action_forward_to,
        nextWebhook,
        id,
        auth.userId,
      ]
    );

    return cors(NextResponse.json({ object: "inbound_rule", id, data: upd.rows[0] }));
  } catch (error) {
    if (error instanceof z.ZodError) {
      return cors(
        NextResponse.json(
          { error: error.issues[0]?.message || "Invalid rule update", details: error.issues },
          { status: 400 }
        )
      );
    }
    const msg = error instanceof Error ? error.message : "Failed to update routing rule";
    console.error("PATCH /api/inboxes/rules/[id] error:", error);
    return cors(NextResponse.json({ error: msg }, { status: 400 }));
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Authentication required" }, { status: 401 }));
  }
  const denied = denyIfSendingOnlyKey(auth);
  if (denied) return denied;
  const { id } = await context.params;

  try {
    const del = await query(
      "DELETE FROM inbound_rules WHERE id = $1 AND user_id = $2 RETURNING id",
      [id, auth.userId]
    );
    if (del.rows.length === 0) {
      return cors(NextResponse.json({ error: "Routing rule not found" }, { status: 404 }));
    }
    return cors(NextResponse.json({ object: "inbound_rule", id, deleted: true }));
  } catch (error) {
    console.error("DELETE /api/inboxes/rules/[id] error:", error);
    return cors(NextResponse.json({ error: "Failed to delete routing rule" }, { status: 500 }));
  }
}
