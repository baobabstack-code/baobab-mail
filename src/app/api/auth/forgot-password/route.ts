import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { z } from "zod";
import { query } from "@/lib/database";
import { sendPasswordResetEmail } from "@/lib/transactional-auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { site } from "@/config/site";

const schema = z.object({
  email: z.string().email("Please enter a valid email address"),
});

export async function POST(request: NextRequest) {
  const limited = enforceRateLimit(request, { bucket: "auth:forgot", limit: 5, windowMs: 15 * 60_000 });
  if (limited) return limited;

  try {
    const { email } = schema.parse(await request.json());
    const normalized = email.trim().toLowerCase();

    const userRes = await query("SELECT id, email FROM users WHERE LOWER(email) = $1 LIMIT 1", [normalized]);
    if (userRes.rows.length > 0) {
      const token = crypto.randomBytes(32).toString("hex");
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString(); // 1 hour

      await query(
        "UPDATE users SET reset_token = $1, reset_token_expires_at = $2, updated_at = NOW() WHERE id = $3",
        [token, expiresAt, userRes.rows[0].id]
      );

      const base = (process.env.NEXTAUTH_URL || site.url).replace(/\/$/, "");
      const resetUrl = `${base}/reset-password?token=${encodeURIComponent(token)}`;
      await sendPasswordResetEmail(userRes.rows[0].email, resetUrl);
    }

    // Always return 200 to prevent account enumeration
    return NextResponse.json({
      success: true,
      message: "If an account exists for that email, a password reset link has been sent.",
    });
  } catch (error: unknown) {
    const err = error as { issues?: unknown; errors?: unknown };
    if (err.issues || err.errors) {
      return NextResponse.json({ error: "Please enter a valid email address" }, { status: 400 });
    }
    console.error("POST /api/auth/forgot-password error:", error);
    return NextResponse.json({ error: "Failed to request password reset" }, { status: 500 });
  }
}
