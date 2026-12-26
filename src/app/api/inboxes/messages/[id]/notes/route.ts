import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { cors, denyIfSendingOnlyKey, resolveRequestAuth } from "@/lib/middleware";
import { query } from "@/lib/database";

const createNoteSchema = z.object({
  body: z.string().trim().min(1, "Note cannot be empty").max(4000),
});

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

export async function GET(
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
    const owned = await query(
      "SELECT id FROM inbound_messages WHERE id = $1 AND user_id = $2 LIMIT 1",
      [id, auth.userId]
    );
    if (owned.rows.length === 0) {
      return cors(NextResponse.json({ error: "Message not found" }, { status: 404 }));
    }

    const res = await query(
      `SELECT * FROM inbound_message_notes
        WHERE message_id = $1 AND user_id = $2
        ORDER BY created_at ASC`,
      [id, auth.userId]
    );
    return cors(NextResponse.json({ object: "list", data: res.rows }));
  } catch (error) {
    console.error("GET /api/inboxes/messages/[id]/notes error:", error);
    return cors(NextResponse.json({ error: "Failed to load team notes" }, { status: 500 }));
  }
}

export async function POST(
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
    const { body } = createNoteSchema.parse(await request.json());

    const owned = await query(
      "SELECT id FROM inbound_messages WHERE id = $1 AND user_id = $2 LIMIT 1",
      [id, auth.userId]
    );
    if (owned.rows.length === 0) {
      return cors(NextResponse.json({ error: "Message not found" }, { status: 404 }));
    }

    const authorEmail = auth.user?.email || "team@workspace";
    const ins = await query(
      `INSERT INTO inbound_message_notes (user_id, message_id, author_email, body)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [auth.userId, id, authorEmail, body]
    );

    return cors(NextResponse.json({ object: "inbound_note", id: ins.rows[0].id, data: ins.rows[0] }, { status: 201 }));
  } catch (error) {
    if (error instanceof z.ZodError) {
      return cors(
        NextResponse.json(
          { error: error.issues[0]?.message || "Invalid note", details: error.issues },
          { status: 400 }
        )
      );
    }
    console.error("POST /api/inboxes/messages/[id]/notes error:", error);
    return cors(NextResponse.json({ error: "Failed to save team note" }, { status: 500 }));
  }
}
