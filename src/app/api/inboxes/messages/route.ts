import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/database";
import { resolveRequestAuth, cors, denyIfSendingOnlyKey } from "@/lib/middleware";
import { deliverInboundMessage } from "@/lib/inboxes";

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

/**
 * GET /api/inboxes/messages
 * Query params: inbox_id, domain_id, folder (inbox|sent|archived|trash|all), starred (1), unread (1), q
 */
export async function GET(request: NextRequest) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Authentication required" }, { status: 401 }));
  }
  const sendingKeyDenied = denyIfSendingOnlyKey(auth);
  if (sendingKeyDenied) return sendingKeyDenied;

  try {
    const sp = request.nextUrl.searchParams;
    const inboxId = sp.get("inbox_id") || "";
    const domainId = sp.get("domain_id") || "";
    const folder = sp.get("folder") || "inbox";
    const starred = sp.get("starred") === "1";
    const unread = sp.get("unread") === "1";
    const label = (sp.get("label") || "").trim();
    const assignedTo = (sp.get("assigned_to") || "").trim().toLowerCase();
    const q = (sp.get("q") || "").trim();

    const where: string[] = ["m.user_id = $1"];
    const params: unknown[] = [auth.userId];
    let idx = 2;

    if (inboxId) {
      where.push(`m.inbox_id = $${idx++}`);
      params.push(inboxId);
    }
    if (domainId) {
      where.push(`m.domain_id = $${idx++}`);
      params.push(domainId);
    }
    if (starred) {
      where.push("m.is_starred = TRUE AND m.folder <> 'trash'");
    } else if (folder && folder !== "all") {
      where.push(`m.folder = $${idx++}`);
      params.push(folder);
    } else {
      where.push("m.folder <> 'trash'");
    }
    if (unread) {
      where.push("m.is_read = FALSE");
    }
    if (label) {
      where.push(`$${idx++} = ANY(m.labels)`);
      params.push(label);
    }
    if (assignedTo) {
      where.push(`LOWER(m.assigned_to) = $${idx++}`);
      params.push(assignedTo);
    }
    if (q) {
      where.push(
        `(m.subject ILIKE $${idx} OR m.from_email ILIKE $${idx} OR COALESCE(m.from_name, '') ILIKE $${idx} OR COALESCE(m.text_content, '') ILIKE $${idx})`
      );
      params.push(`%${q}%`);
      idx++;
    }

    const res = await query(
      `SELECT m.id, m.inbox_id, m.domain_id, m.direction, m.from_email, m.from_name, m.to_emails,
              m.subject, LEFT(COALESCE(m.text_content, ''), 180) AS snippet,
              m.folder, m.is_read, m.is_starred, m.labels, m.assigned_to, m.assigned_at,
              m.thread_id, m.received_at,
              i.address AS inbox_address, i.display_name AS inbox_display_name,
              d.domain AS domain_name
         FROM inbound_messages m
         JOIN inboxes i ON m.inbox_id = i.id
         JOIN domains d ON m.domain_id = d.id
        WHERE ${where.join(" AND ")}
        ORDER BY m.received_at DESC
        LIMIT 100`,
      params
    );

    return cors(NextResponse.json({ success: true, data: { messages: res.rows } }));
  } catch (error) {
    console.error("GET /api/inboxes/messages error:", error);
    return cors(NextResponse.json({ error: "Failed to load inbox messages" }, { status: 500 }));
  }
}

/**
 * POST /api/inboxes/messages
 * Allows an authenticated workspace user to simulate a test inbound email into one of their own inboxes.
 */
export async function POST(request: NextRequest) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Authentication required" }, { status: 401 }));
  }
  const sendingKeyDenied = denyIfSendingOnlyKey(auth);
  if (sendingKeyDenied) return sendingKeyDenied;

  try {
    const body = await request.json();
    const inboxId = String(body.inbox_id || "").trim();
    if (!inboxId) {
      return cors(NextResponse.json({ error: "inbox_id is required" }, { status: 400 }));
    }

    const inboxRes = await query(
      `SELECT i.address, i.is_catch_all, d.domain
         FROM inboxes i
         JOIN domains d ON i.domain_id = d.id
        WHERE i.id = $1 AND i.user_id = $2
        LIMIT 1`,
      [inboxId, auth.userId]
    );
    if (inboxRes.rows.length === 0) {
      return cors(NextResponse.json({ error: "Inbox not found" }, { status: 404 }));
    }

    const inbox = inboxRes.rows[0] as { address: string; is_catch_all: boolean; domain: string };
    const toAddress = inbox.is_catch_all ? `hello@${inbox.domain}` : inbox.address;

    const result = await deliverInboundMessage({
      fromEmail: String(body.from_email || "customer@example.com"),
      fromName: String(body.from_name || "Test Customer"),
      toEmails: [toAddress],
      subject: String(body.subject || `Welcome to your ${toAddress} inbox!`),
      text: String(
        body.text ||
          `Hi there,\n\nThis is a simulated inbound message delivered to ${toAddress}.\nYou can reply directly from this mailbox using your verified domain.\n\n— Baobab Mail`
      ),
      html: body.html
        ? String(body.html)
        : `<p>Hi there,</p><p>This is a simulated inbound message delivered to <strong>${toAddress}</strong>.</p><p>You can reply directly from this mailbox using your verified domain.</p><p>— Baobab Mail</p>`,
    });

    return cors(NextResponse.json({ success: true, data: result }, { status: 201 }));
  } catch (error) {
    console.error("POST /api/inboxes/messages error:", error);
    return cors(NextResponse.json({ error: "Failed to simulate inbound message" }, { status: 500 }));
  }
}
