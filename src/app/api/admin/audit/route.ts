import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/database";
import { cors } from "@/lib/middleware";
import { ensureAdminPortalTables, requireAdminActor } from "@/lib/admin-portal";

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

export async function GET(request: NextRequest) {
  const actor = await requireAdminActor(request, "audit:read");
  if (!actor) {
    return cors(NextResponse.json({ error: "Forbidden" }, { status: 403 }));
  }

  try {
    await ensureAdminPortalTables();
    const res = await query(
      `SELECT id, actor_user_id, actor_email, action, target_type, target_id, metadata, created_at
         FROM admin_audit_logs
        ORDER BY created_at DESC
        LIMIT 100`
    );
    return cors(NextResponse.json({ success: true, data: res.rows }));
  } catch (error) {
    console.error("GET /api/admin/audit error:", error);
    return cors(NextResponse.json({ error: "Failed to load audit logs" }, { status: 500 }));
  }
}
