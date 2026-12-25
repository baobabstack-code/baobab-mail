import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { query } from "@/lib/database";
import { cors } from "@/lib/middleware";
import { recordAdminAudit, requireAdminActor } from "@/lib/admin-portal";
import { isSuperAdminEmail } from "@/lib/superadmin";

const patchUserSchema = z.object({
  plan: z.enum(["free", "pro", "scale", "enterprise"]).optional(),
  email_verified: z.boolean().optional(),
  is_admin: z.boolean().optional(),
  custom_monthly_limit: z.number().int().min(10).max(50_000_000).nullable().optional(),
  is_suspended: z.boolean().optional(),
  role_ids: z.array(z.string().uuid()).optional(),
});

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const actor = await requireAdminActor(request, "users:write");
  if (!actor) {
    return cors(NextResponse.json({ error: "Forbidden" }, { status: 403 }));
  }

  const { id } = await params;

  try {
    const body = patchUserSchema.parse(await request.json());

    const existing = await query(
      "SELECT id, email, plan, email_verified, is_admin, custom_monthly_limit, COALESCE(is_suspended, FALSE) AS is_suspended FROM users WHERE id = $1 LIMIT 1",
      [id]
    );
    if (existing.rows.length === 0) {
      return cors(NextResponse.json({ error: "User not found" }, { status: 404 }));
    }
    const target = existing.rows[0] as {
      id: string;
      email: string;
      plan: string;
      email_verified: boolean;
      is_admin: boolean;
      custom_monthly_limit: number | null;
      is_suspended: boolean;
    };

    if (body.is_suspended && isSuperAdminEmail(target.email)) {
      return cors(NextResponse.json({ error: "Cannot suspend a Super Admin account" }, { status: 400 }));
    }

    const targetIsSuperAdmin = isSuperAdminEmail(target.email) || Boolean(target.is_admin);
    if (!actor.isOwnerSuperAdmin && targetIsSuperAdmin) {
      return cors(
        NextResponse.json({ error: "Only an Owner Super Admin can modify a Super Admin account" }, { status: 403 })
      );
    }

    if (body.is_admin !== undefined && body.is_admin !== target.is_admin && !actor.isOwnerSuperAdmin) {
      return cors(
        NextResponse.json({ error: "Only an Owner Super Admin can change Super Admin status" }, { status: 403 })
      );
    }

    if (body.role_ids !== undefined) {
      if (!actor.isOwnerSuperAdmin && !actor.permissions.includes("roles:manage")) {
        return cors(
          NextResponse.json({ error: "Assigning admin roles requires roles:manage permission" }, { status: 403 })
        );
      }
      if (!actor.isOwnerSuperAdmin && id === actor.userId) {
        return cors(
          NextResponse.json({ error: "Cannot modify your own admin role assignments" }, { status: 403 })
        );
      }
      if (body.role_ids.length > 0 && !actor.isOwnerSuperAdmin) {
        const rolesCheck = await query(
          "SELECT id, permissions FROM admin_roles WHERE id = ANY($1::uuid[])",
          [body.role_ids]
        );
        const hasWildcard = (rolesCheck.rows as Array<{ permissions?: unknown }>).some(
          (r) => Array.isArray(r.permissions) && r.permissions.includes("*")
        );
        if (hasWildcard) {
          return cors(
            NextResponse.json(
              { error: "Only an Owner Super Admin can assign a role with full (*) permissions" },
              { status: 403 }
            )
          );
        }
      }
    }

    const nextPlan = body.plan ?? target.plan;
    const nextVerified = body.email_verified !== undefined ? body.email_verified : target.email_verified;
    const nextAdmin = body.is_admin !== undefined ? body.is_admin : target.is_admin;
    const nextCustomLimit =
      body.custom_monthly_limit !== undefined ? body.custom_monthly_limit : target.custom_monthly_limit;
    const nextSuspended = body.is_suspended !== undefined ? body.is_suspended : target.is_suspended;

    await query(
      `UPDATE users
          SET plan = $1,
              email_verified = $2,
              is_admin = $3,
              custom_monthly_limit = $4,
              is_suspended = $5,
              subscription_status = CASE WHEN $5 = TRUE THEN 'suspended' WHEN $1 IN ('pro', 'scale', 'enterprise') THEN 'active' ELSE subscription_status END
        WHERE id = $6`,
      [nextPlan, nextVerified, nextAdmin, nextCustomLimit, nextSuspended, id]
    );

    if (body.role_ids !== undefined) {
      await query("DELETE FROM user_admin_roles WHERE user_id = $1", [id]);
      for (const roleId of body.role_ids) {
        await query(
          `INSERT INTO user_admin_roles (user_id, role_id, assigned_by)
           VALUES ($1, $2, $3)
           ON CONFLICT DO NOTHING`,
          [id, roleId, actor.email]
        );
      }
    }

    await recordAdminAudit({
      actorUserId: actor.userId,
      actorEmail: actor.email,
      action: "user.updated",
      targetType: "user",
      targetId: id,
      metadata: {
        targetEmail: target.email,
        changes: body,
      },
    });

    return cors(NextResponse.json({ success: true, id }));
  } catch (error) {
    if (error instanceof z.ZodError) {
      return cors(NextResponse.json({ error: error.issues[0]?.message || "Invalid payload" }, { status: 400 }));
    }
    console.error("PATCH /api/admin/users/[id] error:", error);
    return cors(NextResponse.json({ error: "Failed to update user" }, { status: 500 }));
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const actor = await requireAdminActor(request, "*");
  if (!actor || !actor.isOwnerSuperAdmin) {
    return cors(NextResponse.json({ error: "Only the Owner Super Admin can delete accounts" }, { status: 403 }));
  }

  const { id } = await params;

  try {
    const existing = await query("SELECT id, email FROM users WHERE id = $1 LIMIT 1", [id]);
    if (existing.rows.length === 0) {
      return cors(NextResponse.json({ error: "User not found" }, { status: 404 }));
    }
    const target = existing.rows[0] as { id: string; email: string };
    if (isSuperAdminEmail(target.email)) {
      return cors(NextResponse.json({ error: "Cannot delete a Super Admin account" }, { status: 400 }));
    }

    await query("DELETE FROM users WHERE id = $1", [id]);

    await recordAdminAudit({
      actorUserId: actor.userId,
      actorEmail: actor.email,
      action: "user.deleted",
      targetType: "user",
      targetId: id,
      metadata: { targetEmail: target.email },
    });

    return cors(NextResponse.json({ success: true, deleted: true }));
  } catch (error) {
    console.error("DELETE /api/admin/users/[id] error:", error);
    return cors(NextResponse.json({ error: "Failed to delete user" }, { status: 500 }));
  }
}
