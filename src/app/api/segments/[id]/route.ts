import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { cors, denyIfSendingOnlyKey, resolveRequestAuth } from "@/lib/middleware";
import { query } from "@/lib/database";
import { filterContactsBySegment, parseSegmentRules } from "@/lib/segments";

const ruleSchema = z.object({
  field: z.string().trim().min(1).max(120),
  operator: z.enum([
    "equals",
    "not_equals",
    "contains",
    "not_contains",
    "gt",
    "gte",
    "lt",
    "lte",
    "exists",
    "not_exists",
    "in",
  ]),
  value: z.union([z.string(), z.number(), z.boolean(), z.array(z.string())]).optional(),
});

const updateSegmentSchema = z.object({
  name: z.string().trim().min(1).max(255).optional(),
  description: z.string().max(500).optional().nullable(),
  match_type: z.enum(["all", "any"]).optional(),
  rules: z.array(ruleSchema).max(30).optional(),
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

  try {
    const res = await query(
      "SELECT * FROM segments WHERE id = $1 AND user_id = $2 LIMIT 1",
      [id, auth.userId]
    );
    if (res.rows.length === 0) {
      return cors(NextResponse.json({ error: "Segment not found" }, { status: 404 }));
    }
    const seg = res.rows[0];
    const rules = parseSegmentRules(seg.rules);
    const matchType = seg.match_type === "any" ? "any" : "all";

    const contactsRes = await query(
      "SELECT * FROM contacts WHERE audience_id = $1 AND unsubscribed = FALSE ORDER BY created_at DESC",
      [seg.audience_id]
    );
    const matched = filterContactsBySegment(
      contactsRes.rows as Array<Record<string, unknown>>,
      rules,
      matchType
    );

    return cors(
      NextResponse.json({
        object: "segment",
        id,
        data: {
          ...seg,
          match_type: matchType,
          rules,
          matched_count: matched.length,
          contacts: matched.slice(0, 100),
        },
      })
    );
  } catch (error) {
    console.error("GET /api/segments/[id] error:", error);
    return cors(NextResponse.json({ error: "Failed to load segment" }, { status: 500 }));
  }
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
    const existing = await query(
      "SELECT * FROM segments WHERE id = $1 AND user_id = $2 LIMIT 1",
      [id, auth.userId]
    );
    if (existing.rows.length === 0) {
      return cors(NextResponse.json({ error: "Segment not found" }, { status: 404 }));
    }
    const cur = existing.rows[0];
    const body = updateSegmentSchema.parse(await request.json());

    const nextRules = body.rules ?? parseSegmentRules(cur.rules);
    const nextMatchType = body.match_type ?? (cur.match_type === "any" ? "any" : "all");

    const upd = await query(
      `UPDATE segments
          SET name = $1,
              description = $2,
              match_type = $3,
              rules = $4::jsonb,
              updated_at = NOW()
        WHERE id = $5 AND user_id = $6
        RETURNING *`,
      [
        body.name ?? cur.name,
        body.description !== undefined ? body.description : cur.description,
        nextMatchType,
        JSON.stringify(nextRules),
        id,
        auth.userId,
      ]
    );

    const contactsRes = await query(
      "SELECT * FROM contacts WHERE audience_id = $1 AND unsubscribed = FALSE",
      [cur.audience_id]
    );
    const matched = filterContactsBySegment(
      contactsRes.rows as Array<Record<string, unknown>>,
      nextRules,
      nextMatchType
    );

    return cors(
      NextResponse.json({
        object: "segment",
        id,
        data: { ...upd.rows[0], rules: nextRules, matched_count: matched.length },
      })
    );
  } catch (error) {
    if (error instanceof z.ZodError) {
      return cors(
        NextResponse.json(
          { error: error.issues[0]?.message || "Invalid segment update", details: error.issues },
          { status: 400 }
        )
      );
    }
    console.error("PATCH /api/segments/[id] error:", error);
    return cors(NextResponse.json({ error: "Failed to update segment" }, { status: 500 }));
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

  try {
    const res = await query(
      "DELETE FROM segments WHERE id = $1 AND user_id = $2 RETURNING id",
      [id, auth.userId]
    );
    if (res.rows.length === 0) {
      return cors(NextResponse.json({ error: "Segment not found" }, { status: 404 }));
    }
    return cors(NextResponse.json({ object: "segment", id, deleted: true }));
  } catch (error) {
    console.error("DELETE /api/segments/[id] error:", error);
    return cors(NextResponse.json({ error: "Failed to delete segment" }, { status: 500 }));
  }
}
