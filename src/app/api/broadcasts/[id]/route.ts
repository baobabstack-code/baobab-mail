import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { resolveRequestAuth, cors, denyIfSendingOnlyKey } from "@/lib/middleware";
import { query } from "@/lib/database";

import { getBroadcastAbStats } from "@/lib/campaigns";

const abConfigSchema = z.object({
  variant_b_subject: z.string().trim().min(1).max(500),
  variant_b_html_content: z.string().optional().nullable(),
  variant_b_text_content: z.string().optional().nullable(),
  test_percent: z.number().int().min(10).max(50).optional().default(20),
  winner_metric: z.enum(["open_rate", "click_rate"]).optional().default("open_rate"),
  wait_hours: z.number().int().min(1).max(72).optional().default(4),
});

const updateBroadcastSchema = z.object({
  name: z.string().min(1).max(255).optional(),
  audience_id: z.string().uuid().optional().nullable(),
  segment_id: z.string().uuid().optional().nullable(),
  from_email: z.string().max(255).optional(),
  reply_to: z.string().max(255).optional().nullable(),
  subject: z.string().max(500).optional(),
  preview_text: z.string().max(500).optional().nullable(),
  html_content: z.string().optional(),
  text_content: z.string().optional().nullable(),
  scheduled_at: z.string().optional().nullable(),
  status: z.enum(["draft", "scheduled"]).optional(),
  ab_test_enabled: z.boolean().optional(),
  ab_config: abConfigSchema.optional().nullable(),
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
    `SELECT b.*, a.name AS audience_name, s.name AS segment_name
       FROM broadcasts b
       LEFT JOIN audiences a ON b.audience_id = a.id
       LEFT JOIN segments s ON b.segment_id = s.id
      WHERE b.id = $1 AND b.user_id = $2`,
    [id, auth.userId]
  );
  if (result.rows.length === 0) {
    return cors(NextResponse.json({ error: "Broadcast not found" }, { status: 404 }));
  }
  const row = result.rows[0];
  const ab_stats = row.ab_test_enabled ? await getBroadcastAbStats(id) : null;
  return cors(NextResponse.json({ object: "broadcast", id, data: { ...row, ab_stats } }));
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
    const existing = await query("SELECT * FROM broadcasts WHERE id = $1 AND user_id = $2", [id, auth.userId]);
    if (existing.rows.length === 0) {
      return cors(NextResponse.json({ error: "Broadcast not found" }, { status: 404 }));
    }
    const cur = existing.rows[0];
    if (cur.status === "sent" || cur.status === "sending" || cur.status === "testing") {
      return cors(NextResponse.json({ error: "Cannot edit a broadcast that is testing or has already been sent" }, { status: 400 }));
    }

    const body = updateBroadcastSchema.parse(await request.json());
    const nextAbEnabled = body.ab_test_enabled !== undefined ? body.ab_test_enabled : Boolean(cur.ab_test_enabled);
    const nextAbConfig =
      body.ab_config !== undefined
        ? body.ab_config
          ? { ...body.ab_config, phase: "draft" }
          : null
        : cur.ab_config;

    const result = await query(
      `UPDATE broadcasts
          SET name = $1,
              audience_id = $2,
              segment_id = $3,
              from_email = $4,
              reply_to = $5,
              subject = $6,
              preview_text = $7,
              html_content = $8,
              text_content = $9,
              scheduled_at = $10,
              status = $11,
              ab_test_enabled = $12,
              ab_config = $13::jsonb
        WHERE id = $14 AND user_id = $15
        RETURNING *`,
      [
        body.name?.trim() ?? cur.name,
        body.audience_id !== undefined ? body.audience_id : cur.audience_id,
        body.segment_id !== undefined ? body.segment_id : cur.segment_id,
        body.from_email !== undefined ? body.from_email : cur.from_email,
        body.reply_to !== undefined ? body.reply_to : cur.reply_to,
        body.subject !== undefined ? body.subject : cur.subject,
        body.preview_text !== undefined ? body.preview_text : cur.preview_text,
        body.html_content !== undefined ? body.html_content : cur.html_content,
        body.text_content !== undefined ? body.text_content : cur.text_content,
        body.scheduled_at !== undefined ? body.scheduled_at : cur.scheduled_at,
        body.status ?? (body.scheduled_at ? "scheduled" : cur.status),
        nextAbEnabled && Boolean(nextAbConfig),
        nextAbEnabled && nextAbConfig ? JSON.stringify(nextAbConfig) : null,
        id,
        auth.userId,
      ]
    );

    return cors(NextResponse.json({ object: "broadcast", id, data: result.rows[0] }));
  } catch (error) {
    console.error("PATCH /api/broadcasts/[id] error:", error);
    return cors(NextResponse.json({ error: "Failed to update broadcast" }, { status: 400 }));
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

  const result = await query("DELETE FROM broadcasts WHERE id = $1 AND user_id = $2 RETURNING id", [id, auth.userId]);
  if (result.rows.length === 0) {
    return cors(NextResponse.json({ error: "Broadcast not found" }, { status: 404 }));
  }
  return cors(NextResponse.json({ object: "broadcast", id, deleted: true }));
}
