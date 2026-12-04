import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/database";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => ({}))) as { token?: string };
    const token = body.token?.trim();
    if (!token) {
      return NextResponse.json({ error: "Missing verification token" }, { status: 400 });
    }

    const res = await query(
      `UPDATE users
          SET email_verified = TRUE,
              verification_token = NULL,
              updated_at = NOW()
        WHERE verification_token = $1
        RETURNING id, email`,
      [token]
    );

    if (res.rows.length === 0) {
      return NextResponse.json({ error: "Verification link is invalid or already used." }, { status: 400 });
    }

    return NextResponse.json({
      success: true,
      email: res.rows[0].email,
      message: "Email address verified successfully.",
    });
  } catch (error) {
    console.error("POST /api/auth/verify-email error:", error);
    return NextResponse.json({ error: "Failed to verify email" }, { status: 500 });
  }
}
