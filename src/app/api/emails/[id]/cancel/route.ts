import { NextRequest, NextResponse } from "next/server";
import { resolveRequestAuth, cors } from "@/lib/middleware";
import { query } from "@/lib/database";

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

/** Cancel a scheduled email: POST /api/emails/:id/cancel */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await resolveRequestAuth(request);
    if (!auth) {
      return cors(NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 }));
    }

    const { id } = await params;

    const result = await query(
      `UPDATE email_logs el
          SET status = 'cancelled', last_event = 'cancelled', cancelled_at = NOW()
         FROM domains d
        WHERE el.domain_id = d.id
          AND el.id = $1
          AND d.user_id = $2
          AND el.status = 'scheduled'
        RETURNING el.id`,
      [id, auth.userId]
    );

    if (result.rows.length === 0) {
      return cors(NextResponse.json({ error: "Scheduled email not found or already sent" }, { status: 404 }));
    }

    return cors(NextResponse.json({ object: "email", id: result.rows[0].id }));
  } catch (error) {
    console.error("POST /api/emails/[id]/cancel error:", error);
    return cors(NextResponse.json({ error: "Internal server error" }, { status: 500 }));
  }
}
