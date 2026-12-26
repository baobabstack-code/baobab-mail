import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { resolveRequestAuth, cors, denyIfSendingOnlyKey } from "@/lib/middleware";
import { query } from "@/lib/database";

const updateSchema = z.object({
  name: z.string().min(1).max(255).optional(),
  sunset_enabled: z.boolean().optional(),
  sunset_after_days: z.number().int().min(7).max(365).optional(),
  sunset_min_sends: z.number().int().min(1).max(100).optional(),
  sunset_action: z.enum(["tag_inactive", "unsubscribe"]).optional(),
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
  const { id } = await params;

  try {
    const result = await query(
      `SELECT a.*,
              COUNT(c.id)::int AS contact_count,
              COUNT(c.id) FILTER (WHERE c.unsubscribed = TRUE)::int AS unsubscribed_count,
              COUNT(c.id) FILTER (WHERE c.engagement_tier = 'engaged')::int AS engaged_count,
              COUNT(c.id) FILTER (WHERE c.engagement_tier = 'cooling')::int AS cooling_count,
              COUNT(c.id) FILTER (WHERE c.engagement_tier = 'inactive')::int AS inactive_count
         FROM audiences a
         LEFT JOIN contacts c ON c.audience_id = a.id
        WHERE a.id = $1 AND a.user_id = $2
        GROUP BY a.id`,
      [id, auth.userId]
    );
    if (result.rows.length === 0) {
      return cors(NextResponse.json({ error: "Audience not found" }, { status: 404 }));
    }
    return cors(NextResponse.json({ object: "audience", ...result.rows[0], data: result.rows[0] }));
  } catch (error) {
    console.error("GET /api/audiences/[id] error:", error);
    return cors(NextResponse.json({ error: "Internal server error" }, { status: 500 }));
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 }));
  }
  const sendingKeyDenied = denyIfSendingOnlyKey(auth);
  if (sendingKeyDenied) return sendingKeyDenied;
  const { id } = await params;

  try {
    const body = updateSchema.parse(await request.json());
    const existingRes = await query(
      "SELECT * FROM audiences WHERE id = $1 AND user_id = $2 LIMIT 1",
      [id, auth.userId]
    );
    if (existingRes.rows.length === 0) {
      return cors(NextResponse.json({ error: "Audience not found" }, { status: 404 }));
    }
    const cur = existingRes.rows[0];
    const result = await query(
      `UPDATE audiences
          SET name = $1,
              sunset_enabled = $2,
              sunset_after_days = $3,
              sunset_min_sends = $4,
              sunset_action = $5
        WHERE id = $6 AND user_id = $7
        RETURNING *`,
      [
        body.name !== undefined ? body.name.trim() : cur.name,
        body.sunset_enabled !== undefined ? body.sunset_enabled : Boolean(cur.sunset_enabled),
        body.sunset_after_days !== undefined ? body.sunset_after_days : Number(cur.sunset_after_days) || 90,
        body.sunset_min_sends !== undefined ? body.sunset_min_sends : Number(cur.sunset_min_sends) || 3,
        body.sunset_action !== undefined ? body.sunset_action : cur.sunset_action || "tag_inactive",
        id,
        auth.userId,
      ]
    );
    return cors(NextResponse.json({ object: "audience", ...result.rows[0], data: result.rows[0] }));
  } catch (error) {
    console.error("PATCH /api/audiences/[id] error:", error);
    return cors(NextResponse.json({ error: "Failed to update audience" }, { status: 400 }));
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
  const sendingKeyDenied = denyIfSendingOnlyKey(auth);
  if (sendingKeyDenied) return sendingKeyDenied;
  const { id } = await params;

  try {
    const result = await query(
      `DELETE FROM audiences WHERE id = $1 AND user_id = $2 RETURNING id`,
      [id, auth.userId]
    );
    if (result.rows.length === 0) {
      return cors(NextResponse.json({ error: "Audience not found" }, { status: 404 }));
    }
    return cors(NextResponse.json({ object: "audience", id, deleted: true }));
  } catch (error) {
    console.error("DELETE /api/audiences/[id] error:", error);
    return cors(NextResponse.json({ error: "Internal server error" }, { status: 500 }));
  }
}
