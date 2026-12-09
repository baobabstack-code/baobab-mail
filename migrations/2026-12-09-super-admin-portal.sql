-- Baobab Mail Super Admin Portal & Admin-to-Super-Admin Migration
-- Safe to run multiple times (fully idempotent).

ALTER TABLE users ADD COLUMN IF NOT EXISTS is_admin BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS custom_monthly_limit INTEGER;
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_suspended BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS admin_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(80) UNIQUE NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_admin_roles (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_id UUID NOT NULL REFERENCES admin_roles(id) ON DELETE CASCADE,
  assigned_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, role_id)
);

CREATE TABLE IF NOT EXISTS platform_settings (
  key VARCHAR(120) PRIMARY KEY,
  value JSONB NOT NULL,
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS admin_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
  actor_email VARCHAR(255) NOT NULL,
  action VARCHAR(120) NOT NULL,
  target_type VARCHAR(80),
  target_id VARCHAR(120),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

INSERT INTO admin_roles (name, description, permissions, is_system)
VALUES
  ('Super Admin', 'Unrestricted platform owner access across all tenants, billing, roles, and impersonation.', '["*"]'::jsonb, TRUE),
  ('Support Agent', 'Inspect customer accounts, view payments, and impersonate workspaces to resolve tickets.', '["users:read","users:impersonate","payments:read"]'::jsonb, TRUE),
  ('Billing Manager', 'Manage customer plans, domain TLD pricing, payments, and operating cost margins.', '["users:read","users:write","payments:read","tlds:manage","costs:read"]'::jsonb, TRUE),
  ('Platform Operator', 'Manage live feature flags, maintenance banners, and review security audit logs.', '["settings:manage","audit:read","users:read"]'::jsonb, TRUE)
ON CONFLICT (name) DO NOTHING;

-- Promote owner Super Admin account
UPDATE users
   SET is_admin = TRUE,
       plan = 'enterprise',
       email_verified = TRUE
 WHERE LOWER(email) = 'nyasha@baobabstack.co.zw';

-- Migrate ALL existing admin accounts to the Super Admin RBAC role & enterprise tier
UPDATE users
   SET plan = 'enterprise',
       email_verified = TRUE
 WHERE is_admin = TRUE;

INSERT INTO user_admin_roles (user_id, role_id)
SELECT u.id, r.id
  FROM users u
  JOIN admin_roles r ON r.name = 'Super Admin'
 WHERE u.is_admin = TRUE
ON CONFLICT (user_id, role_id) DO NOTHING;
