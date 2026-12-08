import { query } from "./database";
import { PLANS, type PlanSpec } from "./plans";

export interface FixedCostItem {
  id: string;
  label: string;
  provider: string;
  tier: string;
  monthlyUsd: number;
  notes: string;
}

export interface VariableRateSpec {
  outboundPer1kUsd: number;
  inboundPer1kUsd: number;
  inboundFreeMonthly: number;
  snsPerMillionUsd: number;
  dataTransferPer1kUsd: number;
  blendedOutboundPer1kUsd: number;
  blendedInboundPer1kUsd: number;
}

export interface PlanUnitEconomics {
  id: PlanSpec["id"];
  name: string;
  priceMonthlyUsd: number | null;
  monthlyEmailLimit: number | null;
  domainLimit: number | null;
  contactLimit: number | null;
  logRetentionDays: number;
  maxInfraCostUsd: number | null;
  typicalInfraCostUsd: number | null; // Assumes 35% average quota utilization
  floorGrossMarginPct: number | null;
  typicalGrossMarginPct: number | null;
}

export interface OperatingCostsSnapshot {
  generatedAt: string;
  currency: "USD";
  fixedStack: FixedCostItem[];
  fixedMonthlyTotalUsd: number;
  variableRates: VariableRateSpec;
  liveMonth: {
    monthStart: string;
    outboundEmails: number;
    inboundEmails: number;
    outboundCostUsd: number;
    inboundCostUsd: number;
    variableCostUsd: number;
    totalInfraCostUsd: number;
  };
  workspaces: {
    total: number;
    byPlan: Record<"free" | "pro" | "scale" | "enterprise", number>;
    estimatedMrrUsd: number;
    netMonthlyUsd: number;
  };
  planEconomics: PlanUnitEconomics[];
}

/**
 * AWS SES / SNS unit rates (us-east-1) + average 25 KB payload transfer ($0.09/GB).
 */
export const VARIABLE_RATES: VariableRateSpec = {
  outboundPer1kUsd: 0.1,
  inboundPer1kUsd: 0.1,
  inboundFreeMonthly: 1000,
  snsPerMillionUsd: 0.6,
  dataTransferPer1kUsd: 0.00225,
  blendedOutboundPer1kUsd: 0.103,
  blendedInboundPer1kUsd: 0.101,
};

/**
 * Current lean fixed monthly hosting stack for Baobab Mail.
 * All numbers are USD/month; optional scale-up tiers are documented in docs/OPERATING_COSTS.md.
 */
export const FIXED_INFRA_STACK: FixedCostItem[] = [
  {
    id: "vercel",
    label: "App Hosting, Edge CDN & Crons",
    provider: "Vercel",
    tier: "Hobby (free) — upgrades to Pro ($20/mo) at scale",
    monthlyUsd: 0,
    notes: "Next.js App Router, Fluid Compute, Analytics, Speed Insights, 2 cron jobs",
  },
  {
    id: "postgres",
    label: "Managed PostgreSQL Database",
    provider: "Neon / Serverless Postgres",
    tier: "Free tier — upgrades to Launch ($19/mo) at scale",
    monthlyUsd: 0,
    notes: "Users, domains, email logs, templates, audiences, inboxes, webhooks",
  },
  {
    id: "domain",
    label: "Primary Domain (baobabmail.dev)",
    provider: "Hostinger",
    tier: "~$15/year amortized monthly",
    monthlyUsd: 1.25,
    notes: "Includes free authoritative DNS & API access",
  },
  {
    id: "analytics",
    label: "Privacy Analytics & Telemetry",
    provider: "Umami + Vercel Web Analytics",
    tier: "Self-hosted / Free tier",
    monthlyUsd: 0,
    notes: "Zero per-seat analytics fees",
  },
];

function roundUsd(value: number): number {
  return Math.round(value * 10000) / 10000;
}

function roundPct(value: number): number {
  return Math.round(value * 10) / 10;
}

export function calculateVariableEmailCost(outboundEmails: number, inboundEmails: number): {
  outboundCostUsd: number;
  inboundCostUsd: number;
  variableCostUsd: number;
} {
  const safeOutbound = Math.max(0, outboundEmails);
  const safeInbound = Math.max(0, inboundEmails);
  const billableInbound = Math.max(0, safeInbound - VARIABLE_RATES.inboundFreeMonthly);

  const outboundCostUsd = roundUsd((safeOutbound / 1000) * VARIABLE_RATES.blendedOutboundPer1kUsd);
  const inboundCostUsd = roundUsd((billableInbound / 1000) * VARIABLE_RATES.blendedInboundPer1kUsd);
  return {
    outboundCostUsd,
    inboundCostUsd,
    variableCostUsd: roundUsd(outboundCostUsd + inboundCostUsd),
  };
}

export function computePlanEconomics(typicalUtilization = 0.35): PlanUnitEconomics[] {
  return (Object.values(PLANS) as PlanSpec[]).map((plan) => {
    const maxInfraCostUsd =
      plan.monthlyEmailLimit !== null
        ? roundUsd((plan.monthlyEmailLimit / 1000) * VARIABLE_RATES.blendedOutboundPer1kUsd)
        : null;
    const typicalInfraCostUsd =
      maxInfraCostUsd !== null ? roundUsd(maxInfraCostUsd * typicalUtilization) : null;

    const hasPaidPrice = plan.priceMonthly !== null && plan.priceMonthly > 0;
    const floorGrossMarginPct =
      hasPaidPrice && maxInfraCostUsd !== null
        ? roundPct(((plan.priceMonthly! - maxInfraCostUsd) / plan.priceMonthly!) * 100)
        : null;
    const typicalGrossMarginPct =
      hasPaidPrice && typicalInfraCostUsd !== null
        ? roundPct(((plan.priceMonthly! - typicalInfraCostUsd) / plan.priceMonthly!) * 100)
        : null;

    return {
      id: plan.id,
      name: plan.name,
      priceMonthlyUsd: plan.priceMonthly,
      monthlyEmailLimit: plan.monthlyEmailLimit,
      domainLimit: plan.domainLimit,
      contactLimit: plan.contactLimit,
      logRetentionDays: plan.logRetentionDays,
      maxInfraCostUsd,
      typicalInfraCostUsd,
      floorGrossMarginPct,
      typicalGrossMarginPct,
    };
  });
}

export async function getLiveOperatingCostsSnapshot(): Promise<OperatingCostsSnapshot> {
  const startOfMonth = new Date();
  startOfMonth.setUTCDate(1);
  startOfMonth.setUTCHours(0, 0, 0, 0);
  const monthStartIso = startOfMonth.toISOString();

  const [outboundRes, inboundRes, usersRes] = await Promise.all([
    query(
      `SELECT COUNT(*)::int AS count
         FROM email_logs
        WHERE created_at >= $1 AND status <> 'cancelled'`,
      [monthStartIso]
    ).catch(() => ({ rows: [{ count: 0 }] })),
    query(
      `SELECT COUNT(*)::int AS count
         FROM inbound_messages
        WHERE created_at >= $1 AND direction = 'inbound'`,
      [monthStartIso]
    ).catch(() => ({ rows: [{ count: 0 }] })),
    query(
      `SELECT COALESCE(NULLIF(LOWER(plan), ''), 'free') AS plan, COUNT(*)::int AS count
         FROM users
        GROUP BY 1`
    ).catch(() => ({ rows: [] })),
  ]);

  const outboundEmails = Number(outboundRes.rows[0]?.count ?? 0);
  const inboundEmails = Number(inboundRes.rows[0]?.count ?? 0);
  const { outboundCostUsd, inboundCostUsd, variableCostUsd } = calculateVariableEmailCost(
    outboundEmails,
    inboundEmails
  );

  const byPlan: Record<"free" | "pro" | "scale" | "enterprise", number> = {
    free: 0,
    pro: 0,
    scale: 0,
    enterprise: 0,
  };
  for (const row of usersRes.rows as Array<{ plan: string; count: number }>) {
    const key = row.plan === "pro" || row.plan === "scale" || row.plan === "enterprise" ? row.plan : "free";
    byPlan[key] += Number(row.count ?? 0);
  }
  const totalWorkspaces = byPlan.free + byPlan.pro + byPlan.scale + byPlan.enterprise;

  const fixedMonthlyTotalUsd = roundUsd(
    FIXED_INFRA_STACK.reduce((sum, item) => sum + item.monthlyUsd, 0)
  );
  const totalInfraCostUsd = roundUsd(fixedMonthlyTotalUsd + variableCostUsd);
  const estimatedMrrUsd = roundUsd(
    byPlan.pro * (PLANS.pro.priceMonthly ?? 0) + byPlan.scale * (PLANS.scale.priceMonthly ?? 0)
  );
  const netMonthlyUsd = roundUsd(estimatedMrrUsd - totalInfraCostUsd);

  return {
    generatedAt: new Date().toISOString(),
    currency: "USD",
    fixedStack: FIXED_INFRA_STACK,
    fixedMonthlyTotalUsd,
    variableRates: VARIABLE_RATES,
    liveMonth: {
      monthStart: monthStartIso,
      outboundEmails,
      inboundEmails,
      outboundCostUsd,
      inboundCostUsd,
      variableCostUsd,
      totalInfraCostUsd,
    },
    workspaces: {
      total: totalWorkspaces,
      byPlan,
      estimatedMrrUsd,
      netMonthlyUsd,
    },
    planEconomics: computePlanEconomics(),
  };
}
