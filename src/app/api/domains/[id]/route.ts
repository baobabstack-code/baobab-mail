import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { resolveRequestAuth, cors, denyIfSendingOnlyKey } from "@/lib/middleware";
import { getDomainById, deleteDomain } from "@/lib/domains";
import { query } from "@/lib/database";

const updateDomainSchema = z.object({
  open_tracking: z.boolean().optional(),
  click_tracking: z.boolean().optional(),
  tls: z.enum(["opportunistic", "enforced"]).optional(),
  region: z.string().min(2).max(50).optional(),
});

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await resolveRequestAuth(request);
    if (!auth) {
      return cors(NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 }));
    }
    const sendingKeyDenied = denyIfSendingOnlyKey(auth);
    if (sendingKeyDenied) return sendingKeyDenied;

    const { id } = await params;
    const domain = await getDomainById(id);

    if (!domain || domain.user_id !== auth.userId) {
      return cors(NextResponse.json({ error: "Domain not found" }, { status: 404 }));
    }

    return cors(NextResponse.json({ success: true, data: { domain } }));
  } catch (error) {
    console.error("API Error:", error);
    return cors(NextResponse.json({ error: "Internal server error" }, { status: 500 }));
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await resolveRequestAuth(request);
    if (!auth) {
      return cors(NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 }));
    }
    const sendingKeyDenied = denyIfSendingOnlyKey(auth);
    if (sendingKeyDenied) return sendingKeyDenied;

    const { id } = await params;
    const domain = await getDomainById(id);
    if (!domain || domain.user_id !== auth.userId) {
      return cors(NextResponse.json({ error: "Domain not found" }, { status: 404 }));
    }

    const body = updateDomainSchema.parse(await request.json());
    const updates: string[] = [];
    const values: unknown[] = [];

    if (body.open_tracking !== undefined) {
      values.push(body.open_tracking);
      updates.push(`open_tracking = $${values.length}`);
    }
    if (body.click_tracking !== undefined) {
      values.push(body.click_tracking);
      updates.push(`click_tracking = $${values.length}`);
    }
    if (body.tls !== undefined) {
      values.push(body.tls);
      updates.push(`tls = $${values.length}`);
    }
    if (body.region !== undefined) {
      values.push(body.region);
      updates.push(`region = $${values.length}`);
    }

    if (updates.length === 0) {
      return cors(NextResponse.json({ success: true, data: { domain } }));
    }

    values.push(id, auth.userId);
    const result = await query(
      `UPDATE domains SET ${updates.join(", ")} WHERE id = $${values.length - 1} AND user_id = $${values.length} RETURNING *`,
      values
    );

    return cors(NextResponse.json({ success: true, data: { domain: result.rows[0] } }));
  } catch (error) {
    console.error("PATCH /api/domains/[id] error:", error);
    return cors(NextResponse.json({ error: "Failed to update domain settings" }, { status: 400 }));
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await resolveRequestAuth(request);
    if (!auth) {
      return cors(NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 }));
    }
    const sendingKeyDenied = denyIfSendingOnlyKey(auth);
    if (sendingKeyDenied) return sendingKeyDenied;

    const { id } = await params;
    await deleteDomain(id, auth.userId);

    return cors(NextResponse.json({ success: true, message: "Domain deleted successfully" }));
  } catch (error) {
    console.error("API Error:", error);
    return cors(NextResponse.json({ error: "Internal server error" }, { status: 500 }));
  }
}
