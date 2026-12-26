-- =============================================================================
-- Baobab Mail: PostgreSQL Row-Level Security (RLS) Tenant Isolation Migration
-- Date: 2026-12-25
--
-- Idempotent migration that enables PostgreSQL Row-Level Security across all
-- 21 tenant-owned tables. Policies are scoped to:
--   - `app.current_user_id` (UUID set via `withTenantContext(userId, fn)`)
--   - `app.bypass_rls = 'true'` (set via `withAdminBypassContext(fn)` for
--     verified Super Admin, webhook, and cron workflows)
--
-- Note: On Neon / PostgreSQL, table owners bypass RLS unless FORCE ROW LEVEL
-- SECURITY is enabled or queries execute under a dedicated non-owner role.
-- This migration is therefore safe to apply immediately with zero downtime.
-- See the bottom of this file for optional least-privilege role activation.
-- =============================================================================

CREATE OR REPLACE FUNCTION app_current_user_id()
RETURNS UUID
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(current_setting('app.current_user_id', true), '')::uuid;
$$;

CREATE OR REPLACE FUNCTION app_is_rls_bypassed()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(current_setting('app.bypass_rls', true), 'false') = 'true';
$$;

-- 1. Direct `user_id` tenant tables (13 UUID tables + user_progress TEXT)
DO $$
DECLARE
  tbl TEXT;
  direct_tables TEXT[] := ARRAY[
    'domains',
    'api_keys',
    'inboxes',
    'templates',
    'audiences',
    'broadcasts',
    'webhooks',
    'suppressions',
    'api_request_logs',
    'registrant_contacts',
    'orders',
    'registered_domains',
    'pesepay_transactions'
  ];
BEGIN
  FOREACH tbl IN ARRAY direct_tables LOOP
    IF to_regclass('public.' || tbl) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
      EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON public.%I', tbl);
      EXECUTE format(
        'CREATE POLICY tenant_isolation ON public.%I
           FOR ALL
           USING (app_is_rls_bypassed() OR user_id = app_current_user_id())
           WITH CHECK (app_is_rls_bypassed() OR user_id = app_current_user_id())',
        tbl
      );
    END IF;
  END LOOP;

  IF to_regclass('public.user_progress') IS NOT NULL THEN
    ALTER TABLE public.user_progress ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation ON public.user_progress;
    CREATE POLICY tenant_isolation ON public.user_progress
      FOR ALL
      USING (app_is_rls_bypassed() OR user_id = app_current_user_id()::text)
      WITH CHECK (app_is_rls_bypassed() OR user_id = app_current_user_id()::text);
  END IF;
END $$;

-- 2. `team_members` (scoped by `owner_user_id`)
DO $$
BEGIN
  IF to_regclass('public.team_members') IS NOT NULL THEN
    ALTER TABLE public.team_members ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation ON public.team_members;
    CREATE POLICY tenant_isolation ON public.team_members
      FOR ALL
      USING (app_is_rls_bypassed() OR owner_user_id = app_current_user_id())
      WITH CHECK (app_is_rls_bypassed() OR owner_user_id = app_current_user_id());
  END IF;
END $$;

-- 3. Parent-FK child tables (6 tables)
DO $$
BEGIN
  IF to_regclass('public.email_logs') IS NOT NULL AND to_regclass('public.domains') IS NOT NULL THEN
    ALTER TABLE public.email_logs ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation ON public.email_logs;
    CREATE POLICY tenant_isolation ON public.email_logs
      FOR ALL
      USING (
        app_is_rls_bypassed() OR EXISTS (
          SELECT 1 FROM public.domains d
           WHERE d.id = email_logs.domain_id
             AND d.user_id = app_current_user_id()
        )
      )
      WITH CHECK (
        app_is_rls_bypassed() OR EXISTS (
          SELECT 1 FROM public.domains d
           WHERE d.id = email_logs.domain_id
             AND d.user_id = app_current_user_id()
        )
      );
  END IF;

  IF to_regclass('public.webhook_events') IS NOT NULL
     AND to_regclass('public.email_logs') IS NOT NULL
     AND to_regclass('public.domains') IS NOT NULL THEN
    ALTER TABLE public.webhook_events ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation ON public.webhook_events;
    CREATE POLICY tenant_isolation ON public.webhook_events
      FOR ALL
      USING (
        app_is_rls_bypassed() OR EXISTS (
          SELECT 1 FROM public.email_logs el
            JOIN public.domains d ON d.id = el.domain_id
           WHERE el.id = webhook_events.email_log_id
             AND d.user_id = app_current_user_id()
        )
      )
      WITH CHECK (
        app_is_rls_bypassed() OR EXISTS (
          SELECT 1 FROM public.email_logs el
            JOIN public.domains d ON d.id = el.domain_id
           WHERE el.id = webhook_events.email_log_id
             AND d.user_id = app_current_user_id()
        )
      );
  END IF;

  IF to_regclass('public.inbound_messages') IS NOT NULL AND to_regclass('public.inboxes') IS NOT NULL THEN
    ALTER TABLE public.inbound_messages ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation ON public.inbound_messages;
    CREATE POLICY tenant_isolation ON public.inbound_messages
      FOR ALL
      USING (
        app_is_rls_bypassed() OR EXISTS (
          SELECT 1 FROM public.inboxes i
           WHERE i.id = inbound_messages.inbox_id
             AND i.user_id = app_current_user_id()
        )
      )
      WITH CHECK (
        app_is_rls_bypassed() OR EXISTS (
          SELECT 1 FROM public.inboxes i
           WHERE i.id = inbound_messages.inbox_id
             AND i.user_id = app_current_user_id()
        )
      );
  END IF;

  IF to_regclass('public.contacts') IS NOT NULL AND to_regclass('public.audiences') IS NOT NULL THEN
    ALTER TABLE public.contacts ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation ON public.contacts;
    CREATE POLICY tenant_isolation ON public.contacts
      FOR ALL
      USING (
        app_is_rls_bypassed() OR EXISTS (
          SELECT 1 FROM public.audiences a
           WHERE a.id = contacts.audience_id
             AND a.user_id = app_current_user_id()
        )
      )
      WITH CHECK (
        app_is_rls_bypassed() OR EXISTS (
          SELECT 1 FROM public.audiences a
           WHERE a.id = contacts.audience_id
             AND a.user_id = app_current_user_id()
        )
      );
  END IF;

  IF to_regclass('public.webhook_deliveries') IS NOT NULL AND to_regclass('public.webhooks') IS NOT NULL THEN
    ALTER TABLE public.webhook_deliveries ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation ON public.webhook_deliveries;
    CREATE POLICY tenant_isolation ON public.webhook_deliveries
      FOR ALL
      USING (
        app_is_rls_bypassed() OR EXISTS (
          SELECT 1 FROM public.webhooks w
           WHERE w.id = webhook_deliveries.webhook_id
             AND w.user_id = app_current_user_id()
        )
      )
      WITH CHECK (
        app_is_rls_bypassed() OR EXISTS (
          SELECT 1 FROM public.webhooks w
           WHERE w.id = webhook_deliveries.webhook_id
             AND w.user_id = app_current_user_id()
        )
      );
  END IF;

  IF to_regclass('public.order_items') IS NOT NULL AND to_regclass('public.orders') IS NOT NULL THEN
    ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation ON public.order_items;
    CREATE POLICY tenant_isolation ON public.order_items
      FOR ALL
      USING (
        app_is_rls_bypassed() OR EXISTS (
          SELECT 1 FROM public.orders o
           WHERE o.id = order_items.order_id
             AND o.user_id = app_current_user_id()
        )
      )
      WITH CHECK (
        app_is_rls_bypassed() OR EXISTS (
          SELECT 1 FROM public.orders o
           WHERE o.id = order_items.order_id
             AND o.user_id = app_current_user_id()
        )
      );
  END IF;
END $$;

-- =============================================================================
-- Optional: Least-privilege runtime role activation (run manually on Neon
-- only after migrating all query sites to `withTenantContext` /
-- `withAdminBypassContext`):
--
--   CREATE ROLE baobab_app NOINHERIT LOGIN PASSWORD '<strong-random-password>';
--   GRANT USAGE ON SCHEMA public TO baobab_app;
--   GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO baobab_app;
--   GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO baobab_app;
--   ALTER DEFAULT PRIVILEGES IN SCHEMA public
--     GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO baobab_app;
--   -- Then point DATABASE_URL in Vercel to the `baobab_app` role.
-- =============================================================================
