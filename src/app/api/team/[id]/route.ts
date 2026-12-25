import { NextRequest, NextResponse } from "next/server";
import { resolveRequestAuth, denyIfSendingOnlyKey } from "@/lib/middleware";
import { query } from "@/lib/database";

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 });
  }
  const sendingKeyDenied = denyIfSendingOnlyKey(auth);
  if (sendingKeyDenied) return sendingKeyDenied;

  try {
    const { id } = await params;
    const result = await query(
      "DELETE FROM team_members WHERE id = $1 AND owner_user_id = $2 RETURNING id",
      [id, auth.userId]
    );
    if (result.rows.length === 0) {
      return NextResponse.json({ error: "Team member not found" }, { status: 404 });
    }
    return NextResponse.json({ success: true, deleted: true });
  } catch (error) {
    console.error("DELETE /api/team/[id] error:", error);
    return NextResponse.json({ error: "Failed to remove team member" }, { status: 500 });
  }
}
