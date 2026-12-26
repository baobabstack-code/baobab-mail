import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { query } from "@/lib/database";
import { hashPassword } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";

const schema = z.object({
  token: z.string().min(10, "Invalid reset token"),
  password: z.string().min(8, "Password must be at least 8 characters"),
});

export async function POST(request: NextRequest) {
  const limited = enforceRateLimit(request, { bucket: "auth:reset", limit: 10, windowMs: 15 * 60_000 });
  if (limited) return limited;

  try {
    const { token, password } = schema.parse(await request.json());

    const userRes = await query(
      `SELECT id FROM users
        WHERE reset_token = $1
          AND reset_token_expires_at IS NOT NULL
          AND reset_token_expires_at > NOW()
        LIMIT 1`,
      [token]
    );

    if (userRes.rows.length === 0) {
      return NextResponse.json(
        { error: "Reset link is invalid or has expired. Please request a new one." },
        { status: 400 }
      );
    }

    const hash = await hashPassword(password);
    await query(
      `UPDATE users
          SET password_hash = $1,
              reset_token = NULL,
              reset_token_expires_at = NULL,
              updated_at = NOW()
        WHERE id = $2`,
      [hash, userRes.rows[0].id]
    );

    return NextResponse.json({
      success: true,
      message: "Your password has been updated. You can now sign in.",
    });
  } catch (error: unknown) {
    const err = error as { issues?: unknown; errors?: unknown; message?: string };
    if ((err.issues || err.errors)) {
      return NextResponse.json(
        { error: "Password must be at least 8 characters." },
        { status: 400 }
      );
    }
    console.error("POST /api/auth/reset-password error:", error);
    return NextResponse.json({ error: "Failed to reset password" }, { status: 500 });
  }
}
