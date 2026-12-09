import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/database";
import { cors } from "@/lib/middleware";
import { requireAdminActor } from "@/lib/admin-portal";

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

/** GET /api/admin/users — Search and list all workspace users with plans, usage, and assigned admin roles. */
export async function GET(request: NextRequest) {
  const actor = await requireAdminActor(request, "users:read");
  if (!actor) {
    return cors(NextResponse.json({ error: "Forbidden" }, { status: 403 }));
  }

  try {
    const q = (request.nextUrl.searchParams.get("q") || "").trim().toLowerCase();
    const params: unknown[] = [];
    let where = "";
    if (q) {
      params.push(`%${q}%`);
      where = `WHERE LOWER(u.email) LIKE $1 OR LOWER(COALESCE(u.name, '')) LIKE $1`;
    }

    const res = await query(
      `SELECT u.id, u.email, u.name, u.plan, u.subscription_status, u.email_verified, u.is_admin,
              u.custom_monthly_limit, COALESCE(u.is_suspended, FALSE) AS is_suspended, u.created_at,
              COALESCE(d.domain_count, 0)::int AS domain_count,
              COALESCE(i.inbox_count, 0)::int AS inbox_count,
              COALESCE(e.emails_30d, 0)::int AS emails_30d,
              COALESCE(r.roles, '[]'::jsonb) AS roles
         FROM users u
         LEFT JOIN LATERAL (
           SELECT COUNT(*)::int AS domain_count FROM domains WHERE user_id = u.id
         ) d ON TRUE
         LEFT JOIN LATERAL (
           SELECT COUNT(*)::int AS inbox_count FROM inboxes WHERE user_id = u.id
         ) i ON TRUE
         LEFT JOIN LATERAL (
           SELECT COUNT(*)::int AS emails_30d
             FROM email_logs el
             JOIN domains dom ON dom.id = el.domain_id
            WHERE dom.user_id = u.id AND el.created_at >= NOW() - INTERVAL '30 days'
         ) e ON TRUE
         LEFT JOIN LATERAL (
           SELECT jsonb_agg(jsonb_build_object('id', ar.id, 'name', ar.name)) AS roles
             FROM user_admin_roles uar
             JOIN admin_roles ar ON ar.id = uar.role_id
            WHERE uar.user_id = u.id
         ) r ON TRUE
         ${where}
        ORDER BY u.created_at DESC
        LIMIT 200`,
      params
    );

    return cors(NextResponse.json({ success: true, data: res.rows }));
  } catch (error) {
    console.error("GET /api/admin/users error:", error);
    return cors(NextResponse.json({ error: "Failed to load users" }, { status: 500 }));
  }
}
