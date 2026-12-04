import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { resolveRequestAuth, cors } from "@/lib/middleware";
import { query } from "@/lib/database";

function safeParseArray<T = string>(value: unknown): T[] {
  if (!value) return [];
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return Array.isArray(value) ? (value as T[]) : [];
}

function safeParseJSON(jsonData: unknown): Record<string, unknown> {
  if (!jsonData) return {};
  if (typeof jsonData === "string") {
    try {
      return JSON.parse(jsonData);
    } catch {
      return {};
    }
  }
  if (typeof jsonData === "object" && jsonData !== null) {
    return jsonData as Record<string, unknown>;
  }
  return {};
}

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await resolveRequestAuth(request);
    if (!auth) {
      return cors(NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 }));
    }

    const { id } = await params;

    const emailResult = await query(
      `SELECT 
        el.*,
        d.domain as domain_name,
        d.user_id as domain_user_id,
        ak.key_name as api_key_name
      FROM email_logs el
      LEFT JOIN domains d ON el.domain_id = d.id
      LEFT JOIN api_keys ak ON el.api_key_id = ak.id
      WHERE el.id = $1`,
      [id]
    );

    if (emailResult.rows.length === 0) {
      return cors(NextResponse.json({ error: "Email not found" }, { status: 404 }));
    }

    const emailData = emailResult.rows[0];
    if (emailData.domain_user_id !== auth.userId) {
      return cors(NextResponse.json({ error: "Email not found" }, { status: 404 }));
    }

    const webhookResult = await query(
      `SELECT id, event_type, event_data, created_at 
       FROM webhook_events 
       WHERE email_log_id = $1 
       ORDER BY created_at DESC`,
      [id]
    );

    const email = {
      ...emailData,
      to_emails: safeParseArray<string>(emailData.to_emails),
      cc_emails: safeParseArray<string>(emailData.cc_emails),
      bcc_emails: safeParseArray<string>(emailData.bcc_emails),
      reply_to: safeParseArray<string>(emailData.reply_to),
      attachments: safeParseArray<unknown>(emailData.attachments),
      tags: safeParseArray<{ name: string; value: string }>(emailData.tags),
      headers: safeParseJSON(emailData.headers),
      domains: {
        domain: emailData.domain_name,
        user_id: emailData.domain_user_id,
      },
      api_keys: emailData.api_key_name ? { key_name: emailData.api_key_name } : null,
      webhook_events: webhookResult.rows.map((row) => ({
        ...row,
        event_data: safeParseJSON(row.event_data),
      })),
    };

    return cors(NextResponse.json({ success: true, data: { email } }));
  } catch (error) {
    console.error("API Error:", error);
    return cors(NextResponse.json({ error: "Internal server error" }, { status: 500 }));
  }
}

const patchEmailSchema = z.object({
  scheduled_at: z.string(),
});

/** Resend-compatible PATCH /api/emails/:id (reschedule a scheduled email) */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await resolveRequestAuth(request);
    if (!auth) {
      return cors(NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 }));
    }

    const { id } = await params;
    const body = patchEmailSchema.parse(await request.json());
    const scheduledDate = new Date(body.scheduled_at);
    if (Number.isNaN(scheduledDate.getTime())) {
      return cors(NextResponse.json({ error: "Invalid scheduled_at timestamp" }, { status: 400 }));
    }

    const result = await query(
      `UPDATE email_logs el
          SET scheduled_at = $1
         FROM domains d
        WHERE el.domain_id = d.id
          AND el.id = $2
          AND d.user_id = $3
          AND el.status = 'scheduled'
        RETURNING el.id, el.scheduled_at`,
      [scheduledDate.toISOString(), id, auth.userId]
    );

    if (result.rows.length === 0) {
      return cors(NextResponse.json({ error: "Scheduled email not found" }, { status: 404 }));
    }

    return cors(NextResponse.json({ object: "email", id: result.rows[0].id, scheduled_at: result.rows[0].scheduled_at }));
  } catch (error) {
    console.error("PATCH /api/emails/[id] error:", error);
    return cors(NextResponse.json({ error: "Failed to update email" }, { status: 400 }));
  }
}
