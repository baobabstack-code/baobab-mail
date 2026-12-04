import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { resolveRequestAuth, cors } from "@/lib/middleware";
import { query } from "@/lib/database";

const createBroadcastSchema = z.object({
  name: z.string().min(1, "Broadcast name is required").max(255),
  audience_id: z.string().uuid().optional().nullable(),
  from_email: z.string().max(255).optional().default(""),
  reply_to: z.string().max(255).optional().nullable(),
  subject: z.string().max(500).optional().default(""),
  preview_text: z.string().max(500).optional().nullable(),
  html_content: z.string().optional().default(""),
  text_content: z.string().optional().nullable(),
  scheduled_at: z.string().optional().nullable(),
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
      `SELECT b.*, a.name AS audience_name
         FROM broadcasts b
         LEFT JOIN audiences a ON b.audience_id = a.id
        WHERE b.user_id = $1
        ORDER BY b.created_at DESC`,
      [auth.userId]
    );
    return cors(NextResponse.json({ object: "list", data: result.rows }));
  } catch (error) {
    console.error("GET /api/broadcasts error:", error);
    return cors(NextResponse.json({ error: "Failed to load broadcasts" }, { status: 500 }));
  }
}

export async function POST(request: NextRequest) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 }));
  }

  try {
    const body = createBroadcastSchema.parse(await request.json());
    const status = body.scheduled_at ? "scheduled" : "draft";

    const result = await query(
      `INSERT INTO broadcasts (
        user_id, audience_id, name, from_email, reply_to, subject, preview_text,
        html_content, text_content, status, scheduled_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
      RETURNING *`,
      [
        auth.userId,
        body.audience_id || null,
        body.name.trim(),
        body.from_email.trim(),
        body.reply_to?.trim() || null,
        body.subject,
        body.preview_text || null,
        body.html_content,
        body.text_content || "",
        status,
        body.scheduled_at || null,
      ]
    );

    const broadcast = result.rows[0];
    return cors(NextResponse.json({ object: "broadcast", id: broadcast.id, data: broadcast }, { status: 201 }));
  } catch (error: unknown) {
    const errObj = error as { errors?: unknown; message?: string };
    if (errObj.errors) {
      return cors(NextResponse.json({ error: "Invalid broadcast data", details: errObj.errors }, { status: 400 }));
    }
    console.error("POST /api/broadcasts error:", error);
    return cors(NextResponse.json({ error: "Failed to create broadcast" }, { status: 500 }));
  }
}
