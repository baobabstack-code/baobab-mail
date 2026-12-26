import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { cors, denyIfSendingOnlyKey, resolveRequestAuth } from "@/lib/middleware";
import { query } from "@/lib/database";
import { isSafeRegexPattern } from "@/lib/inbound-rules";
import { assertSafePublicUrl } from "@/lib/ssrf";

const createRuleSchema = z.object({
  inbox_id: z.string().uuid().optional().nullable(),
  name: z.string().trim().min(1, "Rule name is required").max(160),
  priority: z.number().int().min(1).max(1000).optional().default(10),
  enabled: z.boolean().optional().default(true),
  match_field: z.enum(["from", "to", "subject", "body"]),
  match_operator: z.enum(["contains", "equals", "ends_with", "regex"]),
  match_value: z.string().trim().min(1, "Match value is required").max(255),
  action_label: z.string().trim().max(64).optional().nullable(),
  action_folder: z.enum(["inbox", "archived", "trash"]).optional().nullable(),
  action_assign_to: z.string().trim().max(255).optional().nullable(),
  action_forward_to: z.string().trim().email().max(255).optional().nullable().or(z.literal("")),
  action_webhook_url: z.string().trim().max(500).optional().nullable().or(z.literal("")),
});

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

export async function GET(request: NextRequest) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Authentication required" }, { status: 401 }));
  }
  const denied = denyIfSendingOnlyKey(auth);
  if (denied) return denied;

  try {
    const res = await query(
      `SELECT r.*, i.address AS inbox_address
         FROM inbound_rules r
         LEFT JOIN inboxes i ON i.id = r.inbox_id
        WHERE r.user_id = $1
        ORDER BY r.priority ASC, r.created_at ASC`,
      [auth.userId]
    );
    return cors(NextResponse.json({ object: "list", data: res.rows }));
  } catch (error) {
    console.error("GET /api/inboxes/rules error:", error);
    return cors(NextResponse.json({ error: "Failed to load routing rules" }, { status: 500 }));
  }
}

export async function POST(request: NextRequest) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Authentication required" }, { status: 401 }));
  }
  const denied = denyIfSendingOnlyKey(auth);
  if (denied) return denied;

  try {
    const body = createRuleSchema.parse(await request.json());

    if (body.match_operator === "regex" && !isSafeRegexPattern(body.match_value)) {
      return cors(
        NextResponse.json(
          { error: "Regex pattern is invalid or unsafe (max 120 chars, no nested quantifiers)." },
          { status: 400 }
        )
      );
    }

    const webhookUrl = body.action_webhook_url?.trim() || null;
    if (webhookUrl) {
      await assertSafePublicUrl(webhookUrl, { skipDnsLookup: true });
    }

    if (body.inbox_id) {
      const owned = await query(
        "SELECT id FROM inboxes WHERE id = $1 AND user_id = $2 LIMIT 1",
        [body.inbox_id, auth.userId]
      );
      if (owned.rows.length === 0) {
        return cors(NextResponse.json({ error: "Inbox not found" }, { status: 404 }));
      }
    }

    const ins = await query(
      `INSERT INTO inbound_rules (
         user_id, inbox_id, name, priority, enabled,
         match_field, match_operator, match_value,
         action_label, action_folder, action_assign_to, action_forward_to, action_webhook_url
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
       RETURNING *`,
      [
        auth.userId,
        body.inbox_id || null,
        body.name,
        body.priority,
        body.enabled,
        body.match_field,
        body.match_operator,
        body.match_value,
        body.action_label?.trim() || null,
        body.action_folder || null,
        body.action_assign_to?.trim().toLowerCase() || null,
        body.action_forward_to?.trim() || null,
        webhookUrl,
      ]
    );

    return cors(NextResponse.json({ object: "inbound_rule", id: ins.rows[0].id, data: ins.rows[0] }, { status: 201 }));
  } catch (error) {
    if (error instanceof z.ZodError) {
      return cors(
        NextResponse.json(
          { error: error.issues[0]?.message || "Invalid rule payload", details: error.issues },
          { status: 400 }
        )
      );
    }
    const msg = error instanceof Error ? error.message : "Failed to create routing rule";
    console.error("POST /api/inboxes/rules error:", error);
    return cors(NextResponse.json({ error: msg }, { status: 400 }));
  }
}
