import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { resolveRequestAuth, denyIfSendingOnlyKey, cors } from "@/lib/middleware";
import { query } from "@/lib/database";
import { generateWebhookSecret, WEBHOOK_EVENTS } from "@/lib/outbound-webhooks";
import { assertSafePublicUrl } from "@/lib/ssrf";

const createWebhookSchema = z.object({
  endpoint_url: z.string().url("Please enter a valid HTTPS/HTTP endpoint URL"),
  events: z.array(z.string()).min(1, "Select at least one event"),
  description: z.string().max(255).optional().nullable(),
  enabled: z.boolean().optional().default(true),
});

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

export async function GET(request: NextRequest) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 }));
  }
  const denied = denyIfSendingOnlyKey(auth);
  if (denied) return denied;

  try {
    const result = await query(
      `SELECT w.*,
              (SELECT COUNT(*)::int FROM webhook_deliveries wd WHERE wd.webhook_id = w.id) AS delivery_count,
              (SELECT COUNT(*)::int FROM webhook_deliveries wd WHERE wd.webhook_id = w.id AND wd.success = FALSE) AS failed_count
         FROM webhooks w
        WHERE w.user_id = $1
        ORDER BY w.created_at DESC`,
      [auth.userId]
    );
    const data = result.rows.map((r) => ({
      ...r,
      events: typeof r.events === "string" ? JSON.parse(r.events) : r.events || [],
    }));
    return cors(NextResponse.json({ object: "list", data, available_events: WEBHOOK_EVENTS }));
  } catch (error) {
    console.error("GET /api/webhooks error:", error);
    return cors(NextResponse.json({ error: "Failed to load webhooks" }, { status: 500 }));
  }
}

export async function POST(request: NextRequest) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 }));
  }
  const denied = denyIfSendingOnlyKey(auth);
  if (denied) return denied;

  try {
    const body = createWebhookSchema.parse(await request.json());
    try {
      await assertSafePublicUrl(body.endpoint_url.trim(), {
        allowHttp: process.env.NODE_ENV !== "production",
      });
    } catch (urlErr) {
      return cors(
        NextResponse.json(
          { error: urlErr instanceof Error ? urlErr.message : "Webhook URL is not allowed" },
          { status: 400 }
        )
      );
    }

    const signingSecret = generateWebhookSecret();

    const result = await query(
      `INSERT INTO webhooks (user_id, endpoint_url, signing_secret, events, enabled, description)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [
        auth.userId,
        body.endpoint_url.trim(),
        signingSecret,
        JSON.stringify(body.events),
        body.enabled,
        body.description?.trim() || null,
      ]
    );

    const webhook = { ...result.rows[0], events: body.events, delivery_count: 0, failed_count: 0 };
    return cors(NextResponse.json({ object: "webhook", id: webhook.id, data: webhook }, { status: 201 }));
  } catch (error: unknown) {
    const errObj = error as { issues?: unknown; errors?: unknown; message?: string };
    if ((errObj.issues || errObj.errors)) {
      return cors(NextResponse.json({ error: "Invalid webhook configuration", details: (errObj.issues || errObj.errors) }, { status: 400 }));
    }
    console.error("POST /api/webhooks error:", error);
    return cors(NextResponse.json({ error: "Failed to create webhook" }, { status: 500 }));
  }
}
