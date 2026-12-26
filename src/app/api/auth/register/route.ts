import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createUser, generateJWT } from "@/lib/auth";
import { query } from "@/lib/database";
import { isSuperAdminEmail } from "@/lib/superadmin";
import { sendWelcomeAccountEmail } from "@/lib/transactional-auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { isDisposableEmail } from "@/lib/reputation-guard";
import { getPlatformSettings } from "@/lib/admin-portal";
import { site } from "@/config/site";

const registerSchema = z.object({
  email: z.string().email("Please enter a valid email address"),
  password: z.string().min(8, "Password must be at least 8 characters"),
  name: z.string().min(1).max(120).optional(),
});

export async function POST(request: NextRequest) {
  const limited = enforceRateLimit(request, { bucket: "auth:register", limit: 8, windowMs: 15 * 60_000 });
  if (limited) return limited;

  try {
    const platformSettings = await getPlatformSettings().catch(() => null);
    if (platformSettings && platformSettings.signups_enabled === false) {
      return NextResponse.json(
        { error: "New account registrations are temporarily paused. Please contact support@baobabmail.dev." },
        { status: 503 }
      );
    }

    const body = registerSchema.parse(await request.json());
    const email = body.email.trim().toLowerCase();

    if ((!platformSettings || platformSettings.block_disposable_signups !== false) && isDisposableEmail(email)) {
      return NextResponse.json(
        { error: "Disposable or temporary email addresses are not permitted. Please sign up with a permanent email." },
        { status: 400 }
      );
    }

    const existing = await query("SELECT id FROM users WHERE LOWER(email) = $1 LIMIT 1", [email]);
    if (existing.rows.length > 0) {
      return NextResponse.json({ error: "An account with this email already exists" }, { status: 409 });
    }

    const user = await createUser(email, body.password, body.name?.trim());
    const superAdmin = isSuperAdminEmail(email);
    const token = generateJWT({ id: user.id, email: user.email, name: user.name });

    if (superAdmin) {
      await query(
        "UPDATE users SET plan = 'enterprise', is_admin = TRUE, email_verified = TRUE WHERE id = $1",
        [user.id]
      ).catch(() => {});
      await sendWelcomeAccountEmail({ toEmail: user.email, name: user.name });
    } else {
      // Send rich Welcome + Email Verification onboarding email
      const verifyToken = crypto.randomBytes(32).toString("hex");
      await query("UPDATE users SET verification_token = $1 WHERE id = $2", [verifyToken, user.id]).catch(() => {});
      const base = (process.env.NEXTAUTH_URL || site.url).replace(/\/$/, "");
      await sendWelcomeAccountEmail({
        toEmail: user.email,
        name: user.name,
        verifyUrl: `${base}/verify-email?token=${encodeURIComponent(verifyToken)}`,
      });
    }

    return NextResponse.json(
      {
        success: true,
        data: {
          user: {
            id: user.id,
            email: user.email,
            name: user.name,
            is_admin: superAdmin,
            is_super_admin: superAdmin,
            plan: superAdmin ? "enterprise" : "free",
            email_verified: superAdmin,
          },
          token,
        },
      },
      { status: 201 }
    );
  } catch (error: unknown) {
    const errObj = error as { issues?: Array<{ message?: string }>; errors?: Array<{ message?: string }>; message?: string };
    const issues = errObj.issues || errObj.errors;
    if (issues) {
      return NextResponse.json(
        { error: issues[0]?.message || "Invalid registration details" },
        { status: 400 }
      );
    }
    console.error("Register error:", error);
    return NextResponse.json({ error: "Unable to create account" }, { status: 500 });
  }
}
