import crypto from "crypto";
import { query } from "./database";
import { getEmailProvider } from "./email-provider";
import { site } from "@/config/site";

/**
 * Resolve a verified sender address for system auth emails (password reset,
 * email verification). Uses AUTH_FROM_EMAIL if configured, otherwise picks
 * the earliest verified sending domain in the workspace.
 */
async function resolveSystemFromAddress(): Promise<string | null> {
  if (process.env.AUTH_FROM_EMAIL) {
    return process.env.AUTH_FROM_EMAIL;
  }
  if (process.env.FROM_EMAIL) {
    return process.env.FROM_EMAIL.includes("<")
      ? process.env.FROM_EMAIL
      : `${site.name} <${process.env.FROM_EMAIL}>`;
  }
  try {
    const res = await query(
      `SELECT domain FROM domains
        WHERE status = 'verified'
        ORDER BY (LOWER(domain) = 'baobabmail.dev') DESC, (LOWER(domain) = 'baobabstack.co.zw') DESC, created_at ASC
        LIMIT 1`
    );
    if (res.rows[0]?.domain) {
      return `${site.name} <noreply@${res.rows[0].domain}>`;
    }
  } catch {
    // Ignore DB lookup errors
  }
  return null;
}

export function escapeHtml(input: string): string {
  return String(input)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export async function sendPasswordResetEmail(toEmail: string, resetUrl: string): Promise<boolean> {
  const from = await resolveSystemFromAddress();
  if (!from) {
    console.warn("No verified domain or AUTH_FROM_EMAIL configured to deliver password reset email.");
    return false;
  }

  const safeSiteName = escapeHtml(site.name);
  const safeResetUrl = escapeHtml(resetUrl);

  try {
    await getEmailProvider().sendEmail({
      from,
      to: [toEmail],
      subject: `Reset your ${site.name} password`,
      html: `
        <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:520px;margin:0 auto;padding:32px;color:#111113;">
          <h1 style="font-size:20px;margin:0 0 12px;">Reset your ${safeSiteName} password</h1>
          <p style="font-size:14px;line-height:1.6;color:#3f3f46;margin:0 0 20px;">
            We received a request to reset your password. Click the button below to choose a new password. This link expires in 1 hour.
          </p>
          <a href="${safeResetUrl}" style="display:inline-block;background:#09090b;color:#ffffff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:500;font-size:14px;">
            Reset password →
          </a>
          <p style="font-size:12px;color:#71717a;margin-top:24px;">
            If you didn&apos;t request this, you can safely ignore this email.
          </p>
        </div>
      `,
      text: `Reset your ${site.name} password: ${resetUrl}\n\nThis link expires in 1 hour.`,
    });
    return true;
  } catch (err) {
    console.error("Failed to send password reset email:", err);
    return false;
  }
}

export async function sendEmailVerificationEmail(toEmail: string, verifyUrl: string): Promise<boolean> {
  const from = await resolveSystemFromAddress();
  if (!from) return false;

  const safeSiteName = escapeHtml(site.name);
  const safeVerifyUrl = escapeHtml(verifyUrl);

  try {
    await getEmailProvider().sendEmail({
      from,
      to: [toEmail],
      subject: `Verify your ${site.name} email address`,
      html: `
        <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:520px;margin:0 auto;padding:32px;color:#111113;">
          <h1 style="font-size:20px;margin:0 0 12px;">Verify your email address</h1>
          <p style="font-size:14px;line-height:1.6;color:#3f3f46;margin:0 0 20px;">
            Welcome to ${safeSiteName}! Click the button below to verify your workspace email address.
          </p>
          <a href="${safeVerifyUrl}" style="display:inline-block;background:#09090b;color:#ffffff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:500;font-size:14px;">
            Verify email →
          </a>
        </div>
      `,
      text: `Verify your ${site.name} email address: ${verifyUrl}`,
    });
    return true;
  } catch (err) {
    console.error("Failed to send verification email:", err);
    return false;
  }
}

function getInviteSecret(): string {
  const secret = process.env.NEXTAUTH_SECRET || process.env.JWT_SECRET;
  if (secret) return secret;
  if (process.env.NODE_ENV === "production") {
    throw new Error("NEXTAUTH_SECRET or JWT_SECRET must be configured in production");
  }
  return "baobab-invite-dev-secret";
}

export function signTeamInviteToken(memberId: string, email: string): string {
  return crypto
    .createHmac("sha256", getInviteSecret())
    .update(`team-invite:${memberId}:${email.trim().toLowerCase()}`)
    .digest("hex")
    .slice(0, 40);
}

export function verifyTeamInviteToken(memberId: string, email: string, token: string): boolean {
  if (!memberId || !email || !token) return false;
  const expected = signTeamInviteToken(memberId, email);
  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function sendTeamInviteEmail(
  toEmail: string,
  inviterName: string,
  role: string,
  acceptUrl: string
): Promise<boolean> {
  const from = await resolveSystemFromAddress();
  if (!from) return false;

  const safeInviter = escapeHtml(inviterName);
  const safeRole = escapeHtml(role);
  const safeSiteName = escapeHtml(site.name);
  const safeAcceptUrl = escapeHtml(acceptUrl);

  try {
    await getEmailProvider().sendEmail({
      from,
      to: [toEmail],
      subject: `${inviterName.replace(/[\r\n]+/g, " ")} invited you to join ${site.name}`,
      html: `
        <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:520px;margin:0 auto;padding:32px;color:#111113;">
          <h1 style="font-size:20px;margin:0 0 12px;">You&apos;re invited to ${safeSiteName}</h1>
          <p style="font-size:14px;line-height:1.6;color:#3f3f46;margin:0 0 20px;">
            <strong>${safeInviter}</strong> invited you to collaborate on their ${safeSiteName} workspace as a <strong>${safeRole}</strong>.
          </p>
          <a href="${safeAcceptUrl}" style="display:inline-block;background:#09090b;color:#ffffff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:500;font-size:14px;">
            Accept invitation →
          </a>
          <p style="font-size:12px;color:#71717a;margin-top:24px;">
            If you weren&apos;t expecting this invitation, you can safely ignore this email.
          </p>
        </div>
      `,
      text: `${inviterName} invited you to join ${site.name} as a ${role}.\n\nAccept invitation: ${acceptUrl}`,
    });
    return true;
  } catch (err) {
    console.error("Failed to send team invite email:", err);
    return false;
  }
}
