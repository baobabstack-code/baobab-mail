-- Domain-linked Inboxes & Inbound Messages schema
-- Allows creating custom mailboxes (e.g. hello@domain.com, support@domain.com, or catch-all *@domain.com)
-- linked directly to any domain added in the workspace, with receiving, auto-forwarding, auto-reply, and inline replies.

CREATE TABLE IF NOT EXISTS inboxes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  domain_id UUID NOT NULL REFERENCES domains(id) ON DELETE CASCADE,
  local_part VARCHAR(128) NOT NULL,
  address VARCHAR(255) NOT NULL UNIQUE,
  display_name VARCHAR(160) DEFAULT '',
  is_catch_all BOOLEAN NOT NULL DEFAULT FALSE,
  forward_to VARCHAR(255),
  auto_reply_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  auto_reply_subject VARCHAR(255),
  auto_reply_body TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_inboxes_user_id ON inboxes(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_inboxes_domain_id ON inboxes(domain_id);
CREATE INDEX IF NOT EXISTS idx_inboxes_address ON inboxes(LOWER(address));

CREATE TABLE IF NOT EXISTS inbound_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  inbox_id UUID NOT NULL REFERENCES inboxes(id) ON DELETE CASCADE,
  domain_id UUID NOT NULL REFERENCES domains(id) ON DELETE CASCADE,
  direction VARCHAR(16) NOT NULL DEFAULT 'inbound'
    CHECK (direction IN ('inbound', 'outbound')),
  from_email VARCHAR(320) NOT NULL,
  from_name VARCHAR(200),
  to_emails TEXT[] NOT NULL,
  cc_emails TEXT[] DEFAULT '{}',
  reply_to VARCHAR(320),
  subject TEXT NOT NULL DEFAULT '(no subject)',
  text_content TEXT,
  html_content TEXT,
  headers JSONB DEFAULT '{}'::jsonb,
  attachments JSONB DEFAULT '[]'::jsonb,
  message_id VARCHAR(255),
  in_reply_to VARCHAR(255),
  thread_id VARCHAR(255),
  folder VARCHAR(24) NOT NULL DEFAULT 'inbox'
    CHECK (folder IN ('inbox', 'sent', 'archived', 'trash')),
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  is_starred BOOLEAN NOT NULL DEFAULT FALSE,
  received_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_inbound_messages_user_folder ON inbound_messages(user_id, folder, received_at DESC);
CREATE INDEX IF NOT EXISTS idx_inbound_messages_inbox_id ON inbound_messages(inbox_id, received_at DESC);
CREATE INDEX IF NOT EXISTS idx_inbound_messages_thread_id ON inbound_messages(thread_id);

-- Promote platform Super Admin if account already exists
UPDATE users
   SET plan = 'enterprise',
       is_admin = TRUE,
       email_verified = TRUE
 WHERE LOWER(email) = 'nyasha@baobabstack.co.zw';
