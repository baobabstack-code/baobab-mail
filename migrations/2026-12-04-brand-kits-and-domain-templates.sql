-- Domain Brand Kits & Domain-Scoped Branded Email Templates
-- Adds per-domain brand styling/product profile and links templates to domains & categories.

ALTER TABLE domains
  ADD COLUMN IF NOT EXISTS brand_profile JSONB DEFAULT '{}'::jsonb;

ALTER TABLE templates
  ADD COLUMN IF NOT EXISTS domain_id UUID REFERENCES domains(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS category VARCHAR(64) DEFAULT 'custom';

CREATE INDEX IF NOT EXISTS idx_templates_domain_id ON templates(domain_id);
CREATE INDEX IF NOT EXISTS idx_templates_user_domain ON templates(user_id, domain_id);
