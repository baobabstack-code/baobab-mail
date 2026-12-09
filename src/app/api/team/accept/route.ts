import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/database";
import { cors } from "@/lib/middleware";
import { verifyTeamInviteToken } from "@/lib/transactional-auth";

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as { id?: string; token?: string };
    const id = String(body.id || "").trim();
    const token = String(body.token || "").trim();

    if (!id || !token) {
      return cors(NextResponse.json({ error: "Missing invite id or token" }, { status: 400 }));
    }

    const res = await query("SELECT id, email, role, status FROM team_members WHERE id = $1 LIMIT 1", [id]);
    if (res.rows.length === 0) {
      return cors(NextResponse.json({ error: "Invitation not found" }, { status: 404 }));
    }

    const member = res.rows[0] as { id: string; email: string; role: string; status: string };
    if (!verifyTeamInviteToken(member.id, member.email, token)) {
      return cors(NextResponse.json({ error: "Invalid or expired invitation link" }, { status: 400 }));
    }

    await query("UPDATE team_members SET status = 'active' WHERE id = $1", [member.id]);
    return cors(
      NextResponse.json({
        success: true,
        data: { id: member.id, email: member.email, role: member.role, status: "active" },
      })
    );
  } catch (error) {
    console.error("POST /api/team/accept error:", error);
    return cors(NextResponse.json({ error: "Failed to accept invitation" }, { status: 500 }));
  }
}
