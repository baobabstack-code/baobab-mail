import { query } from "./database";

/**
 * Common throwaway / disposable email domains blocked at workspace registration
 * to protect shared AWS SES sender reputation.
 */
export const DISPOSABLE_EMAIL_DOMAINS = new Set<string>([
  "10minutemail.com",
  "10minutemail.net",
  "dispostable.com",
  "fakeinbox.com",
  "getairmail.com",
  "getnada.com",
  "guerrillamail.biz",
  "guerrillamail.com",
  "guerrillamail.de",
  "guerrillamail.info",
  "guerrillamail.net",
  "guerrillamail.org",
  "guerrillamailblock.com",
  "harakirimail.com",
  "maildrop.cc",
  "mailinator.com",
  "mailnesia.com",
  "mintemail.com",
  "mohmal.com",
  "mytemp.email",
  "sharklasers.com",
  "spam4.me",
  "temp-mail.io",
  "temp-mail.org",
  "tempail.com",
  "tempmail.com",
  "tempmail.net",
  "tempmailo.com",
  "throwawaymail.com",
  "trashmail.com",
  "trashmail.de",
  "trashmail.net",
  "yopmail.com",
  "yopmail.fr",
  "yopmail.net",
]);

export function isDisposableEmail(email: string): boolean {
  const clean = email.trim().toLowerCase();
  const at = clean.lastIndexOf("@");
  if (at < 0) return false;
  const domain = clean.slice(at + 1);
  if (DISPOSABLE_EMAIL_DOMAINS.has(domain)) return true;
  // Also match subdomains of known disposable providers (e.g. foo.mailinator.com)
  for (const blocked of DISPOSABLE_EMAIL_DOMAINS) {
    if (domain.endsWith(`.${blocked}`)) return true;
  }
  return false;
}

export interface ReputationHealth {
  healthy: boolean;
  sent30d: number;
  bounced30d: number;
  complained30d: number;
  bounceRatePct: number;
  complaintRatePct: number;
  reason?: string;
}

export const REPUTATION_THRESHOLDS = {
  minSampleSize: 20,
  maxBounceRatePct: 5.0,
  maxComplaintRatePct: 0.1,
} as const;

export function evaluateReputationHealth(
  sent30d: number,
  bounced30d: number,
  complained30d: number
): ReputationHealth {
  const safeSent = Math.max(0, sent30d);
  const safeBounced = Math.max(0, bounced30d);
  const safeComplained = Math.max(0, complained30d);

  const bounceRatePct = safeSent > 0 ? Math.round((safeBounced / safeSent) * 10000) / 100 : 0;
  const complaintRatePct = safeSent > 0 ? Math.round((safeComplained / safeSent) * 10000) / 100 : 0;

  if (safeSent < REPUTATION_THRESHOLDS.minSampleSize) {
    return {
      healthy: true,
      sent30d: safeSent,
      bounced30d: safeBounced,
      complained30d: safeComplained,
      bounceRatePct,
      complaintRatePct,
    };
  }

  if (complaintRatePct > REPUTATION_THRESHOLDS.maxComplaintRatePct) {
    return {
      healthy: false,
      sent30d: safeSent,
      bounced30d: safeBounced,
      complained30d: safeComplained,
      bounceRatePct,
      complaintRatePct,
      reason: `Sending paused: 30-day spam complaint rate (${complaintRatePct}%) exceeds the ${REPUTATION_THRESHOLDS.maxComplaintRatePct}% AWS SES safety limit. Review your Suppression List and recipient opt-ins before resuming.`,
    };
  }

  if (bounceRatePct > REPUTATION_THRESHOLDS.maxBounceRatePct) {
    return {
      healthy: false,
      sent30d: safeSent,
      bounced30d: safeBounced,
      complained30d: safeComplained,
      bounceRatePct,
      complaintRatePct,
      reason: `Sending paused: 30-day bounce rate (${bounceRatePct}%) exceeds the ${REPUTATION_THRESHOLDS.maxBounceRatePct}% AWS SES safety limit. Clean invalid addresses in your Suppression List before resuming.`,
    };
  }

  return {
    healthy: true,
    sent30d: safeSent,
    bounced30d: safeBounced,
    complained30d: safeComplained,
    bounceRatePct,
    complaintRatePct,
  };
}

/**
 * Queries the workspace's 30-day send, bounce, and complaint counts from email_logs
 * and evaluates whether sending is within AWS SES reputation safety limits.
 */
export async function checkWorkspaceReputation(userId: string): Promise<ReputationHealth> {
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  try {
    const res = await query(
      `SELECT
         COUNT(*) FILTER (WHERE el.status <> 'cancelled')::int AS sent,
         COUNT(*) FILTER (WHERE el.status = 'bounced')::int AS bounced,
         COUNT(*) FILTER (WHERE el.status = 'complained')::int AS complained
       FROM email_logs el
       JOIN domains d ON el.domain_id = d.id
      WHERE d.user_id = $1 AND el.created_at >= $2`,
      [userId, since]
    );
    const row = res.rows[0] as { sent?: number; bounced?: number; complained?: number } | undefined;
    return evaluateReputationHealth(
      Number(row?.sent ?? 0),
      Number(row?.bounced ?? 0),
      Number(row?.complained ?? 0)
    );
  } catch {
    return evaluateReputationHealth(0, 0, 0);
  }
}
