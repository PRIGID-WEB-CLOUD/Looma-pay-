-- LOOMA PAY — Migration 0003: Merchant Branding (Logo, Powered By, Contact), Scoped API Key Triples, & Products/Subscriptions
ALTER TABLE business_accounts
  ADD COLUMN IF NOT EXISTS checkout_brand_name VARCHAR(80),
  ADD COLUMN IF NOT EXISTS payment_link_brand_name VARCHAR(80),
  ADD COLUMN IF NOT EXISTS checkout_icon VARCHAR(24),
  ADD COLUMN IF NOT EXISTS checkout_accent_color VARCHAR(24),
  ADD COLUMN IF NOT EXISTS custom_logo_url TEXT,
  ADD COLUMN IF NOT EXISTS show_powered_by BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS powered_by_label VARCHAR(80),
  ADD COLUMN IF NOT EXISTS contact_phone VARCHAR(64),
  ADD COLUMN IF NOT EXISTS contact_email VARCHAR(255);

ALTER TABLE api_keys
  ADD COLUMN IF NOT EXISTS business_id UUID REFERENCES business_accounts(id),
  ADD COLUMN IF NOT EXISTS label VARCHAR(120),
  ADD COLUMN IF NOT EXISTS publishable_key VARCHAR(128),
  ADD COLUMN IF NOT EXISTS secret_key_hash CHAR(64),
  ADD COLUMN IF NOT EXISTS secret_key_masked VARCHAR(96),
  ADD COLUMN IF NOT EXISTS encrypted_key_ciphertext TEXT,
  ADD COLUMN IF NOT EXISTS encrypted_key_masked VARCHAR(96);

CREATE TABLE IF NOT EXISTS merchant_products (
  id VARCHAR(64) PRIMARY KEY,
  merchant_business_id UUID NOT NULL REFERENCES business_accounts(id),
  name VARCHAR(120) NOT NULL,
  description TEXT NOT NULL,
  billing_type VARCHAR(24) NOT NULL DEFAULT 'RECURRING',
  billing_interval VARCHAR(24),
  currency CHAR(3) NOT NULL,
  unit_amount_minor BIGINT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_merchant_products_business ON merchant_products (merchant_business_id, active);

ALTER TABLE payment_intents
  ADD COLUMN IF NOT EXISTS product_id VARCHAR(64) REFERENCES merchant_products(id);
