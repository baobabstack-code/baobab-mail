import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/database";
import { cors } from "@/lib/middleware";
import { ensureAdminPortalTables, requireAdminActor } from "@/lib/admin-portal";

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

export async function GET(request: NextRequest) {
  const actor = await requireAdminActor(request);
  if (!actor) {
    return cors(NextResponse.json({ error: "Super Admin access required" }, { status: 403 }));
  }

  try {
    await ensureAdminPortalTables();

    const [
      usersRes,
      domainsRes,
      inboxesRes,
      emailsRes,
      campaignsRes,
      paymentsRes,
      recentUsersRes,
      recentPaymentsRes,
    ] = await Promise.all([
      query(`SELECT
        COUNT(*)::int AS total_users,
        COUNT(*) FILTER (WHERE email_verified = TRUE)::int AS verified_users,
        COUNT(*) FILTER (WHERE plan IN ('pro', 'scale', 'enterprise'))::int AS paid_users,
        COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '7 days')::int AS new_users_7d
      FROM users`),
      query(`SELECT
        COUNT(*)::int AS total_domains,
        COUNT(*) FILTER (WHERE status = 'verified')::int AS verified_domains
      FROM domains`),
      query(`SELECT COUNT(*)::int AS total_inboxes FROM inboxes`).catch(() => ({ rows: [{ total_inboxes: 0 }] })),
      query(`SELECT
        COUNT(*)::int AS emails_30d,
        COUNT(*) FILTER (WHERE status = 'delivered' OR last_event = 'delivery')::int AS delivered_30d,
        COUNT(*) FILTER (WHERE status = 'bounced' OR last_event = 'bounce')::int AS bounced_30d
      FROM email_logs WHERE created_at >= NOW() - INTERVAL '30 days'`),
      query(`SELECT COUNT(*)::int AS total_campaigns FROM broadcasts`).catch(() => ({ rows: [{ total_campaigns: 0 }] })),
      query(`SELECT
        COUNT(*)::int AS total_transactions,
        COUNT(*) FILTER (WHERE status = 'SUCCESS')::int AS successful_transactions,
        COALESCE(SUM(amount) FILTER (WHERE status = 'SUCCESS'), 0)::numeric(12,2) AS total_revenue_usd
      FROM pesepay_transactions`).catch(() => ({
        rows: [{ total_transactions: 0, successful_transactions: 0, total_revenue_usd: "0.00" }],
      })),
      query(
        `SELECT id, email, name, plan, email_verified, created_at
           FROM users ORDER BY created_at DESC LIMIT 8`
      ),
      query(
        `SELECT p.id, p.reference_number, p.purpose, p.target_plan, p.amount, p.currency, p.status, p.payment_mode, p.created_at, u.email AS user_email
           FROM pesepay_transactions p
           LEFT JOIN users u ON u.id = p.user_id
          ORDER BY p.created_at DESC
          LIMIT 25`
      ).catch(() => ({ rows: [] })),
    ]);

    const canReadUsers = actor.isOwnerSuperAdmin || actor.permissions.includes("*") || actor.permissions.includes("users:read");
    const canReadPayments = actor.isOwnerSuperAdmin || actor.permissions.includes("*") || actor.permissions.includes("payments:read");

    const stats = {
      ...usersRes.rows[0],
      ...domainsRes.rows[0],
      ...inboxesRes.rows[0],
      ...emailsRes.rows[0],
      ...campaignsRes.rows[0],
      ...(canReadPayments
        ? paymentsRes.rows[0]
        : { total_transactions: 0, successful_transactions: 0, total_revenue_usd: null }),
    };

    return cors(
      NextResponse.json({
        success: true,
        data: {
          actor,
          stats,
          recentUsers: canReadUsers ? recentUsersRes.rows : [],
          recentPayments: canReadPayments ? recentPaymentsRes.rows : [],
        },
      })
    );
  } catch (error) {
    console.error("GET /api/admin/overview error:", error);
    return cors(NextResponse.json({ error: "Failed to load admin overview" }, { status: 500 }));
  }
}
