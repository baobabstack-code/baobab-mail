import { NextRequest, NextResponse } from "next/server";
import { resolveRequestAuth, cors } from "@/lib/middleware";
import { query } from "@/lib/database";

const RANGE_MAP: Record<string, { interval: string; trunc: string; buckets: number }> = {
  "24h": { interval: "24 hours", trunc: "hour", buckets: 24 },
  "7d": { interval: "7 days", trunc: "day", buckets: 7 },
  "30d": { interval: "30 days", trunc: "day", buckets: 30 },
  "90d": { interval: "90 days", trunc: "day", buckets: 90 },
};

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

export async function GET(request: NextRequest) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 }));
  }

  try {
    const { searchParams } = new URL(request.url);
    const rangeKey = searchParams.get("range") || "7d";
    const domainId = searchParams.get("domain_id") || "";
    const cfg = RANGE_MAP[rangeKey] ?? RANGE_MAP["7d"];

    const domRes = await query("SELECT id, domain FROM domains WHERE user_id = $1", [auth.userId]);
    const userDomainIds = domRes.rows.map((r) => r.id);

    if (userDomainIds.length === 0) {
      return cors(
        NextResponse.json({
          success: true,
          data: {
            range: rangeKey,
            summary: {
              total: 0,
              sent: 0,
              delivered: 0,
              bounced: 0,
              complained: 0,
              failed: 0,
              scheduled: 0,
              opened: 0,
              clicked: 0,
              deliveryRate: 0,
              bounceRate: 0,
              complaintRate: 0,
              openRate: 0,
              clickRate: 0,
            },
            series: [],
            byDomain: [],
          },
        })
      );
    }

    const filterDomainIds = domainId && userDomainIds.includes(domainId) ? [domainId] : userDomainIds;

    const [summaryRes, seriesRes, byDomainRes] = await Promise.all([
      query(
        `SELECT
           COUNT(*)::int AS total,
           COUNT(*) FILTER (WHERE status IN ('sent', 'delivered'))::int AS sent,
           COUNT(*) FILTER (WHERE status = 'delivered')::int AS delivered,
           COUNT(*) FILTER (WHERE status = 'bounced')::int AS bounced,
           COUNT(*) FILTER (WHERE status = 'complained')::int AS complained,
           COUNT(*) FILTER (WHERE status = 'failed')::int AS failed,
           COUNT(*) FILTER (WHERE status = 'scheduled')::int AS scheduled,
           COUNT(*) FILTER (WHERE opened_at IS NOT NULL)::int AS opened,
           COUNT(*) FILTER (WHERE clicked_at IS NOT NULL)::int AS clicked
         FROM email_logs
        WHERE domain_id = ANY($1)
          AND created_at >= NOW() - $2::interval`,
        [filterDomainIds, cfg.interval]
      ),
      query(
        `SELECT
           date_trunc($3, created_at) AS bucket,
           COUNT(*)::int AS total,
           COUNT(*) FILTER (WHERE status = 'delivered')::int AS delivered,
           COUNT(*) FILTER (WHERE status = 'sent')::int AS sent,
           COUNT(*) FILTER (WHERE status = 'bounced')::int AS bounced,
           COUNT(*) FILTER (WHERE status = 'complained')::int AS complained,
           COUNT(*) FILTER (WHERE status = 'failed')::int AS failed
         FROM email_logs
        WHERE domain_id = ANY($1)
          AND created_at >= NOW() - $2::interval
        GROUP BY bucket
        ORDER BY bucket ASC`,
        [filterDomainIds, cfg.interval, cfg.trunc]
      ),
      query(
        `SELECT
           d.id AS domain_id,
           d.domain,
           COUNT(el.id)::int AS total,
           COUNT(el.id) FILTER (WHERE el.status = 'delivered')::int AS delivered,
           COUNT(el.id) FILTER (WHERE el.status = 'bounced')::int AS bounced,
           COUNT(el.id) FILTER (WHERE el.status = 'complained')::int AS complained,
           COUNT(el.id) FILTER (WHERE el.status = 'failed')::int AS failed
         FROM domains d
         LEFT JOIN email_logs el
           ON el.domain_id = d.id AND el.created_at >= NOW() - $2::interval
        WHERE d.id = ANY($1)
        GROUP BY d.id, d.domain
        ORDER BY total DESC`,
        [filterDomainIds, cfg.interval]
      ),
    ]);

    const s = summaryRes.rows[0] || {};
    const total = Number(s.total || 0);
    const delivered = Number(s.delivered || 0);
    const sent = Number(s.sent || 0);
    const bounced = Number(s.bounced || 0);
    const complained = Number(s.complained || 0);
    const failed = Number(s.failed || 0);
    const scheduled = Number(s.scheduled || 0);
    const opened = Number(s.opened || 0);
    const clicked = Number(s.clicked || 0);

    const denom = total > 0 ? total : 1;
    const deliveredOrSent = Math.max(delivered, sent, 1);

    return cors(
      NextResponse.json({
        success: true,
        data: {
          range: rangeKey,
          summary: {
            total,
            sent,
            delivered,
            bounced,
            complained,
            failed,
            scheduled,
            opened,
            clicked,
            deliveryRate: total > 0 ? Number((((delivered || sent) / denom) * 100).toFixed(1)) : 0,
            bounceRate: total > 0 ? Number(((bounced / denom) * 100).toFixed(2)) : 0,
            complaintRate: total > 0 ? Number(((complained / denom) * 100).toFixed(2)) : 0,
            openRate: total > 0 ? Number(((opened / deliveredOrSent) * 100).toFixed(1)) : 0,
            clickRate: total > 0 ? Number(((clicked / deliveredOrSent) * 100).toFixed(1)) : 0,
          },
          series: seriesRes.rows,
          byDomain: byDomainRes.rows,
        },
      })
    );
  } catch (error) {
    console.error("GET /api/metrics error:", error);
    return cors(NextResponse.json({ error: "Failed to load metrics" }, { status: 500 }));
  }
}
