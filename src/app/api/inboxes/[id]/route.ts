import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/database";
import { resolveRequestAuth, cors, denyIfSendingOnlyKey } from "@/lib/middleware";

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
  const sendingKeyDenied = denyIfSendingOnlyKey(auth);
  if (sendingKeyDenied) return sendingKeyDenied;

  try {
    const { id } = await context.params;
    const body = await request.json();

    const forwardTo =
      body.forward_to === "" || body.forward_to === null
        ? null
        : body.forward_to !== undefined
        ? String(body.forward_to).trim().toLowerCase()
        : undefined;

    if (forwardTo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(forwardTo)) {
      return cors(NextResponse.json({ error: "Forwarding address must be a valid email." }, { status: 400 }));
    }

    const upd = await query(
      `UPDATE inboxes
          SET display_name = COALESCE($3, display_name),
              forward_to = CASE WHEN $4::boolean THEN $5 ELSE forward_to END,
              auto_reply_enabled = COALESCE($6, auto_reply_enabled),
              auto_reply_subject = COALESCE($7, auto_reply_subject),
              auto_reply_body = COALESCE($8, auto_reply_body),
              is_active = COALESCE($9, is_active),
              updated_at = NOW()
        WHERE id = $1 AND user_id = $2
      RETURNING *`,
      [
        id,
        auth.userId,
        body.display_name !== undefined ? String(body.display_name).trim() : null,
        body.forward_to !== undefined,
        forwardTo ?? null,
        typeof body.auto_reply_enabled === "boolean" ? body.auto_reply_enabled : null,
        body.auto_reply_subject !== undefined ? String(body.auto_reply_subject).trim() : null,
        body.auto_reply_body !== undefined ? String(body.auto_reply_body).trim() : null,
        typeof body.is_active === "boolean" ? body.is_active : null,
      ]
    );

    if (upd.rows.length === 0) {
      return cors(NextResponse.json({ error: "Inbox not found" }, { status: 404 }));
    }

    return cors(NextResponse.json({ success: true, data: { inbox: upd.rows[0] } }));
  } catch (error) {
    console.error("PATCH /api/inboxes/[id] error:", error);
    return cors(NextResponse.json({ error: "Failed to update inbox" }, { status: 500 }));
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
  const sendingKeyDenied = denyIfSendingOnlyKey(auth);
  if (sendingKeyDenied) return sendingKeyDenied;

  try {
    const { id } = await context.params;
    const del = await query("DELETE FROM inboxes WHERE id = $1 AND user_id = $2 RETURNING id", [
      id,
      auth.userId,
    ]);
    if (del.rows.length === 0) {
      return cors(NextResponse.json({ error: "Inbox not found" }, { status: 404 }));
    }
    return cors(NextResponse.json({ success: true }));
  } catch (error) {
    console.error("DELETE /api/inboxes/[id] error:", error);
    return cors(NextResponse.json({ error: "Failed to delete inbox" }, { status: 500 }));
  }
}
