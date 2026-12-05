import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { resolveRequestAuth } from "@/lib/middleware";
import { query } from "@/lib/database";
import { sendEmailVerificationEmail } from "@/lib/transactional-auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { site } from "@/config/site";

export async function POST(request: NextRequest) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 });
  }

  const limited = enforceRateLimit(
    request,
    { bucket: "auth:resend-verify", limit: 5, windowMs: 15 * 60_000 },
    auth.userId
  );
  if (limited) return limited;

  try {
    const userRes = await query("SELECT id, email, email_verified FROM users WHERE id = $1 LIMIT 1", [
      auth.userId,
    ]);
    const user = userRes.rows[0];
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }
    if (user.email_verified) {
      return NextResponse.json({ success: true, message: "Your email is already verified." });
    }

    const token = crypto.randomBytes(32).toString("hex");
    await query("UPDATE users SET verification_token = $1, updated_at = NOW() WHERE id = $2", [
      token,
      user.id,
    ]);

    const base = (process.env.NEXTAUTH_URL || site.url).replace(/\/$/, "");
    const verifyUrl = `${base}/verify-email?token=${encodeURIComponent(token)}`;
    const sent = await sendEmailVerificationEmail(user.email, verifyUrl);

    if (!sent) {
      return NextResponse.json(
        { error: "Add and verify a sending domain first to deliver verification emails." },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      message: `Verification link sent to ${user.email}.`,
    });
  } catch (error) {
    console.error("POST /api/auth/resend-verification error:", error);
    return NextResponse.json({ error: "Failed to send verification email" }, { status: 500 });
  }
}
