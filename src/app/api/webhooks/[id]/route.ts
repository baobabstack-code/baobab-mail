import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { resolveRequestAuth, denyIfSendingOnlyKey, cors } from "@/lib/middleware";
import { query } from "@/lib/database";
import { assertSafePublicUrl } from "@/lib/ssrf";

const updateWebhookSchema = z.object({
  endpoint_url: z.string().url().optional(),
  events: z.array(z.string()).min(1).optional(),
  enabled: z.boolean().optional(),
  description: z.string().max(255).optional().nullable(),
});

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 }));
  }
  const denied = denyIfSendingOnlyKey(auth);
  if (denied) return denied;
  const { id } = await params;

  const result = await query("SELECT * FROM webhooks WHERE id = $1 AND user_id = $2", [id, auth.userId]);
  if (result.rows.length === 0) {
    return cors(NextResponse.json({ error: "Webhook not found" }, { status: 404 }));
  }
  const wh = result.rows[0];
  wh.events = typeof wh.events === "string" ? JSON.parse(wh.events) : wh.events || [];
  return cors(NextResponse.json({ object: "webhook", id, data: wh }));
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 }));
  }
  const denied = denyIfSendingOnlyKey(auth);
  if (denied) return denied;
  const { id } = await params;

  try {
    const existing = await query("SELECT * FROM webhooks WHERE id = $1 AND user_id = $2", [id, auth.userId]);
    if (existing.rows.length === 0) {
      return cors(NextResponse.json({ error: "Webhook not found" }, { status: 404 }));
    }
    const cur = existing.rows[0];
    const body = updateWebhookSchema.parse(await request.json());

    if (body.endpoint_url !== undefined) {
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
    }

    const nextEvents =
      body.events ?? (typeof cur.events === "string" ? JSON.parse(cur.events) : cur.events || []);

    const result = await query(
      `UPDATE webhooks
          SET endpoint_url = $1,
              events = $2,
              enabled = $3,
              description = $4
        WHERE id = $5 AND user_id = $6
        RETURNING *`,
      [
        body.endpoint_url?.trim() ?? cur.endpoint_url,
        JSON.stringify(nextEvents),
        body.enabled !== undefined ? body.enabled : cur.enabled,
        body.description !== undefined ? body.description : cur.description,
        id,
        auth.userId,
      ]
    );

    const updated = { ...result.rows[0], events: nextEvents };
    return cors(NextResponse.json({ object: "webhook", id, data: updated }));
  } catch (error) {
    console.error("PATCH /api/webhooks/[id] error:", error);
    return cors(NextResponse.json({ error: "Failed to update webhook" }, { status: 400 }));
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 }));
  }
  const denied = denyIfSendingOnlyKey(auth);
  if (denied) return denied;
  const { id } = await params;

  const result = await query("DELETE FROM webhooks WHERE id = $1 AND user_id = $2 RETURNING id", [id, auth.userId]);
  if (result.rows.length === 0) {
    return cors(NextResponse.json({ error: "Webhook not found" }, { status: 404 }));
  }
  return cors(NextResponse.json({ object: "webhook", id, deleted: true }));
}
