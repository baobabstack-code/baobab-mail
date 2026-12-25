import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { query } from "@/lib/database";
import { cors } from "@/lib/middleware";
import {
  ALL_ADMIN_PERMISSIONS,
  recordAdminAudit,
  requireAdminActor,
} from "@/lib/admin-portal";

const updateRoleSchema = z.object({
  name: z.string().min(2).max(60).optional(),
  description: z.string().max(240).optional(),
  permissions: z.array(z.string().min(1)).min(1).optional(),
});

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const actor = await requireAdminActor(request, "roles:manage");
  if (!actor) {
    return cors(NextResponse.json({ error: "Forbidden" }, { status: 403 }));
  }

  const { id } = await params;

  try {
    const existing = await query("SELECT * FROM admin_roles WHERE id = $1 LIMIT 1", [id]);
    if (existing.rows.length === 0) {
      return cors(NextResponse.json({ error: "Role not found" }, { status: 404 }));
    }
    const cur = existing.rows[0] as { id: string; name: string; description: string; permissions: string[]; is_system: boolean };
    if (cur.is_system || cur.name === "Super Admin") {
      return cors(NextResponse.json({ error: "Built-in system roles cannot be modified" }, { status: 400 }));
    }

    const body = updateRoleSchema.parse(await request.json());
    const allowedKeys = new Set(ALL_ADMIN_PERMISSIONS.map((p) => p.key));
    const nextPerms = body.permissions
      ? Array.from(new Set(body.permissions.filter((p) => allowedKeys.has(p))))
      : cur.permissions;
    if (nextPerms.includes("*") && !actor.isOwnerSuperAdmin) {
      return cors(
        NextResponse.json(
          { error: "Only an Owner Super Admin can grant the wildcard (*) permission" },
          { status: 403 }
        )
      );
    }

    const updated = await query(
      `UPDATE admin_roles
          SET name = $1, description = $2, permissions = $3::jsonb, updated_at = NOW()
        WHERE id = $4
        RETURNING *`,
      [
        body.name?.trim() || cur.name,
        body.description !== undefined ? body.description.trim() : cur.description,
        JSON.stringify(nextPerms),
        id,
      ]
    );

    await recordAdminAudit({
      actorUserId: actor.userId,
      actorEmail: actor.email,
      action: "role.updated",
      targetType: "role",
      targetId: id,
      metadata: { name: updated.rows[0].name, permissions: nextPerms },
    });

    return cors(NextResponse.json({ success: true, data: updated.rows[0] }));
  } catch (error) {
    if (error instanceof z.ZodError) {
      return cors(NextResponse.json({ error: error.issues[0]?.message || "Invalid role update" }, { status: 400 }));
    }
    console.error("PATCH /api/admin/roles/[id] error:", error);
    return cors(NextResponse.json({ error: "Failed to update role" }, { status: 500 }));
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const actor = await requireAdminActor(request, "roles:manage");
  if (!actor) {
    return cors(NextResponse.json({ error: "Forbidden" }, { status: 403 }));
  }

  const { id } = await params;

  try {
    const existing = await query("SELECT id, name, is_system FROM admin_roles WHERE id = $1 LIMIT 1", [id]);
    if (existing.rows.length === 0) {
      return cors(NextResponse.json({ error: "Role not found" }, { status: 404 }));
    }
    const cur = existing.rows[0] as { id: string; name: string; is_system: boolean };
    if (cur.is_system) {
      return cors(NextResponse.json({ error: "Built-in system roles cannot be deleted" }, { status: 400 }));
    }

    await query("DELETE FROM admin_roles WHERE id = $1", [id]);

    await recordAdminAudit({
      actorUserId: actor.userId,
      actorEmail: actor.email,
      action: "role.deleted",
      targetType: "role",
      targetId: id,
      metadata: { name: cur.name },
    });

    return cors(NextResponse.json({ success: true, deleted: true }));
  } catch (error) {
    console.error("DELETE /api/admin/roles/[id] error:", error);
    return cors(NextResponse.json({ error: "Failed to delete role" }, { status: 500 }));
  }
}
