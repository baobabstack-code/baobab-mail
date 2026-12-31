-- Cloud Email Sandbox Mode (v3.0.0)
-- Adds is_sandbox flag to api_keys and email_logs so staging/CI emails
-- can be captured safely in the workspace without calling AWS SES or
-- consuming production sending quota.

ALTER TABLE api_keys
  ADD COLUMN IF NOT EXISTS is_sandbox BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE email_logs
  ADD COLUMN IF NOT EXISTS is_sandbox BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_email_logs_is_sandbox
  ON email_logs (domain_id, is_sandbox, created_at DESC);
