-- LOOMA PAY — Migration 0005: Financial Engine Hardening, FX & Beneficiaries, Checkout/Links,
-- Invoicing, Recurring Billing, Marketplace Connect, Disputes, Virtual Accounts, Card Issuing & Developer Logs.
-- All monetary columns use BIGINT integer minor units. Idempotent DDL (IF NOT EXISTS).

BEGIN;

-- 1. Hardening: Payment Intent 9-state lifecycle, partial capture/refund tracking, provider evidence
ALTER TABLE payment_intents
  ADD COLUMN IF NOT EXISTS authorized_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS captured_minor BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS refunded_minor BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS provider_id VARCHAR(128),
  ADD COLUMN IF NOT EXISTS provider_transaction_id VARCHAR(255),
  ADD COLUMN IF NOT EXISTS provider_evidence_json JSONB NOT NULL DEFAULT '[]'::jsonb;

-- Provider events replay & deduplication index
CREATE UNIQUE INDEX IF NOT EXISTS provider_events_provider_event_uidx
  ON provider_events (provider_id, provider_event_id);

-- Encrypted per-tenant provider credentials with key-version metadata
CREATE TABLE IF NOT EXISTS provider_credentials (
  id UUID PRIMARY KEY,
  business_id UUID NOT NULL REFERENCES business_accounts(id) ON DELETE CASCADE,
  provider_id VARCHAR(128) NOT NULL,
  environment VARCHAR(16) NOT NULL DEFAULT 'sandbox',
  key_version VARCHAR(32) NOT NULL DEFAULT 'v1',
  encrypted_payload TEXT NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE',
  revoked_at TIMESTAMPTZ,
  rotated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (business_id, provider_id, environment)
);

-- 2. Beneficiaries & Enhanced Payment Links
CREATE TABLE IF NOT EXISTS beneficiaries (
  id UUID PRIMARY KEY,
  owner_type VARCHAR(16) NOT NULL,
  owner_id UUID NOT NULL,
  name VARCHAR(255) NOT NULL,
  rail VARCHAR(32) NOT NULL,
  currency VARCHAR(8) NOT NULL,
  country_code VARCHAR(4) NOT NULL,
  provider_id VARCHAR(128),
  destination_identifier VARCHAR(255) NOT NULL,
  bank_code VARCHAR(64),
  verified BOOLEAN NOT NULL DEFAULT FALSE,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS payment_links (
  id UUID PRIMARY KEY,
  owner_type VARCHAR(16) NOT NULL,
  owner_id UUID NOT NULL,
  destination_account_id UUID NOT NULL,
  url_slug VARCHAR(128) NOT NULL UNIQUE,
  title VARCHAR(255) NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  link_type VARCHAR(32) NOT NULL DEFAULT 'FIXED_AMOUNT',
  product_id UUID,
  currency VARCHAR(8) NOT NULL,
  amount_minor BIGINT,
  min_amount_minor BIGINT,
  max_amount_minor BIGINT,
  single_use BOOLEAN NOT NULL DEFAULT FALSE,
  consumed_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  allowed_payment_methods JSONB NOT NULL DEFAULT '[]'::jsonb,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  views_count INTEGER NOT NULL DEFAULT 0,
  collections_count INTEGER NOT NULL DEFAULT 0,
  total_collected_minor BIGINT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Invoicing & Credit Notes (Programme 6)
CREATE TABLE IF NOT EXISTS invoices (
  id UUID PRIMARY KEY,
  business_id UUID NOT NULL,
  invoice_number VARCHAR(64) NOT NULL UNIQUE,
  public_token VARCHAR(128) NOT NULL UNIQUE,
  customer_name VARCHAR(255) NOT NULL,
  customer_email VARCHAR(255) NOT NULL,
  customer_phone VARCHAR(64),
  currency VARCHAR(8) NOT NULL,
  subtotal_minor BIGINT NOT NULL,
  tax_minor BIGINT NOT NULL DEFAULT 0,
  discount_minor BIGINT NOT NULL DEFAULT 0,
  total_minor BIGINT NOT NULL,
  amount_paid_minor BIGINT NOT NULL DEFAULT 0,
  amount_due_minor BIGINT NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'DRAFT',
  due_date TIMESTAMPTZ NOT NULL,
  issued_at TIMESTAMPTZ,
  paid_at TIMESTAMPTZ,
  voided_at TIMESTAMPTZ,
  subscription_id UUID,
  notes TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS invoice_items (
  id UUID PRIMARY KEY,
  invoice_id UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  description VARCHAR(500) NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1,
  unit_amount_minor BIGINT NOT NULL,
  tax_rate_bps INTEGER NOT NULL DEFAULT 0,
  total_minor BIGINT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS invoice_payments (
  id UUID PRIMARY KEY,
  invoice_id UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  payment_intent_id UUID,
  transaction_id UUID,
  amount_minor BIGINT NOT NULL,
  currency VARCHAR(8) NOT NULL,
  paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS credit_notes (
  id UUID PRIMARY KEY,
  invoice_id UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  business_id UUID NOT NULL,
  credit_note_number VARCHAR(64) NOT NULL UNIQUE,
  amount_minor BIGINT NOT NULL,
  currency VARCHAR(8) NOT NULL,
  reason TEXT NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'ISSUED',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Recurring Billing, Plans, Dunning & Durable Jobs (Programme 5)
CREATE TABLE IF NOT EXISTS billing_plans (
  id UUID PRIMARY KEY,
  business_id UUID NOT NULL,
  name VARCHAR(255) NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  pricing_model VARCHAR(32) NOT NULL DEFAULT 'FLAT',
  currency VARCHAR(8) NOT NULL,
  unit_amount_minor BIGINT NOT NULL,
  setup_fee_minor BIGINT NOT NULL DEFAULT 0,
  interval VARCHAR(32) NOT NULL DEFAULT 'MONTHLY',
  trial_days INTEGER NOT NULL DEFAULT 0,
  tiers_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS subscriptions (
  id UUID PRIMARY KEY,
  business_id UUID NOT NULL,
  plan_id UUID REFERENCES billing_plans(id),
  customer_name VARCHAR(255) NOT NULL,
  customer_email VARCHAR(255) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE',
  currency VARCHAR(8) NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1,
  unit_amount_minor BIGINT NOT NULL,
  current_period_start TIMESTAMPTZ NOT NULL,
  current_period_end TIMESTAMPTZ NOT NULL,
  trial_ends_at TIMESTAMPTZ,
  cancel_at_period_end BOOLEAN NOT NULL DEFAULT FALSE,
  dunning_attempt_count INTEGER NOT NULL DEFAULT 0,
  next_retry_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS usage_records (
  id UUID PRIMARY KEY,
  subscription_id UUID NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
  quantity BIGINT NOT NULL,
  idempotency_key VARCHAR(128) NOT NULL UNIQUE,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS background_jobs (
  id UUID PRIMARY KEY,
  job_type VARCHAR(64) NOT NULL,
  idempotency_key VARCHAR(160) UNIQUE,
  payload JSONB NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'PENDING',
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 5,
  run_after TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_error TEXT,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Marketplace Connect & Split Payments (Programme 7)
CREATE TABLE IF NOT EXISTS connected_accounts (
  id UUID PRIMARY KEY,
  platform_business_id UUID NOT NULL,
  merchant_business_id UUID,
  display_name VARCHAR(255) NOT NULL,
  country_code VARCHAR(4) NOT NULL,
  default_currency VARCHAR(8) NOT NULL,
  email VARCHAR(255) NOT NULL,
  kyc_status VARCHAR(32) NOT NULL DEFAULT 'PENDING',
  status VARCHAR(32) NOT NULL DEFAULT 'ONBOARDING',
  payout_schedule VARCHAR(32) NOT NULL DEFAULT 'DAILY',
  platform_fee_bps INTEGER NOT NULL DEFAULT 0,
  settlement_account_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS payment_splits (
  id UUID PRIMARY KEY,
  payment_intent_id UUID NOT NULL,
  connected_account_id UUID NOT NULL REFERENCES connected_accounts(id),
  currency VARCHAR(8) NOT NULL,
  share_minor BIGINT NOT NULL,
  platform_fee_minor BIGINT NOT NULL DEFAULT 0,
  net_minor BIGINT NOT NULL,
  refunded_minor BIGINT NOT NULL DEFAULT 0,
  status VARCHAR(32) NOT NULL DEFAULT 'PENDING',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Risk, AML, Disputes & Chargebacks (Programme 10)
CREATE TABLE IF NOT EXISTS disputes (
  id UUID PRIMARY KEY,
  business_id UUID NOT NULL,
  payment_intent_id UUID NOT NULL,
  transaction_id UUID,
  provider_dispute_id VARCHAR(128),
  currency VARCHAR(8) NOT NULL,
  amount_minor BIGINT NOT NULL,
  reason VARCHAR(64) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'NEEDS_RESPONSE',
  evidence_due_by TIMESTAMPTZ NOT NULL,
  evidence_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS aml_rules (
  id UUID PRIMARY KEY,
  code VARCHAR(64) NOT NULL UNIQUE,
  name VARCHAR(255) NOT NULL,
  rule_type VARCHAR(32) NOT NULL,
  threshold_minor BIGINT,
  window_seconds INTEGER,
  max_count INTEGER,
  action VARCHAR(32) NOT NULL DEFAULT 'FLAG',
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Virtual Bank Accounts (Programme 8)
CREATE TABLE IF NOT EXISTS virtual_accounts (
  id UUID PRIMARY KEY,
  owner_type VARCHAR(16) NOT NULL,
  owner_id UUID NOT NULL,
  financial_account_id UUID NOT NULL,
  partner_code VARCHAR(64) NOT NULL,
  partner_account_id VARCHAR(128),
  currency VARCHAR(8) NOT NULL,
  country_code VARCHAR(4) NOT NULL,
  account_number VARCHAR(64) NOT NULL UNIQUE,
  routing_code VARCHAR(64),
  iban VARCHAR(64),
  bank_name VARCHAR(255) NOT NULL,
  account_holder_name VARCHAR(255) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  closed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS virtual_account_deposits (
  id UUID PRIMARY KEY,
  virtual_account_id UUID NOT NULL REFERENCES virtual_accounts(id),
  partner_event_id VARCHAR(160) NOT NULL UNIQUE,
  sender_name VARCHAR(255),
  sender_account VARCHAR(128),
  currency VARCHAR(8) NOT NULL,
  amount_minor BIGINT NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'CREDITED',
  transaction_id UUID,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Card Issuing (Programme 9 — Partner-Backed)
CREATE TABLE IF NOT EXISTS cardholders (
  id UUID PRIMARY KEY,
  owner_type VARCHAR(16) NOT NULL,
  owner_id UUID NOT NULL,
  partner_code VARCHAR(64) NOT NULL,
  partner_cardholder_id VARCHAR(128),
  full_name VARCHAR(255) NOT NULL,
  email VARCHAR(255) NOT NULL,
  phone VARCHAR(64) NOT NULL,
  country_code VARCHAR(4) NOT NULL,
  kyc_verified BOOLEAN NOT NULL DEFAULT FALSE,
  status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS issued_cards (
  id UUID PRIMARY KEY,
  cardholder_id UUID NOT NULL REFERENCES cardholders(id),
  funding_account_id UUID NOT NULL,
  partner_code VARCHAR(64) NOT NULL,
  partner_card_id VARCHAR(128),
  card_type VARCHAR(16) NOT NULL DEFAULT 'VIRTUAL',
  currency VARCHAR(8) NOT NULL,
  brand VARCHAR(32) NOT NULL DEFAULT 'VISA',
  last4 VARCHAR(4) NOT NULL,
  exp_month INTEGER NOT NULL,
  exp_year INTEGER NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE',
  spending_limit_minor BIGINT NOT NULL,
  spending_interval VARCHAR(32) NOT NULL DEFAULT 'MONTHLY',
  spent_current_period_minor BIGINT NOT NULL DEFAULT 0,
  allowed_mccs JSONB NOT NULL DEFAULT '[]'::jsonb,
  blocked_mccs JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS card_authorizations (
  id UUID PRIMARY KEY,
  card_id UUID NOT NULL REFERENCES issued_cards(id),
  partner_auth_id VARCHAR(160) NOT NULL UNIQUE,
  merchant_name VARCHAR(255) NOT NULL,
  merchant_mcc VARCHAR(16) NOT NULL,
  currency VARCHAR(8) NOT NULL,
  amount_minor BIGINT NOT NULL,
  decision VARCHAR(16) NOT NULL,
  decline_reason VARCHAR(128),
  settled_minor BIGINT NOT NULL DEFAULT 0,
  status VARCHAR(32) NOT NULL DEFAULT 'PENDING',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Developer Request Logs & Provider Health (Programmes 12 & 13)
CREATE TABLE IF NOT EXISTS api_request_logs (
  id UUID PRIMARY KEY,
  request_id VARCHAR(64) NOT NULL,
  business_id UUID,
  api_key_id UUID,
  method VARCHAR(16) NOT NULL,
  path VARCHAR(512) NOT NULL,
  status_code INTEGER NOT NULL,
  duration_ms INTEGER NOT NULL,
  ip_address VARCHAR(64),
  error_code VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS provider_health_checks (
  id UUID PRIMARY KEY,
  provider_id VARCHAR(128) NOT NULL,
  status VARCHAR(32) NOT NULL,
  latency_ms INTEGER,
  error_rate_bps INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMIT;
