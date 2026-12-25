import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/database";
import { ensureDefaultInboxesForUser } from "@/lib/inboxes";
import { resolveRequestAuth, cors, denyIfSendingOnlyKey } from "@/lib/middleware";
import { assertCanCreateInbox, QuotaExceededError } from "@/lib/plans";

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

/**
 * GET /api/inboxes
 * Lists all domain-linked inboxes owned by the authenticated user with unread & total counts.
 * Automatically creates a default Catch-All inbox for any domain that has no inbox yet.
 */
export async function GET(request: NextRequest) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Authentication required" }, { status: 401 }));
  }
  const sendingKeyDenied = denyIfSendingOnlyKey(auth);
  if (sendingKeyDenied) return sendingKeyDenied;

  try {
    await ensureDefaultInboxesForUser(auth.userId);
    const res = await query(
      `SELECT i.*,
              d.domain AS domain_name,
              d.status AS domain_status,
              COALESCE(stats.unread_count, 0)::int AS unread_count,
              COALESCE(stats.total_count, 0)::int AS total_count
         FROM inboxes i
         JOIN domains d ON i.domain_id = d.id
         LEFT JOIN (
           SELECT inbox_id,
                  COUNT(*) FILTER (WHERE folder = 'inbox' AND is_read = FALSE) AS unread_count,
                  COUNT(*) FILTER (WHERE folder <> 'trash') AS total_count
             FROM inbound_messages
            GROUP BY inbox_id
         ) stats ON stats.inbox_id = i.id
        WHERE i.user_id = $1
        ORDER BY d.domain ASC, i.is_catch_all ASC, i.local_part ASC`,
      [auth.userId]
    );

    const totalUnread = res.rows.reduce(
      (sum: number, row: { unread_count?: number }) => sum + Number(row.unread_count || 0),
      0
    );

    return cors(
      NextResponse.json({
        success: true,
        data: {
          inboxes: res.rows,
          totalUnread,
        },
      })
    );
  } catch (error) {
    console.error("GET /api/inboxes error:", error);
    return cors(NextResponse.json({ error: "Failed to load inboxes" }, { status: 500 }));
  }
}

/**
 * POST /api/inboxes
 * Creates a new inbox (e.g. support@yourdomain.com or catch-all *@yourdomain.com) linked to a domain.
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
    const domainId = String(body.domain_id || "").trim();
    const isCatchAll = Boolean(body.is_catch_all) || String(body.local_part || "").trim() === "*";
    const rawLocal = isCatchAll ? "*" : String(body.local_part || "").trim().toLowerCase();
    const displayName = String(body.display_name || "").trim();
    const forwardTo = body.forward_to ? String(body.forward_to).trim().toLowerCase() : null;
    const autoReplyEnabled = Boolean(body.auto_reply_enabled);
    const autoReplySubject = body.auto_reply_subject ? String(body.auto_reply_subject).trim() : null;
    const autoReplyBody = body.auto_reply_body ? String(body.auto_reply_body).trim() : null;

    if (!domainId) {
      return cors(NextResponse.json({ error: "Select a domain to link this inbox to." }, { status: 400 }));
    }

    if (!isCatchAll && !/^[a-z0-9](?:[a-z0-9._+-]{0,62}[a-z0-9])?$/i.test(rawLocal)) {
      return cors(
        NextResponse.json(
          { error: "Enter a valid mailbox name (e.g. hello, support, billing) or enable Catch-All." },
          { status: 400 }
        )
      );
    }

    if (forwardTo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(forwardTo)) {
      return cors(NextResponse.json({ error: "Forwarding address must be a valid email." }, { status: 400 }));
    }

    const domRes = await query("SELECT id, domain, status FROM domains WHERE id = $1 AND user_id = $2 LIMIT 1", [
      domainId,
      auth.userId,
    ]);
    if (domRes.rows.length === 0) {
      return cors(NextResponse.json({ error: "Domain not found in your workspace." }, { status: 404 }));
    }

    const dom = domRes.rows[0] as { id: string; domain: string; status: string };
    const address = `${rawLocal}@${dom.domain.toLowerCase()}`;

    const existing = await query("SELECT id FROM inboxes WHERE LOWER(address) = LOWER($1) LIMIT 1", [address]);
    if (existing.rows.length > 0) {
      return cors(NextResponse.json({ error: `Inbox ${address} already exists.` }, { status: 409 }));
    }

    await assertCanCreateInbox(auth.userId);

    const ins = await query(
      `INSERT INTO inboxes
         (user_id, domain_id, local_part, address, display_name, is_catch_all, forward_to, auto_reply_enabled, auto_reply_subject, auto_reply_body, is_active)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,TRUE)
       RETURNING *`,
      [
        auth.userId,
        dom.id,
        rawLocal,
        address,
        displayName,
        isCatchAll,
        forwardTo,
        autoReplyEnabled,
        autoReplySubject,
        autoReplyBody,
      ]
    );

    return cors(
      NextResponse.json(
        {
          success: true,
          data: {
            inbox: {
              ...ins.rows[0],
              domain_name: dom.domain,
              domain_status: dom.status,
              unread_count: 0,
              total_count: 0,
            },
          },
        },
        { status: 201 }
      )
    );
  } catch (error) {
    if (error instanceof QuotaExceededError) {
      return cors(NextResponse.json({ error: error.message }, { status: 429 }));
    }
    console.error("POST /api/inboxes error:", error);
    return cors(NextResponse.json({ error: "Failed to create inbox" }, { status: 500 }));
  }
}
