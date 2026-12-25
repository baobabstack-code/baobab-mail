import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { resolveRequestAuth, denyIfSendingOnlyKey } from "@/lib/middleware";
import { query } from "@/lib/database";
import { sendTeamInviteEmail, signTeamInviteToken } from "@/lib/transactional-auth";
import { site } from "@/config/site";

const inviteSchema = z.object({
  email: z.string().email("Invalid email address"),
  role: z.enum(["admin", "developer", "member"]).default("developer"),
});

export async function GET(request: NextRequest) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 });
  }
  const sendingKeyDenied = denyIfSendingOnlyKey(auth);
  if (sendingKeyDenied) return sendingKeyDenied;

  try {
    const result = await query(
      `SELECT * FROM team_members WHERE owner_user_id = $1 ORDER BY created_at DESC`,
      [auth.userId]
    );
    return NextResponse.json({ success: true, data: { members: result.rows } });
  } catch (error) {
    console.error("GET /api/team error:", error);
    return NextResponse.json({ success: true, data: { members: [] } });
  }
}

export async function POST(request: NextRequest) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 });
  }
  const sendingKeyDenied = denyIfSendingOnlyKey(auth);
  if (sendingKeyDenied) return sendingKeyDenied;

  try {
    const body = inviteSchema.parse(await request.json());
    const email = body.email.trim().toLowerCase();

    const result = await query(
      `INSERT INTO team_members (owner_user_id, email, role, status)
       VALUES ($1, $2, $3, 'invited')
       ON CONFLICT (owner_user_id, email)
       DO UPDATE SET role = EXCLUDED.role
       RETURNING *`,
      [auth.userId, email, body.role]
    );

    const member = result.rows[0] as { id: string; email: string; role: string };
    const ownerRes = await query("SELECT name, email FROM users WHERE id = $1 LIMIT 1", [auth.userId]).catch(() => ({
      rows: [],
    }));
    const owner = ownerRes.rows[0] as { name?: string; email?: string } | undefined;
    const inviterName = owner?.name || owner?.email || site.name;

    const base = (process.env.NEXTAUTH_URL || site.url).replace(/\/$/, "");
    const token = signTeamInviteToken(member.id, member.email);
    const acceptUrl = `${base}/accept-invite?id=${encodeURIComponent(member.id)}&token=${encodeURIComponent(token)}`;
    const inviteSent = await sendTeamInviteEmail(member.email, inviterName, member.role, acceptUrl);

    return NextResponse.json(
      { success: true, data: { member, invite_sent: inviteSent } },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/team error:", error);
    return NextResponse.json({ error: "Failed to invite team member" }, { status: 400 });
  }
}
