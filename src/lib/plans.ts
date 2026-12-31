import { query, type PlanTier } from "./database";
import { isSuperAdminEmail, isSuperAdminUser } from "./superadmin";
import { checkWorkspaceReputation } from "./reputation-guard";

export interface PlanSpec {
  id: PlanTier;
  name: string;
  priceMonthly: number | null;
  monthlyEmailLimit: number | null; // null = unlimited
  dailyEmailLimit: number | null;
  domainLimit: number | null;
  inboxLimit: number | null;
  contactLimit: number | null;
  logRetentionDays: number;
  stripePriceEnv?: string;
}

export const PLANS: Record<PlanTier, PlanSpec> = {
  free: {
    id: "free",
    name: "Free",
    priceMonthly: 0,
    monthlyEmailLimit: 3500,
    dailyEmailLimit: 150,
    domainLimit: 5,
    inboxLimit: 5,
    contactLimit: 1000,
    logRetentionDays: 30,
  },
  pro: {
    id: "pro",
    name: "Pro",
    priceMonthly: 15,
    monthlyEmailLimit: 75000,
    dailyEmailLimit: null,
    domainLimit: 25,
    inboxLimit: 25,
    contactLimit: 25000,
    logRetentionDays: 60,
    stripePriceEnv: "STRIPE_PRICE_PRO",
  },
  scale: {
    id: "scale",
    name: "Scale",
    priceMonthly: 49,
    monthlyEmailLimit: 250000,
    dailyEmailLimit: null,
    domainLimit: null,
    inboxLimit: null,
    contactLimit: 100000,
    logRetentionDays: 180,
    stripePriceEnv: "STRIPE_PRICE_SCALE",
  },
  enterprise: {
    id: "enterprise",
    name: "Enterprise",
    priceMonthly: null,
    monthlyEmailLimit: null,
    dailyEmailLimit: null,
    domainLimit: null,
    inboxLimit: null,
    contactLimit: null,
    logRetentionDays: 365,
  },
};

export const SUPER_ADMIN_PLAN: PlanSpec = {
  id: "enterprise",
  name: "Super Admin",
  priceMonthly: null,
  monthlyEmailLimit: null,
  dailyEmailLimit: null,
  domainLimit: null,
  inboxLimit: null,
  contactLimit: null,
  logRetentionDays: 3650,
};

export interface WorkspaceUsage {
  plan: PlanSpec;
  isSuperAdmin: boolean;
  subscriptionStatus: string;
  currentPeriodEnd: string | null;
  hasStripeCustomer: boolean;
  emailsThisMonth: number;
  emailsToday: number;
  domainsCount: number;
  contactsCount: number;
  monthlyPercent: number;
  dailyPercent: number;
}

export function normalizePlanTier(raw: unknown): PlanTier {
  if (raw === "pro" || raw === "scale" || raw === "enterprise") return raw;
  return "free";
}

let cachedEffectivePlans: { data: Record<PlanTier, PlanSpec>; expiresAt: number } | null = null;

export function invalidateEffectivePlansCache(): void {
  cachedEffectivePlans = null;
}

/**
 * Returns live plan specs merged with any Super Admin price/limit overrides stored in `platform_settings`.
 * Cached briefly (15s) to keep hot-path sends fast; invalidated immediately on Super Admin save.
 */
export async function getEffectivePlans(): Promise<Record<PlanTier, PlanSpec>> {
  const now = Date.now();
  if (cachedEffectivePlans && cachedEffectivePlans.expiresAt > now) {
    return cachedEffectivePlans.data;
  }

  const next: Record<PlanTier, PlanSpec> = {
    free: { ...PLANS.free },
    pro: { ...PLANS.pro },
    scale: { ...PLANS.scale },
    enterprise: { ...PLANS.enterprise },
  };

  try {
    const res = await query("SELECT key, value FROM platform_settings");
    const map = new Map<string, unknown>();
    for (const row of res.rows as Array<{ key: string; value: unknown }>) {
      map.set(row.key, row.value);
    }
    const num = (k: string, fallback: number): number => {
      const v = Number(map.get(k));
      return Number.isFinite(v) && v > 0 ? v : fallback;
    };

    next.free.monthlyEmailLimit = num("free_monthly_limit", next.free.monthlyEmailLimit ?? 3500);
    next.free.dailyEmailLimit = num("free_daily_limit", next.free.dailyEmailLimit ?? 150);
    next.free.domainLimit = num("free_domain_limit", next.free.domainLimit ?? 5);
    next.free.inboxLimit = num("free_inbox_limit", next.free.inboxLimit ?? 5);
    next.free.contactLimit = num("free_contact_limit", next.free.contactLimit ?? 1000);

    next.pro.priceMonthly = num("pro_price_usd", next.pro.priceMonthly ?? 15);
    next.pro.monthlyEmailLimit = num("pro_monthly_limit", next.pro.monthlyEmailLimit ?? 75000);
    next.pro.domainLimit = num("pro_domain_limit", next.pro.domainLimit ?? 25);
    next.pro.inboxLimit = num("pro_inbox_limit", next.pro.inboxLimit ?? 25);
    next.pro.contactLimit = num("pro_contact_limit", next.pro.contactLimit ?? 25000);

    next.scale.priceMonthly = num("scale_price_usd", next.scale.priceMonthly ?? 49);
    next.scale.monthlyEmailLimit = num("scale_monthly_limit", next.scale.monthlyEmailLimit ?? 250000);
    next.scale.contactLimit = num("scale_contact_limit", next.scale.contactLimit ?? 100000);
  } catch {
    // Table may not exist yet in tests or fresh DB — fall back cleanly to static PLANS
  }

  cachedEffectivePlans = { data: next, expiresAt: now + 15_000 };
  return next;
}

export async function getWorkspaceUsage(userId: string): Promise<WorkspaceUsage> {
  const startOfMonth = new Date();
  startOfMonth.setUTCDate(1);
  startOfMonth.setUTCHours(0, 0, 0, 0);

  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);

  const [effectivePlans, userRes, monthRes, dayRes, domRes, contactRes] = await Promise.all([
    getEffectivePlans(),
    query(
      `SELECT email, plan, subscription_status, current_period_end, stripe_customer_id,
              custom_monthly_limit, is_suspended
         FROM users WHERE id = $1 LIMIT 1`,
      [userId]
    ).catch(() =>
      query(
        `SELECT email, plan, subscription_status, current_period_end, stripe_customer_id
           FROM users WHERE id = $1 LIMIT 1`,
        [userId]
      ).catch(() => ({ rows: [{}] }))
    ),
    query(
      `SELECT COUNT(*)::int AS count
         FROM email_logs el
         JOIN domains d ON el.domain_id = d.id
        WHERE d.user_id = $1 AND el.created_at >= $2 AND el.status <> 'cancelled' AND COALESCE(el.is_sandbox, FALSE) = FALSE`,
      [userId, startOfMonth.toISOString()]
    ).catch(() => ({ rows: [{ count: 0 }] })),
    query(
      `SELECT COUNT(*)::int AS count
         FROM email_logs el
         JOIN domains d ON el.domain_id = d.id
        WHERE d.user_id = $1 AND el.created_at >= $2 AND el.status <> 'cancelled' AND COALESCE(el.is_sandbox, FALSE) = FALSE`,
      [userId, startOfDay.toISOString()]
    ).catch(() => ({ rows: [{ count: 0 }] })),
    query(`SELECT COUNT(*)::int AS count FROM domains WHERE user_id = $1`, [userId]).catch(() => ({
      rows: [{ count: 0 }],
    })),
    query(
      `SELECT COUNT(*)::int AS count
         FROM contacts c
         JOIN audiences a ON c.audience_id = a.id
        WHERE a.user_id = $1`,
      [userId]
    ).catch(() => ({ rows: [{ count: 0 }] })),
  ]);

  const u = (userRes.rows[0] || {}) as {
    email?: string;
    plan?: string;
    subscription_status?: string;
    current_period_end?: string | null;
    stripe_customer_id?: string | null;
    custom_monthly_limit?: number | null;
    is_suspended?: boolean;
  };

  const superAdmin = isSuperAdminEmail(u.email);
  const tier = superAdmin ? "enterprise" : normalizePlanTier(u.plan);
  const basePlan = superAdmin ? SUPER_ADMIN_PLAN : effectivePlans[tier];
  const plan: PlanSpec =
    !superAdmin && u.custom_monthly_limit && Number(u.custom_monthly_limit) > 0
      ? { ...basePlan, monthlyEmailLimit: Number(u.custom_monthly_limit) }
      : basePlan;

  const emailsThisMonth = Number(monthRes.rows[0]?.count ?? 0);
  const emailsToday = Number(dayRes.rows[0]?.count ?? 0);
  const domainsCount = Number(domRes.rows[0]?.count ?? 0);
  const contactsCount = Number(contactRes.rows[0]?.count ?? 0);

  const monthlyPercent = plan.monthlyEmailLimit
    ? Math.min(100, Math.round((emailsThisMonth / plan.monthlyEmailLimit) * 100))
    : 0;
  const dailyPercent = plan.dailyEmailLimit
    ? Math.min(100, Math.round((emailsToday / plan.dailyEmailLimit) * 100))
    : 0;

  return {
    plan,
    isSuperAdmin: superAdmin,
    subscriptionStatus: superAdmin ? "unlimited" : u.is_suspended ? "suspended" : u.subscription_status || "active",
    currentPeriodEnd: superAdmin ? null : u.current_period_end || null,
    hasStripeCustomer: Boolean(u.stripe_customer_id),
    emailsThisMonth,
    emailsToday,
    domainsCount,
    contactsCount,
    monthlyPercent,
    dailyPercent,
  };
}

export class QuotaExceededError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "QuotaExceededError";
  }
}

/** Check if the workspace is allowed to send `count` additional emails under its current plan. */
export async function assertCanSendEmails(userId: string, count = 1): Promise<void> {
  if (process.env.ENFORCE_PLAN_QUOTAS === "false") return;
  if (await isSuperAdminUser(userId)) return;

  const usage = await getWorkspaceUsage(userId);
  if (usage.isSuperAdmin) return;
  if (usage.subscriptionStatus === "suspended") {
    throw new QuotaExceededError(
      "This workspace has been temporarily suspended by platform administration. Please contact support@baobabmail.dev."
    );
  }

  if (process.env.REQUIRE_EMAIL_VERIFICATION !== "false") {
    const vRes = await query("SELECT email_verified FROM users WHERE id = $1 LIMIT 1", [userId]).catch(() => ({
      rows: [{ email_verified: true }],
    }));
    if (vRes.rows[0] && vRes.rows[0].email_verified === false) {
      throw new QuotaExceededError(
        "Please verify your account email address before sending emails. You can request a new verification link in Settings → General."
      );
    }
  }

  const reputation = await checkWorkspaceReputation(userId);
  if (!reputation.healthy && reputation.reason) {
    throw new QuotaExceededError(reputation.reason);
  }

  const { plan } = usage;

  if (plan.dailyEmailLimit !== null && usage.emailsToday + count > plan.dailyEmailLimit) {
    throw new QuotaExceededError(
      `Daily limit reached (${usage.emailsToday}/${plan.dailyEmailLimit} on ${plan.name} plan). Upgrade in Settings → Billing to remove daily limits.`
    );
  }
  if (plan.monthlyEmailLimit !== null && usage.emailsThisMonth + count > plan.monthlyEmailLimit) {
    throw new QuotaExceededError(
      `Monthly quota reached (${usage.emailsThisMonth.toLocaleString()}/${plan.monthlyEmailLimit.toLocaleString()} on ${plan.name} plan). Upgrade in Settings → Billing.`
    );
  }
}

/** Check if the workspace can add another sending domain under its current plan. */
export async function assertCanAddDomain(userId: string, domainName: string): Promise<void> {
  if (process.env.ENFORCE_PLAN_QUOTAS === "false") return;
  if (await isSuperAdminUser(userId)) return;

  // Re-adding an already owned domain does not consume a new slot
  const existing = await query(
    "SELECT id FROM domains WHERE user_id = $1 AND LOWER(domain) = LOWER($2) LIMIT 1",
    [userId, domainName]
  ).catch(() => ({ rows: [] }));
  if (existing.rows.length > 0) return;

  const usage = await getWorkspaceUsage(userId);
  if (usage.isSuperAdmin) return;
  const { plan } = usage;
  if (plan.domainLimit !== null && usage.domainsCount >= plan.domainLimit) {
    throw new QuotaExceededError(
      `Domain limit reached (${usage.domainsCount}/${plan.domainLimit} on ${plan.name} plan). Upgrade in Settings → Billing to add more domains.`
    );
  }
}

/** Check if the workspace can create another domain inbox under its current plan. */
export async function assertCanCreateInbox(userId: string): Promise<void> {
  if (process.env.ENFORCE_PLAN_QUOTAS === "false") return;
  if (await isSuperAdminUser(userId)) return;

  const usage = await getWorkspaceUsage(userId);
  if (usage.isSuperAdmin) return;
  const { plan } = usage;
  if (plan.inboxLimit === null) return;

  const countRes = await query("SELECT COUNT(*)::int AS count FROM inboxes WHERE user_id = $1", [
    userId,
  ]).catch(() => ({ rows: [{ count: 0 }] }));
  const inboxesCount = Number(countRes.rows[0]?.count ?? 0);
  if (inboxesCount >= plan.inboxLimit) {
    throw new QuotaExceededError(
      `Inbox limit reached (${inboxesCount}/${plan.inboxLimit} on ${plan.name} plan). Upgrade in Settings → Billing to add more inboxes.`
    );
  }
}
