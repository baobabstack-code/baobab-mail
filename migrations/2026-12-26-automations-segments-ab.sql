-- =============================================================================
-- Baobab Mail: Phase 1 Growth Engine Migration
-- Date: 2026-12-26
-- Adds at $0 extra infra cost (Vercel + Neon + Amazon SES):
--   1. Custom JSONB attributes on `contacts` + GIN index
--   2. Dynamic `segments` table with rule-based filtering
--   3. Broadcast `segment_id`, `ab_test_enabled`, `ab_config`, and 'testing' status
--   4. `email_logs.ab_variant` and `email_logs.automation_id`
--   5. Event ingestion (`contact_events`) & drip sequences (`automations`,
--      `automation_steps`, `automation_enrollments`)
--   6. PostgreSQL Row-Level Security (`tenant_isolation`) on all 5 new tables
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

-- 1. Custom attributes on contacts
ALTER TABLE contacts
  ADD COLUMN IF NOT EXISTS attributes JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_contacts_attributes_gin
  ON contacts USING GIN (attributes);

-- 2. Dynamic segments
CREATE TABLE IF NOT EXISTS segments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  audience_id UUID NOT NULL REFERENCES audiences(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  match_type VARCHAR(10) NOT NULL DEFAULT 'all'
    CHECK (match_type IN ('all', 'any')),
  rules JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_segments_user_audience
  ON segments (user_id, audience_id);

-- 3. Extend broadcasts for dynamic segments & A/B testing
ALTER TABLE broadcasts
  ADD COLUMN IF NOT EXISTS segment_id UUID REFERENCES segments(id) ON DELETE SET NULL;

ALTER TABLE broadcasts
  ADD COLUMN IF NOT EXISTS ab_test_enabled BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE broadcasts
  ADD COLUMN IF NOT EXISTS ab_config JSONB;

-- Safely update any existing CHECK constraint on broadcasts.status so 'testing' is allowed
DO $$
DECLARE
  con_rec RECORD;
BEGIN
  FOR con_rec IN
    SELECT con.conname
      FROM pg_constraint con
      JOIN pg_class rel ON rel.oid = con.conrelid
      JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
     WHERE nsp.nspname = 'public'
       AND rel.relname = 'broadcasts'
       AND con.contype = 'c'
       AND pg_get_constraintdef(con.oid) ILIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE public.broadcasts DROP CONSTRAINT IF EXISTS %I', con_rec.conname);
  END LOOP;

  ALTER TABLE public.broadcasts
    ADD CONSTRAINT broadcasts_status_check
    CHECK (status IN ('draft', 'scheduled', 'testing', 'sending', 'sent', 'failed'));
END $$;

-- 4. Extend email_logs for A/B variant tracking & automation attribution
ALTER TABLE email_logs
  ADD COLUMN IF NOT EXISTS ab_variant VARCHAR(4);

ALTER TABLE email_logs
  ADD COLUMN IF NOT EXISTS automation_id UUID;

CREATE INDEX IF NOT EXISTS idx_email_logs_broadcast_variant
  ON email_logs (broadcast_id, ab_variant)
  WHERE broadcast_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_email_logs_automation
  ON email_logs (automation_id)
  WHERE automation_id IS NOT NULL;

-- 5. Contact events (event ingestion pipeline)
CREATE TABLE IF NOT EXISTS contact_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  email VARCHAR(320) NOT NULL,
  event_name VARCHAR(120) NOT NULL,
  properties JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_contact_events_user_name_created
  ON contact_events (user_id, event_name, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_contact_events_user_email_created
  ON contact_events (user_id, LOWER(email), created_at DESC);

-- 6. Event-triggered automations (drip sequences)
CREATE TABLE IF NOT EXISTS automations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'active', 'paused')),
  trigger_type VARCHAR(32) NOT NULL DEFAULT 'event'
    CHECK (trigger_type IN ('event', 'contact_created')),
  trigger_event VARCHAR(120) NOT NULL,
  audience_id UUID REFERENCES audiences(id) ON DELETE SET NULL,
  from_email VARCHAR(255) NOT NULL DEFAULT '',
  reply_to VARCHAR(255),
  allow_reentry BOOLEAN NOT NULL DEFAULT FALSE,
  enrolled_count INTEGER NOT NULL DEFAULT 0,
  completed_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_automations_user_status
  ON automations (user_id, status);

CREATE TABLE IF NOT EXISTS automation_steps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  automation_id UUID NOT NULL REFERENCES automations(id) ON DELETE CASCADE,
  step_order INTEGER NOT NULL,
  step_type VARCHAR(24) NOT NULL
    CHECK (step_type IN ('send_email', 'delay', 'condition')),
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_automation_steps_order
  ON automation_steps (automation_id, step_order);

CREATE TABLE IF NOT EXISTS automation_enrollments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  automation_id UUID NOT NULL REFERENCES automations(id) ON DELETE CASCADE,
  email VARCHAR(320) NOT NULL,
  contact_id UUID REFERENCES contacts(id) ON DELETE SET NULL,
  context_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  current_step_order INTEGER NOT NULL DEFAULT 0,
  status VARCHAR(20) NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'completed', 'exited', 'failed')),
  next_run_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_automation_enrollments_due
  ON automation_enrollments (status, next_run_at)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_automation_enrollments_lookup
  ON automation_enrollments (automation_id, LOWER(email));

-- 7. PostgreSQL Row-Level Security (RLS) on all 5 new tables
DO $$
DECLARE
  tbl TEXT;
  rls_direct TEXT[] := ARRAY[
    'segments',
    'contact_events',
    'automations',
    'automation_enrollments'
  ];
BEGIN
  FOREACH tbl IN ARRAY rls_direct LOOP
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

  IF to_regclass('public.automation_steps') IS NOT NULL AND to_regclass('public.automations') IS NOT NULL THEN
    ALTER TABLE public.automation_steps ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation ON public.automation_steps;
    CREATE POLICY tenant_isolation ON public.automation_steps
      FOR ALL
      USING (
        app_is_rls_bypassed() OR EXISTS (
          SELECT 1 FROM public.automations a
           WHERE a.id = automation_steps.automation_id
             AND a.user_id = app_current_user_id()
        )
      )
      WITH CHECK (
        app_is_rls_bypassed() OR EXISTS (
          SELECT 1 FROM public.automations a
           WHERE a.id = automation_steps.automation_id
             AND a.user_id = app_current_user_id()
        )
      );
  END IF;
END $$;
