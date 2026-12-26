import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { resolveRequestAuth, cors, denyIfSendingOnlyKey } from "@/lib/middleware";
import { query } from "@/lib/database";

const abConfigSchema = z.object({
  variant_b_subject: z.string().trim().min(1).max(500),
  variant_b_html_content: z.string().optional().nullable(),
  variant_b_text_content: z.string().optional().nullable(),
  test_percent: z.number().int().min(10).max(50).optional().default(20),
  winner_metric: z.enum(["open_rate", "click_rate"]).optional().default("open_rate"),
  wait_hours: z.number().int().min(1).max(72).optional().default(4),
});

const createBroadcastSchema = z.object({
  name: z.string().min(1, "Broadcast name is required").max(255),
  audience_id: z.string().uuid().optional().nullable(),
  segment_id: z.string().uuid().optional().nullable(),
  from_email: z.string().max(255).optional().default(""),
  reply_to: z.string().max(255).optional().nullable(),
  subject: z.string().max(500).optional().default(""),
  preview_text: z.string().max(500).optional().nullable(),
  html_content: z.string().optional().default(""),
  text_content: z.string().optional().nullable(),
  scheduled_at: z.string().optional().nullable(),
  ab_test_enabled: z.boolean().optional().default(false),
  ab_config: abConfigSchema.optional().nullable(),
});

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

export async function GET(request: NextRequest) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 }));
  }

  try {
    const result = await query(
      `SELECT b.*,
              a.name AS audience_name,
              s.name AS segment_name,
              COALESCE(c_stats.active_contacts, 0)::int AS audience_contact_count,
              COALESCE(l_stats.delivered_count, 0)::int AS delivered_count,
              COALESCE(l_stats.opened_count, 0)::int AS opened_count,
              COALESCE(l_stats.clicked_count, 0)::int AS clicked_count,
              COALESCE(l_stats.bounced_count, 0)::int AS bounced_count,
              COALESCE(l_stats.complained_count, 0)::int AS complained_count,
              COALESCE(l_stats.variant_a_sent, 0)::int AS variant_a_sent,
              COALESCE(l_stats.variant_a_opened, 0)::int AS variant_a_opened,
              COALESCE(l_stats.variant_a_clicked, 0)::int AS variant_a_clicked,
              COALESCE(l_stats.variant_b_sent, 0)::int AS variant_b_sent,
              COALESCE(l_stats.variant_b_opened, 0)::int AS variant_b_opened,
              COALESCE(l_stats.variant_b_clicked, 0)::int AS variant_b_clicked
         FROM broadcasts b
         LEFT JOIN audiences a ON b.audience_id = a.id
         LEFT JOIN segments s ON b.segment_id = s.id
         LEFT JOIN LATERAL (
           SELECT COUNT(*)::int AS active_contacts
             FROM contacts c
            WHERE c.audience_id = b.audience_id AND c.unsubscribed = FALSE
         ) c_stats ON TRUE
         LEFT JOIN LATERAL (
           SELECT
             COUNT(*) FILTER (WHERE el.status IN ('delivered', 'opened', 'clicked') OR el.last_event IN ('delivery', 'open', 'click'))::int AS delivered_count,
             COUNT(*) FILTER (WHERE el.opened_at IS NOT NULL OR el.last_event IN ('open', 'click'))::int AS opened_count,
             COUNT(*) FILTER (WHERE el.clicked_at IS NOT NULL OR el.last_event = 'click')::int AS clicked_count,
             COUNT(*) FILTER (WHERE el.status = 'bounced' OR el.last_event = 'bounce')::int AS bounced_count,
             COUNT(*) FILTER (WHERE el.status = 'complained' OR el.last_event = 'complaint')::int AS complained_count,
             COUNT(*) FILTER (WHERE el.ab_variant = 'A' AND el.status <> 'failed')::int AS variant_a_sent,
             COUNT(*) FILTER (WHERE el.ab_variant = 'A' AND (el.opened_at IS NOT NULL OR el.last_event IN ('open', 'click')))::int AS variant_a_opened,
             COUNT(*) FILTER (WHERE el.ab_variant = 'A' AND (el.clicked_at IS NOT NULL OR el.last_event = 'click'))::int AS variant_a_clicked,
             COUNT(*) FILTER (WHERE el.ab_variant = 'B' AND el.status <> 'failed')::int AS variant_b_sent,
             COUNT(*) FILTER (WHERE el.ab_variant = 'B' AND (el.opened_at IS NOT NULL OR el.last_event IN ('open', 'click')))::int AS variant_b_opened,
             COUNT(*) FILTER (WHERE el.ab_variant = 'B' AND (el.clicked_at IS NOT NULL OR el.last_event = 'click'))::int AS variant_b_clicked
             FROM email_logs el
            WHERE el.broadcast_id = b.id
         ) l_stats ON TRUE
        WHERE b.user_id = $1
        ORDER BY b.created_at DESC`,
      [auth.userId]
    );
    return cors(NextResponse.json({ object: "list", data: result.rows }));
  } catch (error) {
    console.error("GET /api/broadcasts error:", error);
    return cors(NextResponse.json({ error: "Failed to load broadcasts" }, { status: 500 }));
  }
}

export async function POST(request: NextRequest) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 }));
  }
  const sendingKeyDenied = denyIfSendingOnlyKey(auth);
  if (sendingKeyDenied) return sendingKeyDenied;

  try {
    const body = createBroadcastSchema.parse(await request.json());
    const status = body.scheduled_at ? "scheduled" : "draft";
    const abEnabled = Boolean(body.ab_test_enabled && body.ab_config?.variant_b_subject);

    const result = await query(
      `INSERT INTO broadcasts (
        user_id, audience_id, segment_id, name, from_email, reply_to, subject, preview_text,
        html_content, text_content, status, scheduled_at, ab_test_enabled, ab_config
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb)
      RETURNING *`,
      [
        auth.userId,
        body.audience_id || null,
        body.segment_id || null,
        body.name.trim(),
        body.from_email.trim(),
        body.reply_to?.trim() || null,
        body.subject,
        body.preview_text || null,
        body.html_content,
        body.text_content || "",
        status,
        body.scheduled_at || null,
        abEnabled,
        abEnabled && body.ab_config ? JSON.stringify({ ...body.ab_config, phase: "draft" }) : null,
      ]
    );

    const broadcast = result.rows[0];
    return cors(NextResponse.json({ object: "broadcast", id: broadcast.id, data: broadcast }, { status: 201 }));
  } catch (error: unknown) {
    const errObj = error as { issues?: unknown; errors?: unknown; message?: string };
    if ((errObj.issues || errObj.errors)) {
      return cors(NextResponse.json({ error: "Invalid broadcast data", details: (errObj.issues || errObj.errors) }, { status: 400 }));
    }
    console.error("POST /api/broadcasts error:", error);
    return cors(NextResponse.json({ error: "Failed to create broadcast" }, { status: 500 }));
  }
}
