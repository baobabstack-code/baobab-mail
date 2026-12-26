import { NextRequest, NextResponse } from "next/server";
import { cors, denyIfSendingOnlyKey, resolveRequestAuth } from "@/lib/middleware";
import { query } from "@/lib/database";

export const dynamic = "force-dynamic";

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

/**
 * GET /api/analytics/lifecycle
 * Returns per-automation conversion funnels and workspace contact engagement tier rollups.
 */
export async function GET(request: NextRequest) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 }));
  }
  const sendingKeyDenied = denyIfSendingOnlyKey(auth);
  if (sendingKeyDenied) return sendingKeyDenied;

  try {
    const [autosRes, engagementRes] = await Promise.all([
      query(
        `SELECT a.id,
                a.name,
                a.status,
                a.trigger_event,
                a.exit_event,
                a.enrolled_count,
                a.completed_count,
                COALESCE(a.goal_converted_count, 0)::int AS goal_converted_count,
                COUNT(DISTINCT ae.id) FILTER (WHERE ae.status = 'active')::int AS active_enrollments,
                COUNT(DISTINCT el.id) FILTER (WHERE el.status <> 'failed')::int AS emails_sent,
                COUNT(DISTINCT el.id) FILTER (WHERE el.opened_at IS NOT NULL OR el.last_event IN ('open', 'click'))::int AS opened,
                COUNT(DISTINCT el.id) FILTER (WHERE el.clicked_at IS NOT NULL OR el.last_event = 'click')::int AS clicked
           FROM automations a
           LEFT JOIN automation_enrollments ae ON ae.automation_id = a.id
           LEFT JOIN email_logs el ON el.automation_id = a.id
          WHERE a.user_id = $1
          GROUP BY a.id
          ORDER BY a.created_at DESC`,
        [auth.userId]
      ),
      query(
        `SELECT COUNT(c.id)::int AS total,
                COUNT(c.id) FILTER (WHERE c.engagement_tier = 'new' OR c.engagement_tier IS NULL)::int AS new,
                COUNT(c.id) FILTER (WHERE c.engagement_tier = 'engaged')::int AS engaged,
                COUNT(c.id) FILTER (WHERE c.engagement_tier = 'cooling')::int AS cooling,
                COUNT(c.id) FILTER (WHERE c.engagement_tier = 'inactive')::int AS inactive,
                COUNT(c.id) FILTER (WHERE c.sunset_at IS NOT NULL)::int AS sunset
           FROM contacts c
           JOIN audiences a ON a.id = c.audience_id
          WHERE a.user_id = $1`,
        [auth.userId]
      ),
    ]);

    const automations = autosRes.rows.map((row: Record<string, unknown>) => {
      const enrolled = Number(row.enrolled_count) || 0;
      const goalConverted = Number(row.goal_converted_count) || 0;
      return {
        id: row.id,
        name: row.name,
        status: row.status,
        trigger_event: row.trigger_event,
        exit_event: row.exit_event ?? null,
        enrolled,
        active: Number(row.active_enrollments) || 0,
        completed: Number(row.completed_count) || 0,
        goal_converted: goalConverted,
        conversion_rate: enrolled > 0 ? Number(((goalConverted / enrolled) * 100).toFixed(1)) : 0,
        emails_sent: Number(row.emails_sent) || 0,
        opened: Number(row.opened) || 0,
        clicked: Number(row.clicked) || 0,
      };
    });

    const eng = (engagementRes.rows[0] || {}) as Record<string, unknown>;
    return cors(
      NextResponse.json({
        object: "lifecycle_analytics",
        automations,
        engagement: {
          total: Number(eng.total) || 0,
          new: Number(eng.new) || 0,
          engaged: Number(eng.engaged) || 0,
          cooling: Number(eng.cooling) || 0,
          inactive: Number(eng.inactive) || 0,
          sunset: Number(eng.sunset) || 0,
        },
      })
    );
  } catch (error) {
    console.error("GET /api/analytics/lifecycle error:", error);
    return cors(NextResponse.json({ error: "Failed to load lifecycle analytics" }, { status: 500 }));
  }
}
