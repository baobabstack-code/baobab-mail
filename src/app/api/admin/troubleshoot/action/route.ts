import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { promises as dns } from "node:dns";
import { z } from "zod";
import { query } from "@/lib/database";
import { cors } from "@/lib/middleware";
import { recordAdminAudit, requireAdminActor } from "@/lib/admin-portal";
import { checkDomainVerification, getDomainById, type DNSRecord } from "@/lib/domains";
import { checkLiveDnsRecords } from "@/lib/dns-providers";
import { analyzeEmailDnsRecords, normalizeDomain } from "@/lib/email-dns-readiness";
import { sendPasswordResetEmail } from "@/lib/transactional-auth";
import { site } from "@/config/site";

export const runtime = "nodejs";

const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("verify_domain"),
    domainId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("check_dns"),
    domain: z.string().min(3).max(255),
  }),
  z.object({
    action: z.literal("send_password_reset"),
    userId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("verify_user_email"),
    userId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("unsuspend_user"),
    userId: z.string().uuid(),
  }),
]);

async function safeResolveTxt(name: string, errors: string[]): Promise<string[]> {
  try {
    const records = await dns.resolveTxt(name);
    return records.map((parts) => parts.join(""));
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENODATA" || code === "ENOTFOUND" || code === "ENOENT") return [];
    errors.push(`${name}: TXT lookup failed`);
    return [];
  }
}

async function safeResolveMx(name: string, errors: string[]): Promise<string[]> {
  try {
    const records = await dns.resolveMx(name);
    return records
      .sort((a, b) => a.priority - b.priority)
      .map((r) => `${r.priority} ${r.exchange}`);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENODATA" || code === "ENOTFOUND" || code === "ENOENT") return [];
    errors.push(`${name}: MX lookup failed`);
    return [];
  }
}

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

export async function POST(request: NextRequest) {
  const actor = await requireAdminActor(request, "users:write");
  if (!actor) {
    return cors(NextResponse.json({ error: "Forbidden" }, { status: 403 }));
  }

  try {
    const payload = actionSchema.parse(await request.json());

    if (payload.action === "verify_domain") {
      const domain = await getDomainById(payload.domainId);
      if (!domain) {
        return cors(NextResponse.json({ error: "Domain not found" }, { status: 404 }));
      }
      const records = (domain.dns_records || []) as DNSRecord[];
      const [status, liveRecords] = await Promise.all([
        checkDomainVerification(payload.domainId),
        checkLiveDnsRecords(domain.domain, records),
      ]);

      await recordAdminAudit({
        actorUserId: actor.userId,
        actorEmail: actor.email,
        action: "troubleshoot.verify_domain",
        targetType: "domain",
        targetId: payload.domainId,
        metadata: { domain: domain.domain, status },
      });

      return cors(
        NextResponse.json({
          success: true,
          data: {
            domain: domain.domain,
            status,
            verified: status === "verified",
            records: liveRecords,
          },
          message:
            status === "verified"
              ? `${domain.domain} is verified (and Custom MAIL FROM checked).`
              : `${domain.domain} is still ${status}. Check missing DNS records below.`,
        })
      );
    }

    if (payload.action === "check_dns") {
      const normalized = normalizeDomain(payload.domain);
      const lookupErrors: string[] = [];
      const [rootTxt, dmarcTxt, mxRecords, mailFromMx, mailFromTxt] = await Promise.all([
        safeResolveTxt(normalized, lookupErrors),
        safeResolveTxt(`_dmarc.${normalized}`, lookupErrors),
        safeResolveMx(normalized, lookupErrors),
        safeResolveMx(`mail.${normalized}`, lookupErrors),
        safeResolveTxt(`mail.${normalized}`, lookupErrors),
      ]);

      const assessment = analyzeEmailDnsRecords({
        domain: normalized,
        dkimSelector: null,
        spfRecords: rootTxt,
        dmarcRecords: dmarcTxt,
        dkimTxtRecords: [],
        dkimCnameRecords: [],
        mxRecords,
        lookupErrors,
      });

      return cors(
        NextResponse.json({
          success: true,
          data: {
            ...assessment,
            customMailFrom: {
              host: `mail.${normalized}`,
              mxRecords: mailFromMx,
              spfRecords: mailFromTxt,
              ready: mailFromMx.some((r) => r.toLowerCase().includes("feedback-smtp.")),
            },
          },
        })
      );
    }

    if (payload.action === "send_password_reset") {
      const userRes = await query("SELECT id, email FROM users WHERE id = $1 LIMIT 1", [payload.userId]);
      if (userRes.rows.length === 0) {
        return cors(NextResponse.json({ error: "User not found" }, { status: 404 }));
      }
      const target = userRes.rows[0] as { id: string; email: string };
      const token = crypto.randomBytes(32).toString("hex");
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();

      await query(
        "UPDATE users SET reset_token = $1, reset_token_expires_at = $2, updated_at = NOW() WHERE id = $3",
        [token, expiresAt, target.id]
      );

      const base = (process.env.NEXTAUTH_URL || site.url).replace(/\/$/, "");
      const resetUrl = `${base}/reset-password?token=${encodeURIComponent(token)}`;
      await sendPasswordResetEmail(target.email, resetUrl);

      await recordAdminAudit({
        actorUserId: actor.userId,
        actorEmail: actor.email,
        action: "troubleshoot.send_password_reset",
        targetType: "user",
        targetId: target.id,
        metadata: { targetEmail: target.email },
      });

      return cors(
        NextResponse.json({
          success: true,
          message: `Password reset email sent to ${target.email}.`,
        })
      );
    }

    if (payload.action === "verify_user_email") {
      const res = await query(
        "UPDATE users SET email_verified = TRUE, updated_at = NOW() WHERE id = $1 RETURNING id, email",
        [payload.userId]
      );
      if (res.rows.length === 0) {
        return cors(NextResponse.json({ error: "User not found" }, { status: 404 }));
      }
      const target = res.rows[0] as { id: string; email: string };
      await recordAdminAudit({
        actorUserId: actor.userId,
        actorEmail: actor.email,
        action: "troubleshoot.verify_user_email",
        targetType: "user",
        targetId: target.id,
        metadata: { targetEmail: target.email },
      });
      return cors(NextResponse.json({ success: true, message: `${target.email} marked as verified.` }));
    }

    if (payload.action === "unsuspend_user") {
      const res = await query(
        `UPDATE users
            SET is_suspended = FALSE,
                subscription_status = CASE WHEN plan IN ('pro', 'scale', 'enterprise') THEN 'active' ELSE 'free' END,
                updated_at = NOW()
          WHERE id = $1
          RETURNING id, email`,
        [payload.userId]
      );
      if (res.rows.length === 0) {
        return cors(NextResponse.json({ error: "User not found" }, { status: 404 }));
      }
      const target = res.rows[0] as { id: string; email: string };
      await recordAdminAudit({
        actorUserId: actor.userId,
        actorEmail: actor.email,
        action: "troubleshoot.unsuspend_user",
        targetType: "user",
        targetId: target.id,
        metadata: { targetEmail: target.email },
      });
      return cors(NextResponse.json({ success: true, message: `${target.email} unsuspended.` }));
    }

    return cors(NextResponse.json({ error: "Unsupported action" }, { status: 400 }));
  } catch (error) {
    if (error instanceof z.ZodError) {
      return cors(NextResponse.json({ error: error.issues[0]?.message || "Invalid payload" }, { status: 400 }));
    }
    console.error("POST /api/admin/troubleshoot/action error:", error);
    return cors(NextResponse.json({ error: "Troubleshooting action failed" }, { status: 500 }));
  }
}
