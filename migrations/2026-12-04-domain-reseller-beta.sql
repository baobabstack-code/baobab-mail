-- Domain Reseller Platform (Beta) schema
-- Compatible with Baobab Mail PostgreSQL (keeps existing `domains` table for email sending intact)

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS is_admin BOOLEAN DEFAULT FALSE;

-- 1. ICANN Registrant Contacts
CREATE TABLE IF NOT EXISTS registrant_contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  first_name VARCHAR(120) NOT NULL,
  last_name VARCHAR(120) NOT NULL,
  organization VARCHAR(180) DEFAULT '',
  email VARCHAR(255) NOT NULL,
  phone_country_code VARCHAR(10) NOT NULL DEFAULT '1',
  phone VARCHAR(40) NOT NULL,
  address1 VARCHAR(255) NOT NULL,
  city VARCHAR(120) NOT NULL,
  state VARCHAR(120) NOT NULL,
  postal_code VARCHAR(40) NOT NULL,
  country CHAR(2) NOT NULL DEFAULT 'US',
  dna_contact_handle VARCHAR(64),
  is_default BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_registrant_contacts_user_id ON registrant_contacts(user_id);

-- 2. TLD Wholesale & Retail Pricing Catalogue
CREATE TABLE IF NOT EXISTS tld_pricing (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tld VARCHAR(64) NOT NULL UNIQUE,
  wholesale_cost NUMERIC(10, 2) NOT NULL,
  retail_register_price NUMERIC(10, 2) NOT NULL,
  retail_renew_price NUMERIC(10, 2) NOT NULL,
  retail_transfer_price NUMERIC(10, 2) NOT NULL,
  currency VARCHAR(8) NOT NULL DEFAULT 'USD',
  min_years INTEGER NOT NULL DEFAULT 1,
  max_years INTEGER NOT NULL DEFAULT 10,
  is_privacy_available BOOLEAN NOT NULL DEFAULT TRUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tld_pricing_active ON tld_pricing(is_active, tld);

-- 3. Reseller Orders
CREATE TABLE IF NOT EXISTS orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  registrant_contact_id UUID REFERENCES registrant_contacts(id) ON DELETE SET NULL,
  total_amount NUMERIC(10, 2) NOT NULL,
  currency VARCHAR(8) NOT NULL DEFAULT 'USD',
  payment_status VARCHAR(32) NOT NULL DEFAULT 'pending'
    CHECK (payment_status IN ('pending', 'paid', 'failed', 'refunded')),
  payment_intent_id VARCHAR(255),
  idempotency_key VARCHAR(128) UNIQUE,
  provider_mode VARCHAR(32) NOT NULL DEFAULT 'mock',
  refund_flagged BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_payment_intent ON orders(payment_intent_id);

-- 4. Order Line Items
CREATE TABLE IF NOT EXISTS order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  domain_name VARCHAR(255) NOT NULL,
  action VARCHAR(32) NOT NULL CHECK (action IN ('register', 'renew', 'transfer')),
  years INTEGER NOT NULL DEFAULT 1 CHECK (years >= 1 AND years <= 10),
  price NUMERIC(10, 2) NOT NULL,
  provisioning_status VARCHAR(32) NOT NULL DEFAULT 'queued'
    CHECK (provisioning_status IN ('queued', 'processing', 'completed', 'failed')),
  registrar_domain_id VARCHAR(255),
  correlation_id VARCHAR(128),
  error_code VARCHAR(128),
  error_message TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items(order_id);

-- 5. Registered Reseller Domains (separate from email-sending `domains` table)
CREATE TABLE IF NOT EXISTS registered_domains (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  domain_name VARCHAR(255) NOT NULL UNIQUE,
  registrar_provider VARCHAR(32) NOT NULL DEFAULT 'mock',
  registrar_domain_id VARCHAR(255),
  status VARCHAR(40) NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'expired', 'pending_verification', 'waiting_for_document')),
  registered_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
  auto_renew BOOLEAN NOT NULL DEFAULT FALSE,
  whois_privacy BOOLEAN NOT NULL DEFAULT TRUE,
  transfer_lock BOOLEAN NOT NULL DEFAULT TRUE,
  nameservers JSONB NOT NULL DEFAULT '["ns1.baobabstack.com", "ns2.baobabstack.com"]'::jsonb,
  registrant_contact_id UUID REFERENCES registrant_contacts(id) ON DELETE SET NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_registered_domains_user_id ON registered_domains(user_id, expires_at ASC);

-- Seed initial active TLDs if not already present
INSERT INTO tld_pricing (tld, wholesale_cost, retail_register_price, retail_renew_price, retail_transfer_price, is_privacy_available, is_active)
VALUES
  ('.com',    10.44, 13.99, 14.99, 13.99, TRUE,  TRUE),
  ('.net',    11.90, 15.49, 16.49, 15.49, TRUE,  TRUE),
  ('.org',    10.90, 14.49, 15.49, 14.49, TRUE,  TRUE),
  ('.io',     34.00, 44.99, 46.99, 44.99, TRUE,  TRUE),
  ('.co',     24.50, 31.99, 34.99, 31.99, TRUE,  TRUE),
  ('.dev',    13.50, 17.99, 18.99, 17.99, TRUE,  TRUE),
  ('.app',    15.00, 19.99, 20.99, 19.99, TRUE,  TRUE),
  ('.xyz',     2.50,  4.99, 14.99, 12.99, TRUE,  TRUE),
  ('.online',  3.50,  5.99, 29.99, 24.99, TRUE,  TRUE),
  ('.ai',     69.00, 84.99, 89.99, 84.99, FALSE, TRUE)
ON CONFLICT (tld) DO NOTHING;
