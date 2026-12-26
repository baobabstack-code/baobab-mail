import { query, type EngagementTier } from "./database";

export type { EngagementTier };

export interface EngagementScoreInput {
  emailsSent: number;
  opens: number;
  clicks: number;
  lastEngagedAt?: string | Date | null;
  now?: Date;
}

/**
 * Computes a deterministic 0–100 engagement score for a contact.
 * - Contacts with 0 sends start at neutral 50.
 * - Rewards open rate (up to +30), click rate (up to +35), and recent activity (up to +20).
 * - Penalizes unengaged send fatigue and long inactivity (>30d / >90d).
 */
export function computeEngagementScore(input: EngagementScoreInput): number {
  const sent = Math.max(0, Math.floor(Number(input.emailsSent) || 0));
  const opens = Math.max(0, Math.floor(Number(input.opens) || 0));
  const clicks = Math.max(0, Math.floor(Number(input.clicks) || 0));
  const now = input.now ?? new Date();

  if (sent === 0 && opens === 0 && clicks === 0) {
    return 50;
  }

  const denom = Math.max(sent, 1);
  const openRate = Math.min(1, opens / denom);
  const clickRate = Math.min(1, clicks / denom);

  let score = 30;
  score += openRate * 30;
  score += clickRate * 35;

  if (input.lastEngagedAt) {
    const engagedMs = new Date(input.lastEngagedAt).getTime();
    if (!Number.isNaN(engagedMs)) {
      const daysSince = Math.max(0, (now.getTime() - engagedMs) / (1000 * 60 * 60 * 24));
      if (daysSince <= 7) score += 20;
      else if (daysSince <= 30) score += 12;
      else if (daysSince <= 60) score += 0;
      else if (daysSince <= 90) score -= 12;
      else score -= 25;
    }
  } else if (sent >= 3) {
    // Sent multiple emails with zero opens/clicks ever
    score -= Math.min(25, sent * 4);
  }

  return Math.max(0, Math.min(100, Math.round(score)));
}

/**
 * Classifies a contact into `new`, `engaged`, `cooling`, or `inactive`.
 */
export function classifyEngagementTier(
  input: EngagementScoreInput & { score?: number }
): EngagementTier {
  const sent = Math.max(0, Math.floor(Number(input.emailsSent) || 0));
  const opens = Math.max(0, Math.floor(Number(input.opens) || 0));
  const clicks = Math.max(0, Math.floor(Number(input.clicks) || 0));
  const now = input.now ?? new Date();

  if (sent < 2 && opens === 0 && clicks === 0) {
    return "new";
  }

  const score = input.score ?? computeEngagementScore(input);

  let daysSinceEngaged: number | null = null;
  if (input.lastEngagedAt) {
    const engagedMs = new Date(input.lastEngagedAt).getTime();
    if (!Number.isNaN(engagedMs)) {
      daysSinceEngaged = Math.max(0, (now.getTime() - engagedMs) / (1000 * 60 * 60 * 24));
    }
  }

  if (score >= 60 && (daysSinceEngaged === null || daysSinceEngaged <= 45)) {
    return "engaged";
  }
  if (score < 30 || (daysSinceEngaged !== null && daysSinceEngaged > 90) || (sent >= 5 && opens === 0 && clicks === 0)) {
    return "inactive";
  }
  return "cooling";
}

function normalizeEmails(emails: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const e of emails) {
    const clean = String(e || "").trim().toLowerCase();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

/**
 * Increments `emails_sent_count` and recomputes score/tier for matching workspace contacts.
 */
export async function recordContactEmailSent(userId: string, emails: string[]): Promise<void> {
  const cleanEmails = normalizeEmails(emails);
  if (!userId || cleanEmails.length === 0) return;

  const rowsRes = await query(
    `SELECT c.id, c.emails_sent_count, c.opens_count, c.clicks_count, c.last_engaged_at
       FROM contacts c
       JOIN audiences a ON a.id = c.audience_id
      WHERE a.user_id = $1
        AND LOWER(c.email) = ANY($2::text[])`,
    [userId, cleanEmails]
  );

  for (const row of rowsRes.rows as Array<{
    id: string;
    emails_sent_count: number;
    opens_count: number;
    clicks_count: number;
    last_engaged_at: string | null;
  }>) {
    const emailsSent = (Number(row.emails_sent_count) || 0) + 1;
    const opens = Number(row.opens_count) || 0;
    const clicks = Number(row.clicks_count) || 0;
    const score = computeEngagementScore({
      emailsSent,
      opens,
      clicks,
      lastEngagedAt: row.last_engaged_at,
    });
    const tier = classifyEngagementTier({
      emailsSent,
      opens,
      clicks,
      score,
      lastEngagedAt: row.last_engaged_at,
    });

    await query(
      `UPDATE contacts
          SET emails_sent_count = $1,
              engagement_score = $2,
              engagement_tier = $3,
              last_sent_at = NOW(),
              updated_at = NOW()
        WHERE id = $4`,
      [emailsSent, score, tier, row.id]
    );
  }
}

/**
 * Increments `opens_count` or `clicks_count`, refreshes `last_engaged_at`,
 * clears `sunset_at`, and recomputes score/tier for matching workspace contacts.
 */
export async function recordContactEngagement(
  userId: string,
  emails: string[],
  kind: "open" | "click"
): Promise<void> {
  const cleanEmails = normalizeEmails(emails);
  if (!userId || cleanEmails.length === 0) return;

  const rowsRes = await query(
    `SELECT c.id, c.emails_sent_count, c.opens_count, c.clicks_count
       FROM contacts c
       JOIN audiences a ON a.id = c.audience_id
      WHERE a.user_id = $1
        AND LOWER(c.email) = ANY($2::text[])`,
    [userId, cleanEmails]
  );

  const now = new Date();
  for (const row of rowsRes.rows as Array<{
    id: string;
    emails_sent_count: number;
    opens_count: number;
    clicks_count: number;
  }>) {
    const emailsSent = Number(row.emails_sent_count) || 0;
    const opens = (Number(row.opens_count) || 0) + (kind === "open" ? 1 : 0);
    const clicks = (Number(row.clicks_count) || 0) + (kind === "click" ? 1 : 0);
    const score = computeEngagementScore({
      emailsSent,
      opens,
      clicks,
      lastEngagedAt: now,
      now,
    });
    const tier = classifyEngagementTier({
      emailsSent,
      opens,
      clicks,
      score,
      lastEngagedAt: now,
      now,
    });

    await query(
      `UPDATE contacts
          SET opens_count = $1,
              clicks_count = $2,
              engagement_score = $3,
              engagement_tier = $4,
              last_engaged_at = NOW(),
              sunset_at = NULL,
              updated_at = NOW()
        WHERE id = $5`,
      [opens, clicks, score, tier, row.id]
    );
  }
}

export interface SunsetRunStats {
  audiences_checked: number;
  contacts_sunset: number;
  unsubscribed: number;
}

/**
 * Applies configured sunset policies across audiences with `sunset_enabled = TRUE`.
 * Marks stale, unengaged contacts as `inactive` with `sunset_at = NOW()`, and
 * optionally unsubscribes them when `sunset_action = 'unsubscribe'`.
 */
export async function applyAudienceSunsetPolicies(
  scopeUserId?: string
): Promise<SunsetRunStats> {
  const params: unknown[] = [];
  let userClause = "";
  if (scopeUserId) {
    params.push(scopeUserId);
    userClause = "AND user_id = $1";
  }

  const audRes = await query(
    `SELECT id, user_id, sunset_after_days, sunset_min_sends, sunset_action
       FROM audiences
      WHERE sunset_enabled = TRUE
        ${userClause}`,
    params
  );

  const stats: SunsetRunStats = {
    audiences_checked: audRes.rows.length,
    contacts_sunset: 0,
    unsubscribed: 0,
  };

  for (const aud of audRes.rows as Array<{
    id: string;
    user_id: string;
    sunset_after_days: number;
    sunset_min_sends: number;
    sunset_action: string;
  }>) {
    const afterDays = Math.max(7, Math.min(365, Number(aud.sunset_after_days) || 90));
    const minSends = Math.max(1, Math.min(100, Number(aud.sunset_min_sends) || 3));
    const shouldUnsubscribe = aud.sunset_action === "unsubscribe";

    const cutoffIso = new Date(Date.now() - afterDays * 24 * 60 * 60 * 1000).toISOString();

    const upd = await query(
      `UPDATE contacts
          SET engagement_tier = 'inactive',
              engagement_score = LEAST(engagement_score, 20),
              sunset_at = NOW(),
              unsubscribed = CASE WHEN $4 THEN TRUE ELSE unsubscribed END,
              updated_at = NOW()
        WHERE audience_id = $1
          AND unsubscribed = FALSE
          AND sunset_at IS NULL
          AND emails_sent_count >= $2
          AND COALESCE(last_engaged_at, created_at) <= $3::timestamptz
        RETURNING id`,
      [aud.id, minSends, cutoffIso, shouldUnsubscribe]
    );

    const affected = upd.rows.length;
    stats.contacts_sunset += affected;
    if (shouldUnsubscribe) {
      stats.unsubscribed += affected;
    }
  }

  return stats;
}
