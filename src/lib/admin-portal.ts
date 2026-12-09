import { NextRequest } from "next/server";
import { query } from "./database";
import { resolveRequestAuth } from "./middleware";
import { getConfiguredSuperAdminEmails, isSuperAdminEmail } from "./superadmin";

export interface AdminPermissionDef {
  key: string;
  label: string;
  description: string;
}

export const ALL_ADMIN_PERMISSIONS: AdminPermissionDef[] = [
  { key: "*", label: "Full Super Admin", description: "Unrestricted control over every platform capability" },
  { key: "users:read", label: "View Users", description: "Search and inspect customer accounts & usage" },
  { key: "users:write", label: "Manage Users & Plans", description: "Change user plans, verification status, and role assignments" },
  { key: "users:impersonate", label: "Impersonate Users", description: "Sign in as any customer workspace for live troubleshooting" },
  { key: "roles:manage", label: "Manage Roles", description: "Create, edit, and delete custom admin roles" },
  { key: "settings:manage", label: "Platform Settings", description: "Toggle feature flags, signups, maintenance mode, and quotas" },
  { key: "payments:read", label: "View Payments", description: "Inspect Pesepay transactions, orders, and revenue" },
  { key: "tlds:manage", label: "Domain TLD Pricing", description: "Edit wholesale and retail pricing for African & global TLDs" },
  { key: "costs:read", label: "Operating Costs", description: "View AWS SES unit economics and infrastructure margins" },
  { key: "audit:read", label: "Audit Logs", description: "View the immutable Super Admin security audit trail" },
];

export interface PlatformSettingsMap {
  signups_enabled: boolean;
  block_disposable_signups: boolean;
  maintenance_mode: boolean;
  maintenance_banner: string;
  pesepay_enabled: boolean;
  github_oauth_enabled: boolean;
  google_oauth_enabled: boolean;
  free_monthly_limit: number;
  free_daily_limit: number;
  free_domain_limit: number;
  free_inbox_limit: number;
  free_contact_limit: number;
  pro_price_usd: number;
  pro_monthly_limit: number;
  pro_domain_limit: number;
  pro_inbox_limit: number;
  pro_contact_limit: number;
  scale_price_usd: number;
  scale_monthly_limit: number;
  scale_contact_limit: number;
}

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettingsMap = {
  signups_enabled: true,
  block_disposable_signups: true,
  maintenance_mode: false,
  maintenance_banner: "",
  pesepay_enabled: true,
  github_oauth_enabled: true,
  google_oauth_enabled: true,
  free_monthly_limit: 3500,
  free_daily_limit: 150,
  free_domain_limit: 5,
  free_inbox_limit: 5,
  free_contact_limit: 1000,
  pro_price_usd: 15,
  pro_monthly_limit: 75000,
  pro_domain_limit: 25,
  pro_inbox_limit: 25,
  pro_contact_limit: 25000,
  scale_price_usd: 49,
  scale_monthly_limit: 250000,
  scale_contact_limit: 100000,
};

let tablesReady = false;

export async function ensureAdminPortalTables(): Promise<void> {
  if (tablesReady) return;

  await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS custom_monthly_limit INTEGER`).catch(() => {});
  await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS is_suspended BOOLEAN NOT NULL DEFAULT FALSE`).catch(() => {});

  await query(`
    CREATE TABLE IF NOT EXISTS admin_roles (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      name TEXT UNIQUE NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
      is_system BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS user_admin_roles (
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role_id UUID NOT NULL REFERENCES admin_roles(id) ON DELETE CASCADE,
      assigned_by TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (user_id, role_id)
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS platform_settings (
      key TEXT PRIMARY KEY,
      value JSONB NOT NULL,
      updated_by TEXT,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS admin_audit_logs (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      actor_user_id UUID,
      actor_email TEXT NOT NULL,
      action TEXT NOT NULL,
      target_type TEXT,
      target_id TEXT,
      metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  // Seed default system roles idempotently
  const seedRoles: Array<{ name: string; description: string; permissions: string[] }> = [
    {
      name: "Super Admin",
      description: "Unrestricted platform owner access across all tenants, billing, roles, and impersonation.",
      permissions: ["*"],
    },
    {
      name: "Support Agent",
      description: "Inspect customer accounts, view payments, and impersonate workspaces to resolve tickets.",
      permissions: ["users:read", "users:impersonate", "payments:read"],
    },
    {
      name: "Billing Manager",
      description: "Manage customer plans, domain TLD pricing, payments, and operating cost margins.",
      permissions: ["users:read", "users:write", "payments:read", "tlds:manage", "costs:read"],
    },
    {
      name: "Platform Operator",
      description: "Manage live feature flags, maintenance banners, and review security audit logs.",
      permissions: ["settings:manage", "audit:read", "users:read"],
    },
  ];

  for (const r of seedRoles) {
    await query(
      `INSERT INTO admin_roles (name, description, permissions, is_system)
       VALUES ($1, $2, $3::jsonb, TRUE)
       ON CONFLICT (name) DO NOTHING`,
      [r.name, r.description, JSON.stringify(r.permissions)]
    );
  }

  // Auto-migrate configured Super Admin emails and all existing admin accounts (is_admin = TRUE)
  // so every admin account holds full Super Admin privileges in the portal.
  const configuredEmails = getConfiguredSuperAdminEmails();
  if (configuredEmails.length > 0) {
    await query(
      `UPDATE users
          SET is_admin = TRUE,
              plan = 'enterprise',
              email_verified = TRUE
        WHERE LOWER(email) = ANY($1::text[])
          AND (is_admin IS DISTINCT FROM TRUE OR plan IS DISTINCT FROM 'enterprise' OR email_verified IS DISTINCT FROM TRUE)`,
      [configuredEmails]
    );
  }

  await query(
    `INSERT INTO user_admin_roles (user_id, role_id)
     SELECT u.id, r.id
       FROM users u
       JOIN admin_roles r ON r.name = 'Super Admin'
      WHERE u.is_admin = TRUE
     ON CONFLICT (user_id, role_id) DO NOTHING`
  );

  tablesReady = true;
}

export interface SuperAdminActor {
  userId: string;
  email: string;
  name: string;
  isOwnerSuperAdmin: boolean;
  permissions: string[];
}

export async function requireAdminActor(
  request: NextRequest,
  requiredPermission?: string
): Promise<SuperAdminActor | null> {
  const auth = await resolveRequestAuth(request);
  if (!auth) return null;

  await ensureAdminPortalTables();

  const uRes = await query("SELECT id, email, name, is_admin FROM users WHERE id = $1 LIMIT 1", [auth.userId]);
  const user = uRes.rows[0] as { id: string; email?: string; name?: string; is_admin?: boolean } | undefined;
  if (!user?.email) return null;

  const isOwner = isSuperAdminEmail(user.email) || Boolean(user.is_admin);
  if (isOwner) {
    return {
      userId: user.id,
      email: user.email,
      name: user.name || user.email,
      isOwnerSuperAdmin: true,
      permissions: ["*"],
    };
  }

  // Check assigned custom/system roles in user_admin_roles
  const roleRes = await query(
    `SELECT r.permissions
       FROM user_admin_roles uar
       JOIN admin_roles r ON r.id = uar.role_id
      WHERE uar.user_id = $1`,
    [user.id]
  );

  const permSet = new Set<string>();
  for (const row of roleRes.rows as Array<{ permissions?: string[] }>) {
    if (Array.isArray(row.permissions)) {
      for (const p of row.permissions) permSet.add(p);
    }
  }

  if (permSet.size === 0) return null;
  if (requiredPermission && !permSet.has("*") && !permSet.has(requiredPermission)) {
    return null;
  }

  return {
    userId: user.id,
    email: user.email,
    name: user.name || user.email,
    isOwnerSuperAdmin: false,
    permissions: Array.from(permSet),
  };
}

export async function recordAdminAudit(params: {
  actorUserId: string;
  actorEmail: string;
  action: string;
  targetType?: string;
  targetId?: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  await ensureAdminPortalTables();
  await query(
    `INSERT INTO admin_audit_logs (actor_user_id, actor_email, action, target_type, target_id, metadata)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
    [
      params.actorUserId,
      params.actorEmail,
      params.action,
      params.targetType || null,
      params.targetId || null,
      JSON.stringify(params.metadata || {}),
    ]
  ).catch((err) => console.error("Failed to write admin audit log:", err));
}

export async function getPlatformSettings(): Promise<PlatformSettingsMap> {
  await ensureAdminPortalTables();
  const res = await query("SELECT key, value FROM platform_settings");
  const merged: Record<string, unknown> = { ...DEFAULT_PLATFORM_SETTINGS };
  for (const row of res.rows as Array<{ key: string; value: unknown }>) {
    if (row.key in DEFAULT_PLATFORM_SETTINGS) {
      merged[row.key] = row.value;
    }
  }
  return merged as unknown as PlatformSettingsMap;
}

export async function updatePlatformSettings(
  updates: Partial<PlatformSettingsMap>,
  updatedBy: string
): Promise<PlatformSettingsMap> {
  await ensureAdminPortalTables();
  for (const [key, val] of Object.entries(updates)) {
    if (!(key in DEFAULT_PLATFORM_SETTINGS)) continue;
    await query(
      `INSERT INTO platform_settings (key, value, updated_by, updated_at)
       VALUES ($1, $2::jsonb, $3, NOW())
       ON CONFLICT (key) DO UPDATE
       SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = NOW()`,
      [key, JSON.stringify(val), updatedBy]
    );
  }
  return getPlatformSettings();
}
