-- Phase 2 Lifecycle, Engagement Scoring & Automated Sunset Rules Migration
-- Idempotent and safe to run multiple times on Neon PostgreSQL.

-- 1. Automations: goal/exit-on-event tracking
ALTER TABLE automations
  ADD COLUMN IF NOT EXISTS exit_event VARCHAR(120),
  ADD COLUMN IF NOT EXISTS goal_converted_count INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_automations_user_exit_event
  ON automations (user_id, exit_event)
  WHERE exit_event IS NOT NULL;

-- 2. Automation steps: allow call_webhook and ab_split step types
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT conname
      FROM pg_constraint
     WHERE conrelid = 'automation_steps'::regclass
       AND contype = 'c'
       AND pg_get_constraintdef(oid) ILIKE '%step_type%'
  LOOP
    EXECUTE format('ALTER TABLE automation_steps DROP CONSTRAINT IF EXISTS %I', r.conname);
  END LOOP;
END $$;

ALTER TABLE automation_steps
  ADD CONSTRAINT automation_steps_step_type_check
  CHECK (step_type IN ('send_email', 'delay', 'condition', 'call_webhook', 'ab_split'));

-- 3. Automation enrollments: exit reason and goal conversion timestamp
ALTER TABLE automation_enrollments
  ADD COLUMN IF NOT EXISTS exited_reason TEXT,
  ADD COLUMN IF NOT EXISTS converted_at TIMESTAMP WITH TIME ZONE;

-- 4. Contacts: engagement scoring, counters, and sunset timestamp
ALTER TABLE contacts
  ADD COLUMN IF NOT EXISTS engagement_score INTEGER NOT NULL DEFAULT 50,
  ADD COLUMN IF NOT EXISTS engagement_tier VARCHAR(20) NOT NULL DEFAULT 'new',
  ADD COLUMN IF NOT EXISTS emails_sent_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS opens_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS clicks_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_sent_at TIMESTAMP WITH TIME ZONE,
  ADD COLUMN IF NOT EXISTS last_engaged_at TIMESTAMP WITH TIME ZONE,
  ADD COLUMN IF NOT EXISTS sunset_at TIMESTAMP WITH TIME ZONE;

CREATE INDEX IF NOT EXISTS idx_contacts_audience_engagement_tier
  ON contacts (audience_id, engagement_tier);

CREATE INDEX IF NOT EXISTS idx_contacts_audience_engagement_score
  ON contacts (audience_id, engagement_score);

-- 5. Audiences: automated sunset policy settings
ALTER TABLE audiences
  ADD COLUMN IF NOT EXISTS sunset_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS sunset_after_days INTEGER NOT NULL DEFAULT 90,
  ADD COLUMN IF NOT EXISTS sunset_min_sends INTEGER NOT NULL DEFAULT 3,
  ADD COLUMN IF NOT EXISTS sunset_action VARCHAR(20) NOT NULL DEFAULT 'tag_inactive';
