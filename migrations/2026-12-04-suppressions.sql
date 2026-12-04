-- Suppression list for automatic bounce/complaint protection and manual blocks
CREATE TABLE IF NOT EXISTS suppressions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  email VARCHAR(255) NOT NULL,
  reason VARCHAR(40) NOT NULL DEFAULT 'manual'
    CHECK (reason IN ('hard_bounce', 'complaint', 'unsubscribe', 'manual')),
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, email)
);

CREATE INDEX IF NOT EXISTS idx_suppressions_user_id ON suppressions(user_id);
CREATE INDEX IF NOT EXISTS idx_suppressions_user_email ON suppressions(user_id, LOWER(email));
