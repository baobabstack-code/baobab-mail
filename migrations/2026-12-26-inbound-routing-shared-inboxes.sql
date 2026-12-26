-- Smart Inbound Routing Rules, Custom Labels & Team Shared Inboxes Migration
-- Idempotent and safe to run multiple times on Neon PostgreSQL.

-- 1. Labels & team assignment columns on inbound_messages
ALTER TABLE inbound_messages
  ADD COLUMN IF NOT EXISTS labels TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS assigned_to VARCHAR(255),
  ADD COLUMN IF NOT EXISTS assigned_at TIMESTAMP WITH TIME ZONE;

CREATE INDEX IF NOT EXISTS idx_inbound_messages_labels
  ON inbound_messages USING GIN (labels);

CREATE INDEX IF NOT EXISTS idx_inbound_messages_assigned
  ON inbound_messages (user_id, assigned_to)
  WHERE assigned_to IS NOT NULL;

-- 2. Smart Inbound Routing Rules table
CREATE TABLE IF NOT EXISTS inbound_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  inbox_id UUID REFERENCES inboxes(id) ON DELETE CASCADE,
  name VARCHAR(160) NOT NULL,
  priority INTEGER NOT NULL DEFAULT 10,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  match_field VARCHAR(20) NOT NULL CHECK (match_field IN ('from', 'to', 'subject', 'body')),
  match_operator VARCHAR(20) NOT NULL CHECK (match_operator IN ('contains', 'equals', 'ends_with', 'regex')),
  match_value TEXT NOT NULL,
  action_label VARCHAR(64),
  action_folder VARCHAR(20) CHECK (action_folder IS NULL OR action_folder IN ('inbox', 'archived', 'trash')),
  action_assign_to VARCHAR(255),
  action_forward_to VARCHAR(255),
  action_webhook_url TEXT,
  hits_count INTEGER NOT NULL DEFAULT 0,
  last_hit_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_inbound_rules_user_priority
  ON inbound_rules (user_id, enabled, priority, created_at);

-- 3. Internal Team Shared Inbox Notes table
CREATE TABLE IF NOT EXISTS inbound_message_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message_id UUID NOT NULL REFERENCES inbound_messages(id) ON DELETE CASCADE,
  author_email VARCHAR(255) NOT NULL,
  body TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_inbound_message_notes_message
  ON inbound_message_notes (message_id, created_at);

-- 4. Enable Row-Level Security (RLS) on both new tenant-owned tables
ALTER TABLE inbound_rules ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON inbound_rules;
CREATE POLICY tenant_isolation ON inbound_rules
  USING (app_current_user_id() IS NULL OR user_id = app_current_user_id())
  WITH CHECK (app_current_user_id() IS NULL OR user_id = app_current_user_id());

ALTER TABLE inbound_message_notes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON inbound_message_notes;
CREATE POLICY tenant_isolation ON inbound_message_notes
  USING (app_current_user_id() IS NULL OR user_id = app_current_user_id())
  WITH CHECK (app_current_user_id() IS NULL OR user_id = app_current_user_id());
