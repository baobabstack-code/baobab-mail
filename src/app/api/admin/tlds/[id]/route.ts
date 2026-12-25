import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/database";
import { cors } from "@/lib/middleware";
import { recordAdminAudit, requireAdminActor } from "@/lib/admin-portal";
import { isBlockedAdultTld } from "@/lib/registrar";

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const actor = await requireAdminActor(request, "tlds:manage");
  if (!actor) {
    return cors(NextResponse.json({ error: "Admin access required (tlds:manage)" }, { status: 403 }));
  }

  try {
    const { id } = await context.params;
    const body = await request.json();

    const existing = await query("SELECT tld FROM tld_pricing WHERE id = $1 LIMIT 1", [id]);
    const existingTld = (existing.rows[0] as { tld?: string } | undefined)?.tld;
    if (existingTld && isBlockedAdultTld(existingTld)) {
      await query("DELETE FROM tld_pricing WHERE id = $1", [id]);
      return cors(
        NextResponse.json({ error: "Adult-content TLDs are permanently blocked." }, { status: 400 })
      );
    }

    const upd = await query(
      `UPDATE tld_pricing
          SET wholesale_cost = COALESCE($2, wholesale_cost),
              retail_register_price = COALESCE($3, retail_register_price),
              retail_renew_price = COALESCE($4, retail_renew_price),
              retail_transfer_price = COALESCE($5, retail_transfer_price),
              is_privacy_available = COALESCE($6, is_privacy_available),
              is_active = COALESCE($7, is_active),
              updated_at = NOW()
        WHERE id = $1
      RETURNING *`,
      [
        id,
        body.wholesale_cost !== undefined ? Number(body.wholesale_cost) : null,
        body.retail_register_price !== undefined ? Number(body.retail_register_price) : null,
        body.retail_renew_price !== undefined ? Number(body.retail_renew_price) : null,
        body.retail_transfer_price !== undefined ? Number(body.retail_transfer_price) : null,
        typeof body.is_privacy_available === "boolean" ? body.is_privacy_available : null,
        typeof body.is_active === "boolean" ? body.is_active : null,
      ]
    );

    if (upd.rows.length === 0) {
      return cors(NextResponse.json({ error: "TLD not found" }, { status: 404 }));
    }

    await recordAdminAudit({
      actorUserId: actor.userId,
      actorEmail: actor.email,
      action: "tld.updated",
      targetType: "tld_pricing",
      targetId: id,
      metadata: { tld: existingTld, changes: body },
    });

    return cors(NextResponse.json({ success: true, data: { tld: upd.rows[0] } }));
  } catch (error) {
    console.error("PATCH /api/admin/tlds/[id] error:", error);
    return cors(NextResponse.json({ error: "Failed to update TLD pricing" }, { status: 500 }));
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const actor = await requireAdminActor(request, "tlds:manage");
  if (!actor) {
    return cors(NextResponse.json({ error: "Admin access required (tlds:manage)" }, { status: 403 }));
  }

  try {
    const { id } = await context.params;
    await query("DELETE FROM tld_pricing WHERE id = $1", [id]);
    await recordAdminAudit({
      actorUserId: actor.userId,
      actorEmail: actor.email,
      action: "tld.deleted",
      targetType: "tld_pricing",
      targetId: id,
    });
    return cors(NextResponse.json({ success: true }));
  } catch (error) {
    console.error("DELETE /api/admin/tlds/[id] error:", error);
    return cors(NextResponse.json({ error: "Failed to delete TLD" }, { status: 500 }));
  }
}
