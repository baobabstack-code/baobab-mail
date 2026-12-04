import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { resolveRequestAuth } from "@/lib/middleware";
import { hashPassword, verifyPassword } from "@/lib/auth";
import { query } from "@/lib/database";

const profileSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  currentPassword: z.string().optional(),
  newPassword: z.string().min(8).optional(),
});

export async function PATCH(request: NextRequest) {
  const auth = await resolveRequestAuth(request);
  if (!auth || !auth.user) {
    return NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 });
  }

  try {
    const userId = auth.userId;
    const body = profileSchema.parse(await request.json());

    if (body.newPassword) {
      const existing = await query("SELECT password_hash FROM users WHERE id = $1 LIMIT 1", [userId]);
      if (existing.rows.length === 0) {
        return NextResponse.json({ error: "User not found" }, { status: 404 });
      }
      if (!body.currentPassword) {
        return NextResponse.json({ error: "Current password is required to set a new password" }, { status: 400 });
      }
      const valid = await verifyPassword(body.currentPassword, existing.rows[0].password_hash);
      if (!valid) {
        return NextResponse.json({ error: "Current password is incorrect" }, { status: 400 });
      }
      const nextHash = await hashPassword(body.newPassword);
      await query("UPDATE users SET password_hash = $1 WHERE id = $2", [nextHash, userId]);
    }

    if (body.name !== undefined) {
      await query("UPDATE users SET name = $1 WHERE id = $2", [body.name.trim(), userId]);
    }

    const updated = await query("SELECT id, email, name FROM users WHERE id = $1 LIMIT 1", [userId]);
    return NextResponse.json({ success: true, data: { user: updated.rows[0] } });
  } catch (error) {
    console.error("PATCH /api/auth/profile error:", error);
    return NextResponse.json({ error: "Failed to update profile" }, { status: 400 });
  }
}
