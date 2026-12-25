import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/database";
import { resolveRequestAuth, cors, denyIfSendingOnlyKey } from "@/lib/middleware";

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
  const sendingKeyDenied = denyIfSendingOnlyKey(auth);
  if (sendingKeyDenied) return sendingKeyDenied;

  try {
    const { id } = await context.params;
    const res = await query(
      `SELECT m.*,
              i.address AS inbox_address,
              i.display_name AS inbox_display_name,
              i.is_catch_all AS inbox_is_catch_all,
              d.domain AS domain_name,
              d.status AS domain_status
         FROM inbound_messages m
         JOIN inboxes i ON m.inbox_id = i.id
         JOIN domains d ON m.domain_id = d.id
        WHERE m.id = $1 AND m.user_id = $2
        LIMIT 1`,
      [id, auth.userId]
    );

    if (res.rows.length === 0) {
      return cors(NextResponse.json({ error: "Message not found" }, { status: 404 }));
    }

    const msg = res.rows[0];
    if (!msg.is_read && request.nextUrl.searchParams.get("markRead") !== "0") {
      await query("UPDATE inbound_messages SET is_read = TRUE WHERE id = $1", [id]);
      msg.is_read = true;
    }

    // Load thread messages if thread_id exists
    let thread: unknown[] = [];
    if (msg.thread_id) {
      const tRes = await query(
        `SELECT id, direction, from_email, from_name, to_emails, subject, text_content, html_content, received_at
           FROM inbound_messages
          WHERE user_id = $1 AND thread_id = $2 AND folder <> 'trash'
          ORDER BY received_at ASC`,
        [auth.userId, msg.thread_id]
      );
      thread = tRes.rows;
    }

    return cors(NextResponse.json({ success: true, data: { message: msg, thread } }));
  } catch (error) {
    console.error("GET /api/inboxes/messages/[id] error:", error);
    return cors(NextResponse.json({ error: "Failed to load message" }, { status: 500 }));
  }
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
    const validFolders = new Set(["inbox", "sent", "archived", "trash"]);
    const folder = typeof body.folder === "string" && validFolders.has(body.folder) ? body.folder : null;

    const upd = await query(
      `UPDATE inbound_messages
          SET is_read = COALESCE($3, is_read),
              is_starred = COALESCE($4, is_starred),
              folder = COALESCE($5, folder)
        WHERE id = $1 AND user_id = $2
      RETURNING *`,
      [
        id,
        auth.userId,
        typeof body.is_read === "boolean" ? body.is_read : null,
        typeof body.is_starred === "boolean" ? body.is_starred : null,
        folder,
      ]
    );

    if (upd.rows.length === 0) {
      return cors(NextResponse.json({ error: "Message not found" }, { status: 404 }));
    }

    return cors(NextResponse.json({ success: true, data: { message: upd.rows[0] } }));
  } catch (error) {
    console.error("PATCH /api/inboxes/messages/[id] error:", error);
    return cors(NextResponse.json({ error: "Failed to update message" }, { status: 500 }));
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
    await query("DELETE FROM inbound_messages WHERE id = $1 AND user_id = $2", [id, auth.userId]);
    return cors(NextResponse.json({ success: true }));
  } catch (error) {
    console.error("DELETE /api/inboxes/messages/[id] error:", error);
    return cors(NextResponse.json({ error: "Failed to delete message" }, { status: 500 }));
  }
}
