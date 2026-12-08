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

export async function getWorkspaceUsage(userId: string): Promise<WorkspaceUsage> {
  const startOfMonth = new Date();
  startOfMonth.setUTCDate(1);
  startOfMonth.setUTCHours(0, 0, 0, 0);

  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);

  const [userRes, monthRes, dayRes, domRes, contactRes] = await Promise.all([
    query(
      `SELECT email, plan, subscription_status, current_period_end, stripe_customer_id
         FROM users WHERE id = $1 LIMIT 1`,
      [userId]
    ).catch(() => ({ rows: [{}] })),
    query(
      `SELECT COUNT(*)::int AS count
         FROM email_logs el
         JOIN domains d ON el.domain_id = d.id
        WHERE d.user_id = $1 AND el.created_at >= $2 AND el.status <> 'cancelled'`,
      [userId, startOfMonth.toISOString()]
    ).catch(() => ({ rows: [{ count: 0 }] })),
    query(
      `SELECT COUNT(*)::int AS count
         FROM email_logs el
         JOIN domains d ON el.domain_id = d.id
        WHERE d.user_id = $1 AND el.created_at >= $2 AND el.status <> 'cancelled'`,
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
  };

  const superAdmin = isSuperAdminEmail(u.email);
  const tier = superAdmin ? "enterprise" : normalizePlanTier(u.plan);
  const plan = superAdmin ? SUPER_ADMIN_PLAN : PLANS[tier];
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
    subscriptionStatus: superAdmin ? "unlimited" : u.subscription_status || "active",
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

  const usage = await getWorkspaceUsage(userId);
  if (usage.isSuperAdmin) return;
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
