import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { generateJWT } from "@/lib/auth";
import { query } from "@/lib/database";
import { cors } from "@/lib/middleware";
import { recordAdminAudit, requireAdminActor } from "@/lib/admin-portal";

const impersonateSchema = z.object({
  userId: z.string().uuid("Valid target userId is required"),
});

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

/**
 * POST /api/admin/impersonate
 * Issues a signed session token for the target workspace user so Super Admin (or Support with users:impersonate)
 * can troubleshoot live inside their dashboard. Every impersonation is logged to admin_audit_logs.
 */
export async function POST(request: NextRequest) {
  const actor = await requireAdminActor(request, "users:impersonate");
  if (!actor) {
    return cors(NextResponse.json({ error: "Impersonation requires Super Admin or users:impersonate permission" }, { status: 403 }));
  }

  try {
    const body = impersonateSchema.parse(await request.json());

    const res = await query("SELECT id, email, name, plan FROM users WHERE id = $1 LIMIT 1", [body.userId]);
    if (res.rows.length === 0) {
      return cors(NextResponse.json({ error: "Target user not found" }, { status: 404 }));
    }
    const target = res.rows[0] as { id: string; email: string; name?: string | null; plan?: string };

    const token = generateJWT({
      id: target.id,
      email: target.email,
      name: target.name || target.email,
    });

    await recordAdminAudit({
      actorUserId: actor.userId,
      actorEmail: actor.email,
      action: "user.impersonate",
      targetType: "user",
      targetId: target.id,
      metadata: {
        targetEmail: target.email,
        targetPlan: target.plan || "free",
      },
    });

    return cors(
      NextResponse.json({
        success: true,
        data: {
          token,
          impersonatedBy: actor.email,
          targetUser: {
            id: target.id,
            email: target.email,
            name: target.name || target.email,
            plan: target.plan || "free",
          },
        },
      })
    );
  } catch (error) {
    if (error instanceof z.ZodError) {
      return cors(NextResponse.json({ error: error.issues[0]?.message || "Invalid request" }, { status: 400 }));
    }
    console.error("POST /api/admin/impersonate error:", error);
    return cors(NextResponse.json({ error: "Failed to impersonate user" }, { status: 500 }));
  }
}
