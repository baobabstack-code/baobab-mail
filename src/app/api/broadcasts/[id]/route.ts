import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { resolveRequestAuth, cors, denyIfSendingOnlyKey } from "@/lib/middleware";
import { query } from "@/lib/database";

const updateBroadcastSchema = z.object({
  name: z.string().min(1).max(255).optional(),
  audience_id: z.string().uuid().optional().nullable(),
  from_email: z.string().max(255).optional(),
  reply_to: z.string().max(255).optional().nullable(),
  subject: z.string().max(500).optional(),
  preview_text: z.string().max(500).optional().nullable(),
  html_content: z.string().optional(),
  text_content: z.string().optional().nullable(),
  scheduled_at: z.string().optional().nullable(),
  status: z.enum(["draft", "scheduled"]).optional(),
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
    `SELECT b.*, a.name AS audience_name
       FROM broadcasts b
       LEFT JOIN audiences a ON b.audience_id = a.id
      WHERE b.id = $1 AND b.user_id = $2`,
    [id, auth.userId]
  );
  if (result.rows.length === 0) {
    return cors(NextResponse.json({ error: "Broadcast not found" }, { status: 404 }));
  }
  return cors(NextResponse.json({ object: "broadcast", id, data: result.rows[0] }));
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
    if (cur.status === "sent" || cur.status === "sending") {
      return cors(NextResponse.json({ error: "Cannot edit a broadcast that has already been sent" }, { status: 400 }));
    }

    const body = updateBroadcastSchema.parse(await request.json());

    const result = await query(
      `UPDATE broadcasts
          SET name = $1,
              audience_id = $2,
              from_email = $3,
              reply_to = $4,
              subject = $5,
              preview_text = $6,
              html_content = $7,
              text_content = $8,
              scheduled_at = $9,
              status = $10
        WHERE id = $11 AND user_id = $12
        RETURNING *`,
      [
        body.name?.trim() ?? cur.name,
        body.audience_id !== undefined ? body.audience_id : cur.audience_id,
        body.from_email !== undefined ? body.from_email : cur.from_email,
        body.reply_to !== undefined ? body.reply_to : cur.reply_to,
        body.subject !== undefined ? body.subject : cur.subject,
        body.preview_text !== undefined ? body.preview_text : cur.preview_text,
        body.html_content !== undefined ? body.html_content : cur.html_content,
        body.text_content !== undefined ? body.text_content : cur.text_content,
        body.scheduled_at !== undefined ? body.scheduled_at : cur.scheduled_at,
        body.status ?? (body.scheduled_at ? "scheduled" : cur.status),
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
