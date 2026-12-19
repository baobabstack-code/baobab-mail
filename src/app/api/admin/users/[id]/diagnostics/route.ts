import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/database";
import { cors } from "@/lib/middleware";
import { requireAdminActor } from "@/lib/admin-portal";

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const actor = await requireAdminActor(request, "users:read");
  if (!actor) {
    return cors(NextResponse.json({ error: "Forbidden" }, { status: 403 }));
  }

  const { id } = await params;

  try {
    const userRes = await query(
      `SELECT id, email, name, plan, email_verified, is_admin,
              custom_monthly_limit, COALESCE(is_suspended, FALSE) AS is_suspended,
              subscription_status, created_at
         FROM users
        WHERE id = $1
        LIMIT 1`,
      [id]
    );
    if (userRes.rows.length === 0) {
      return cors(NextResponse.json({ error: "User not found" }, { status: 404 }));
    }

    const [domainsRes, inboxesRes, apiKeysRes, emailsRes, apiLogsRes, webhooksRes, paymentsRes] =
      await Promise.all([
        query(
          `SELECT id, domain, status, created_at
             FROM domains
            WHERE user_id = $1
            ORDER BY created_at DESC`,
          [id]
        ),
        query(
          `SELECT i.id, i.address, i.display_name, i.is_active, i.created_at,
                  (SELECT COUNT(*)::int FROM inbound_messages m WHERE m.inbox_id = i.id) AS message_count
             FROM inboxes i
            WHERE i.user_id = $1
            ORDER BY i.created_at DESC`,
          [id]
        ).catch(() => ({ rows: [] })),
        query(
          `SELECT id, key_name, key_prefix, TRUE AS is_active, permission_level, last_used_at, created_at
             FROM api_keys
            WHERE user_id = $1
            ORDER BY created_at DESC`,
          [id]
        ),
        query(
          `SELECT el.id, el.from_email, el.to_emails, el.subject, el.status,
                  el.error_message, el.created_at, d.domain AS domain_name
             FROM email_logs el
             JOIN domains d ON d.id = el.domain_id
            WHERE d.user_id = $1
            ORDER BY el.created_at DESC
            LIMIT 25`,
          [id]
        ),
        query(
          `SELECT id, method, endpoint, status_code, duration_ms, request_body, response_body, created_at
             FROM api_request_logs
            WHERE user_id = $1
            ORDER BY created_at DESC
            LIMIT 25`,
          [id]
        ).catch(() => ({ rows: [] })),
        query(
          `SELECT id, endpoint_url, enabled, events, description, created_at
             FROM webhooks
            WHERE user_id = $1
            ORDER BY created_at DESC`,
          [id]
        ).catch(() => ({ rows: [] })),
        query(
          `SELECT id, reference_number, purpose, target_plan, amount, currency, status, payment_mode, created_at
             FROM pesepay_transactions
            WHERE user_id = $1
            ORDER BY created_at DESC
            LIMIT 15`,
          [id]
        ).catch(() => ({ rows: [] })),
      ]);

    return cors(
      NextResponse.json({
        success: true,
        data: {
          user: userRes.rows[0],
          domains: domainsRes.rows,
          inboxes: inboxesRes.rows,
          apiKeys: apiKeysRes.rows,
          recentEmails: emailsRes.rows,
          recentApiLogs: apiLogsRes.rows,
          webhooks: webhooksRes.rows,
          payments: paymentsRes.rows,
        },
      })
    );
  } catch (error) {
    console.error("GET /api/admin/users/[id]/diagnostics error:", error);
    return cors(NextResponse.json({ error: "Failed to load user diagnostics" }, { status: 500 }));
  }
}
