import { NextRequest, NextResponse } from "next/server";
import { refreshAllDomainStatuses } from "@/lib/domains";
import { query } from "@/lib/database";
import { PLANS } from "@/lib/plans";
import { isSuperAdminEmail } from "@/lib/superadmin";
import { timingSafeSecretMatch } from "@/lib/ses-events";

export const dynamic = "force-dynamic";

async function pruneExpiredLogs(): Promise<{ emailLogsDeleted: number; apiLogsDeleted: number }> {
  let emailLogsDeleted = 0;
  let apiLogsDeleted = 0;
  try {
    const usersRes = await query("SELECT id, email, plan FROM users");
    for (const u of usersRes.rows as Array<{ id: string; email?: string; plan?: string }>) {
      if (isSuperAdminEmail(u.email)) continue;
      const tier =
        u.plan === "pro" || u.plan === "scale" || u.plan === "enterprise" ? u.plan : "free";
      const days = PLANS[tier].logRetentionDays;
      const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

      const eRes = await query(
        `DELETE FROM email_logs
          WHERE domain_id IN (SELECT id FROM domains WHERE user_id = $1)
            AND created_at < $2
            AND status <> 'scheduled'`,
        [u.id, cutoff]
      ).catch(() => ({ rowCount: 0 }));
      emailLogsDeleted += eRes.rowCount || 0;

      const aRes = await query(
        `DELETE FROM api_request_logs WHERE user_id = $1 AND created_at < $2`,
        [u.id, cutoff]
      ).catch(() => ({ rowCount: 0 }));
      apiLogsDeleted += aRes.rowCount || 0;
    }
  } catch (err) {
    console.warn("Log retention pruning skipped:", err);
  }
  return { emailLogsDeleted, apiLogsDeleted };
}

/**
 * GET /api/cron/verify-domains
 * Automatically checks pending sending domains and enforces per-plan log retention daily.
 */
export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET || "";
  if (!cronSecret && process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "Cron secret not configured" }, { status: 503 });
  }
  if (cronSecret) {
    const authHeader = request.headers.get("authorization") || "";
    if (!timingSafeSecretMatch(authHeader, `Bearer ${cronSecret}`)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  try {
    await refreshAllDomainStatuses();
    const pruned = await pruneExpiredLogs();
    return NextResponse.json({
      success: true,
      checked_at: new Date().toISOString(),
      pruned,
    });
  } catch (error) {
    console.error("Cron verify-domains error:", error);
    return NextResponse.json({ error: "Failed to verify domains" }, { status: 500 });
  }
}
