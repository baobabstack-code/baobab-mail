import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { resolveRequestAuth, cors, denyIfSendingOnlyKey } from "@/lib/middleware";
import { query } from "@/lib/database";

const updateSchema = z.object({
  name: z.string().min(1).max(255),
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
              COUNT(c.id) FILTER (WHERE c.unsubscribed = TRUE)::int AS unsubscribed_count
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
    const { name } = updateSchema.parse(await request.json());
    const result = await query(
      `UPDATE audiences SET name = $1 WHERE id = $2 AND user_id = $3 RETURNING *`,
      [name.trim(), id, auth.userId]
    );
    if (result.rows.length === 0) {
      return cors(NextResponse.json({ error: "Audience not found" }, { status: 404 }));
    }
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
