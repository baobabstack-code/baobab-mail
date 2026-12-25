import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { query } from "@/lib/database";
import { cors } from "@/lib/middleware";
import {
  ALL_ADMIN_PERMISSIONS,
  ensureAdminPortalTables,
  recordAdminAudit,
  requireAdminActor,
} from "@/lib/admin-portal";

const createRoleSchema = z.object({
  name: z.string().min(2, "Role name must be at least 2 characters").max(60),
  description: z.string().max(240).optional().default(""),
  permissions: z.array(z.string().min(1)).min(1, "Select at least one permission"),
});

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

export async function GET(request: NextRequest) {
  const actor = await requireAdminActor(request);
  if (
    !actor ||
    (!actor.isOwnerSuperAdmin &&
      !actor.permissions.includes("*") &&
      !actor.permissions.includes("roles:manage") &&
      !actor.permissions.includes("users:write"))
  ) {
    return cors(NextResponse.json({ error: "Forbidden" }, { status: 403 }));
  }

  try {
    await ensureAdminPortalTables();
    const res = await query(
      `SELECT r.*,
              COALESCE(m.member_count, 0)::int AS member_count
         FROM admin_roles r
         LEFT JOIN LATERAL (
           SELECT COUNT(*)::int AS member_count
             FROM user_admin_roles uar
            WHERE uar.role_id = r.id
         ) m ON TRUE
        ORDER BY r.is_system DESC, r.name ASC`
    );

    return cors(
      NextResponse.json({
        success: true,
        data: {
          roles: res.rows,
          availablePermissions: ALL_ADMIN_PERMISSIONS,
        },
      })
    );
  } catch (error) {
    console.error("GET /api/admin/roles error:", error);
    return cors(NextResponse.json({ error: "Failed to load roles" }, { status: 500 }));
  }
}

export async function POST(request: NextRequest) {
  const actor = await requireAdminActor(request, "roles:manage");
  if (!actor) {
    return cors(NextResponse.json({ error: "Forbidden" }, { status: 403 }));
  }

  try {
    await ensureAdminPortalTables();
    const body = createRoleSchema.parse(await request.json());

    const allowedKeys = new Set(ALL_ADMIN_PERMISSIONS.map((p) => p.key));
    const cleanPerms = Array.from(new Set(body.permissions.filter((p) => allowedKeys.has(p))));
    if (cleanPerms.length === 0) {
      return cors(NextResponse.json({ error: "Select at least one valid permission" }, { status: 400 }));
    }
    if (cleanPerms.includes("*") && !actor.isOwnerSuperAdmin) {
      return cors(
        NextResponse.json(
          { error: "Only an Owner Super Admin can grant the wildcard (*) permission" },
          { status: 403 }
        )
      );
    }

    const res = await query(
      `INSERT INTO admin_roles (name, description, permissions, is_system)
       VALUES ($1, $2, $3::jsonb, FALSE)
       RETURNING *`,
      [body.name.trim(), body.description.trim(), JSON.stringify(cleanPerms)]
    );

    const role = res.rows[0];
    await recordAdminAudit({
      actorUserId: actor.userId,
      actorEmail: actor.email,
      action: "role.created",
      targetType: "role",
      targetId: role.id,
      metadata: { name: role.name, permissions: cleanPerms },
    });

    return cors(NextResponse.json({ success: true, data: role }, { status: 201 }));
  } catch (error: unknown) {
    if (error instanceof z.ZodError) {
      return cors(NextResponse.json({ error: error.issues[0]?.message || "Invalid role" }, { status: 400 }));
    }
    const pgErr = error as { code?: string };
    if (pgErr.code === "23505") {
      return cors(NextResponse.json({ error: "A role with this name already exists" }, { status: 409 }));
    }
    console.error("POST /api/admin/roles error:", error);
    return cors(NextResponse.json({ error: "Failed to create role" }, { status: 500 }));
  }
}
