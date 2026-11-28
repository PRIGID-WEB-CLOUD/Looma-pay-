-- LOOMA PAY — Versioned PostgreSQL Migration 0001
-- Double-Entry Accounting Ledger, Identity, Compliance, Transactions, Providers, FX, Developers & Security
-- Strictly enforces integer minor units (BIGINT) for all monetary fields.

BEGIN;

-- ============================================================================
-- 1. IDENTITY TABLES
-- ============================================================================

CREATE TABLE IF NOT EXISTS pay_users (
  id UUID PRIMARY KEY,
  looma_auth_id VARCHAR(128) NOT NULL UNIQUE,
  email VARCHAR(255) NOT NULL UNIQUE,
  full_name VARCHAR(255) NOT NULL,
  phone VARCHAR(64),
  country_code CHAR(2) NOT NULL DEFAULT 'GH',
  mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  passkey_registered BOOLEAN NOT NULL DEFAULT FALSE,
  social_verified_badge BOOLEAN NOT NULL DEFAULT FALSE, -- Social badge NEVER counts as financial KYC
  status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('PENDING', 'ACTIVE', 'RESTRICTED', 'SUSPENDED', 'CLOSED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS legal_entities (
  id UUID PRIMARY KEY,
  registered_name VARCHAR(255) NOT NULL,
  registration_number VARCHAR(128) NOT NULL,
  tax_identification_number VARCHAR(128),
  jurisdiction_country CHAR(2) NOT NULL,
  entity_type VARCHAR(64) NOT NULL,
  incorporation_date DATE,
  registered_address TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS financial_profiles (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES pay_users(id) ON DELETE RESTRICT,
  kyc_tier VARCHAR(32) NOT NULL DEFAULT 'TIER_0' CHECK (kyc_tier IN ('TIER_0', 'TIER_1', 'TIER_2', 'TIER_3')),
  kyc_status VARCHAR(32) NOT NULL DEFAULT 'UNVERIFIED' CHECK (kyc_status IN ('UNVERIFIED', 'PENDING_REVIEW', 'APPROVED', 'REJECTED', 'EXPIRED')),
  risk_rating VARCHAR(32) NOT NULL DEFAULT 'LOW' CHECK (risk_rating IN ('LOW', 'MEDIUM', 'HIGH', 'PROHIBITED')),
  pep_status BOOLEAN NOT NULL DEFAULT FALSE,
  sanctions_clear BOOLEAN NOT NULL DEFAULT TRUE,
  default_currency CHAR(3) NOT NULL DEFAULT 'GHS',
  jurisdiction CHAR(2) NOT NULL DEFAULT 'GH',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id)
);

CREATE TABLE IF NOT EXISTS business_accounts (
  id UUID PRIMARY KEY,
  legal_entity_id UUID REFERENCES legal_entities(id) ON DELETE RESTRICT,
  display_name VARCHAR(255) NOT NULL,
  merchant_category_code VARCHAR(16) NOT NULL DEFAULT '5399',
  country_code CHAR(2) NOT NULL DEFAULT 'GH',
  default_currency CHAR(3) NOT NULL DEFAULT 'GHS',
  kyb_status VARCHAR(32) NOT NULL DEFAULT 'PENDING' CHECK (kyb_status IN ('UNVERIFIED', 'PENDING', 'APPROVED', 'REJECTED', 'RESTRICTED')),
  status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('PENDING', 'ACTIVE', 'RESTRICTED', 'SUSPENDED', 'CLOSED')),
  dual_approval_threshold_minor BIGINT NOT NULL DEFAULT 500000, -- e.g. 5,000.00 GHS in pesewas
  payout_destination_verified BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS account_memberships (
  id UUID PRIMARY KEY,
  business_id UUID NOT NULL REFERENCES business_accounts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES pay_users(id) ON DELETE CASCADE,
  role VARCHAR(32) NOT NULL CHECK (role IN ('OWNER', 'ADMIN', 'FINANCE_STAFF', 'VIEWER')),
  status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('INVITED', 'ACTIVE', 'REVOKED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(business_id, user_id)
);

-- ============================================================================
-- 2. COMPLIANCE & RISK TABLES
-- ============================================================================

CREATE TABLE IF NOT EXISTS kyc_cases (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES pay_users(id) ON DELETE RESTRICT,
  requested_tier VARCHAR(32) NOT NULL,
  status VARCHAR(32) NOT NULL CHECK (status IN ('SUBMITTED', 'IN_REVIEW', 'APPROVED', 'REJECTED', 'ESCALATED')),
  id_document_type VARCHAR(64) NOT NULL,
  id_document_number_masked VARCHAR(64) NOT NULL,
  reviewer_id UUID REFERENCES pay_users(id),
  decision_notes TEXT,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  decided_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS kyc_documents (
  id UUID PRIMARY KEY,
  kyc_case_id UUID NOT NULL REFERENCES kyc_cases(id) ON DELETE RESTRICT,
  document_type VARCHAR(64) NOT NULL,
  r2_object_key VARCHAR(512) NOT NULL,
  sha256_checksum CHAR(64) NOT NULL,
  encrypted_at_rest BOOLEAN NOT NULL DEFAULT TRUE,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS kyb_cases (
  id UUID PRIMARY KEY,
  business_id UUID NOT NULL REFERENCES business_accounts(id) ON DELETE RESTRICT,
  legal_entity_id UUID REFERENCES legal_entities(id),
  status VARCHAR(32) NOT NULL CHECK (status IN ('SUBMITTED', 'IN_REVIEW', 'APPROVED', 'REJECTED')),
  reviewer_id UUID REFERENCES pay_users(id),
  notes TEXT,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  decided_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS beneficial_owners (
  id UUID PRIMARY KEY,
  legal_entity_id UUID NOT NULL REFERENCES legal_entities(id) ON DELETE RESTRICT,
  full_name VARCHAR(255) NOT NULL,
  nationality CHAR(2) NOT NULL,
  ownership_percentage_bps INTEGER NOT NULL CHECK (ownership_percentage_bps BETWEEN 1 AND 10000),
  is_pep BOOLEAN NOT NULL DEFAULT FALSE,
  verified BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sanctions_checks (
  id UUID PRIMARY KEY,
  subject_type VARCHAR(32) NOT NULL CHECK (subject_type IN ('USER', 'BUSINESS', 'BENEFICIAL_OWNER')),
  subject_id UUID NOT NULL,
  Watchlist_provider VARCHAR(64) NOT NULL,
  result VARCHAR(32) NOT NULL CHECK (result IN ('CLEAR', 'POTENTIAL_MATCH', 'CONFIRMED_MATCH')),
  checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS risk_cases (
  id UUID PRIMARY KEY,
  subject_type VARCHAR(32) NOT NULL,
  subject_id UUID NOT NULL,
  severity VARCHAR(16) NOT NULL CHECK (severity IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
  category VARCHAR(64) NOT NULL,
  status VARCHAR(32) NOT NULL CHECK (status IN ('OPEN', 'INVESTIGATING', 'RESOLVED', 'ACCOUNT_FROZEN')),
  summary TEXT NOT NULL,
  assigned_to UUID REFERENCES pay_users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS aml_alerts (
  id UUID PRIMARY KEY,
  transaction_id UUID,
  account_id UUID,
  rule_code VARCHAR(64) NOT NULL,
  severity VARCHAR(16) NOT NULL CHECK (severity IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
  status VARCHAR(32) NOT NULL CHECK (status IN ('TRIGGERED', 'UNDER_REVIEW', 'DISMISSED', 'SAR_FILED')),
  description TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 3. FINANCIAL ACCOUNTS & DOUBLE-ENTRY LEDGER TABLES
-- ============================================================================

CREATE TABLE IF NOT EXISTS financial_accounts (
  id UUID PRIMARY KEY,
  owner_type VARCHAR(32) NOT NULL CHECK (owner_type IN ('USER', 'BUSINESS', 'CREATOR', 'PLATFORM', 'PROVIDER')),
  owner_id UUID NOT NULL,
  account_type VARCHAR(32) NOT NULL CHECK (account_type IN ('PERSONAL', 'BUSINESS', 'CREATOR', 'MERCHANT', 'PLATFORM', 'SETTLEMENT')),
  currency CHAR(3) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('PENDING', 'ACTIVE', 'RESTRICTED', 'SUSPENDED', 'CLOSED')),
  jurisdiction CHAR(2) NOT NULL DEFAULT 'GH',
  compliance_status VARCHAR(32) NOT NULL DEFAULT 'COMPLIANT' CHECK (compliance_status IN ('PENDING_KYC', 'COMPLIANT', 'HOLD_IMPOSED', 'FROZEN')),
  label VARCHAR(128) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_financial_accounts_owner ON financial_accounts(owner_type, owner_id, currency);

CREATE TABLE IF NOT EXISTS ledger_accounts (
  id UUID PRIMARY KEY,
  code VARCHAR(64) NOT NULL UNIQUE,
  name VARCHAR(255) NOT NULL,
  account_class VARCHAR(32) NOT NULL CHECK (account_class IN ('ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE')),
  normal_balance VARCHAR(16) NOT NULL CHECK (normal_balance IN ('DEBIT', 'CREDIT')),
  currency CHAR(3) NOT NULL,
  financial_account_id UUID REFERENCES financial_accounts(id) ON DELETE RESTRICT,
  is_system_account BOOLEAN NOT NULL DEFAULT FALSE,
  status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'FROZEN', 'CLOSED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS account_limits (
  id UUID PRIMARY KEY,
  financial_account_id UUID NOT NULL REFERENCES financial_accounts(id) ON DELETE CASCADE,
  currency CHAR(3) NOT NULL,
  single_tx_limit_minor BIGINT NOT NULL CHECK (single_tx_limit_minor >= 0),
  daily_limit_minor BIGINT NOT NULL CHECK (daily_limit_minor >= 0),
  monthly_limit_minor BIGINT NOT NULL CHECK (monthly_limit_minor >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(financial_account_id)
);

CREATE TABLE IF NOT EXISTS account_holds (
  id UUID PRIMARY KEY,
  financial_account_id UUID NOT NULL REFERENCES financial_accounts(id) ON DELETE RESTRICT,
  currency CHAR(3) NOT NULL,
  amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
  reason VARCHAR(255) NOT NULL,
  reference_type VARCHAR(64) NOT NULL,
  reference_id UUID NOT NULL,
  status VARCHAR(32) NOT NULL CHECK (status IN ('ACTIVE', 'RELEASED', 'CAPTURED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS accounting_periods (
  id UUID PRIMARY KEY,
  period_code CHAR(7) NOT NULL UNIQUE, -- YYYY-MM
  status VARCHAR(16) NOT NULL CHECK (status IN ('OPEN', 'CLOSING', 'CLOSED')),
  opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  closed_at TIMESTAMPTZ
);

-- ============================================================================
-- 4. TRANSACTIONS & DOUBLE-ENTRY JOURNAL TABLES
-- ============================================================================

CREATE TABLE IF NOT EXISTS transactions (
  id UUID PRIMARY KEY,
  reference VARCHAR(64) NOT NULL UNIQUE,
  idempotency_key VARCHAR(128) NOT NULL UNIQUE,
  transaction_type VARCHAR(32) NOT NULL CHECK (transaction_type IN (
    'TRANSFER', 'DEPOSIT', 'WITHDRAWAL', 'PAYMENT', 'REFUND', 'PAYOUT',
    'CREATOR_EARNING', 'SUBSCRIPTION_PAYMENT', 'FEE', 'FX_CONVERSION', 'REVERSAL'
  )),
  status VARCHAR(32) NOT NULL CHECK (status IN (
    'CREATED', 'PENDING', 'REQUIRES_ACTION', 'AUTHORIZED', 'PROCESSING',
    'SUCCEEDED', 'FAILED', 'CANCELLED', 'EXPIRED', 'REVERSED', 'REFUNDED'
  )),
  currency CHAR(3) NOT NULL,
  amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
  fee_minor BIGINT NOT NULL DEFAULT 0 CHECK (fee_minor >= 0),
  net_amount_minor BIGINT NOT NULL CHECK (net_amount_minor >= 0),
  source_account_id UUID REFERENCES financial_accounts(id),
  destination_account_id UUID REFERENCES financial_accounts(id),
  authorization_status VARCHAR(32) NOT NULL DEFAULT 'AUTHORIZED',
  ledger_posting_status VARCHAR(32) NOT NULL DEFAULT 'UNPOSTED' CHECK (ledger_posting_status IN ('UNPOSTED', 'POSTED', 'REVERSED')),
  settlement_status VARCHAR(32) NOT NULL DEFAULT 'UNSETTLED' CHECK (settlement_status IN ('INTERNAL_N_A', 'UNSETTLED', 'SIMULATED_ONLY', 'SETTLED_PARTNER')),
  reconciliation_status VARCHAR(32) NOT NULL DEFAULT 'UNRECONCILED' CHECK (reconciliation_status IN ('UNRECONCILED', 'MATCHED', 'DISCREPANCY')),
  is_simulated BOOLEAN NOT NULL DEFAULT TRUE,
  description TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by UUID REFERENCES pay_users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  posted_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS journal_entries (
  id UUID PRIMARY KEY,
  entry_number VARCHAR(64) NOT NULL UNIQUE,
  transaction_id UUID NOT NULL REFERENCES transactions(id) ON DELETE RESTRICT,
  accounting_period_id UUID NOT NULL REFERENCES accounting_periods(id) ON DELETE RESTRICT,
  currency CHAR(3) NOT NULL,
  total_debit_minor BIGINT NOT NULL CHECK (total_debit_minor > 0),
  total_credit_minor BIGINT NOT NULL CHECK (total_credit_minor > 0),
  description TEXT NOT NULL,
  is_reversal BOOLEAN NOT NULL DEFAULT FALSE,
  reverses_entry_id UUID REFERENCES journal_entries(id),
  immutable_hash CHAR(64) NOT NULL,
  posted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_journal_entry_balanced CHECK (total_debit_minor = total_credit_minor)
);

CREATE TABLE IF NOT EXISTS journal_lines (
  id UUID PRIMARY KEY,
  journal_entry_id UUID NOT NULL REFERENCES journal_entries(id) ON DELETE RESTRICT,
  ledger_account_id UUID NOT NULL REFERENCES ledger_accounts(id) ON DELETE RESTRICT,
  direction VARCHAR(8) NOT NULL CHECK (direction IN ('DEBIT', 'CREDIT')),
  currency CHAR(3) NOT NULL,
  amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
  line_memo VARCHAR(255),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_journal_lines_account ON journal_lines(ledger_account_id);
CREATE INDEX idx_journal_lines_entry ON journal_lines(journal_entry_id);

CREATE TABLE IF NOT EXISTS balance_snapshots (
  id UUID PRIMARY KEY,
  ledger_account_id UUID NOT NULL REFERENCES ledger_accounts(id) ON DELETE RESTRICT,
  currency CHAR(3) NOT NULL,
  posted_balance_minor BIGINT NOT NULL,
  pending_balance_minor BIGINT NOT NULL DEFAULT 0,
  reserved_balance_minor BIGINT NOT NULL DEFAULT 0,
  available_balance_minor BIGINT NOT NULL,
  as_of_journal_entry_id UUID REFERENCES journal_entries(id),
  snapshot_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 5. TRANSFERS, CHECKOUT, REFUNDS, PAYOUTS & FEES
-- ============================================================================

CREATE TABLE IF NOT EXISTS transfers (
  id UUID PRIMARY KEY,
  transaction_id UUID NOT NULL UNIQUE REFERENCES transactions(id) ON DELETE RESTRICT,
  sender_account_id UUID NOT NULL REFERENCES financial_accounts(id),
  recipient_account_id UUID REFERENCES financial_accounts(id),
  transfer_channel VARCHAR(32) NOT NULL CHECK (transfer_channel IN ('INTERNAL_LEDGER', 'MOBILE_MONEY', 'BANK_TRANSFER')),
  recipient_label VARCHAR(255) NOT NULL,
  recipient_identifier VARCHAR(128) NOT NULL,
  currency CHAR(3) NOT NULL,
  amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
  status VARCHAR(32) NOT NULL,
  risk_score INTEGER NOT NULL DEFAULT 5,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS payment_intents (
  id UUID PRIMARY KEY,
  merchant_business_id UUID NOT NULL REFERENCES business_accounts(id) ON DELETE RESTRICT,
  merchant_account_id UUID NOT NULL REFERENCES financial_accounts(id) ON DELETE RESTRICT,
  order_reference VARCHAR(128) NOT NULL,
  currency CHAR(3) NOT NULL,
  amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
  status VARCHAR(32) NOT NULL CHECK (status IN ('CREATED', 'REQUIRES_ACTION', 'PROCESSING', 'SUCCEEDED', 'FAILED', 'CANCELLED', 'EXPIRED')),
  customer_email VARCHAR(255),
  customer_name VARCHAR(255),
  payment_method_allowed JSONB NOT NULL DEFAULT '["MOBILE_MONEY", "CARD", "LOOMA_WALLET"]'::jsonb,
  selected_provider VARCHAR(64),
  transaction_id UUID REFERENCES transactions(id),
  is_simulated BOOLEAN NOT NULL DEFAULT TRUE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS payment_attempts (
  id UUID PRIMARY KEY,
  payment_intent_id UUID NOT NULL REFERENCES payment_intents(id) ON DELETE RESTRICT,
  provider_code VARCHAR(64) NOT NULL,
  payment_method VARCHAR(32) NOT NULL,
  provider_reference VARCHAR(128) NOT NULL,
  status VARCHAR(32) NOT NULL,
  failure_reason TEXT,
  is_simulated BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS refunds (
  id UUID PRIMARY KEY,
  original_transaction_id UUID NOT NULL REFERENCES transactions(id) ON DELETE RESTRICT,
  refund_transaction_id UUID NOT NULL REFERENCES transactions(id) ON DELETE RESTRICT,
  currency CHAR(3) NOT NULL,
  amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
  reason VARCHAR(255) NOT NULL,
  status VARCHAR(32) NOT NULL CHECK (status IN ('PENDING', 'SUCCEEDED', 'FAILED')),
  requested_by UUID NOT NULL REFERENCES pay_users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS payouts (
  id UUID PRIMARY KEY,
  source_account_id UUID NOT NULL REFERENCES financial_accounts(id) ON DELETE RESTRICT,
  transaction_id UUID REFERENCES transactions(id),
  destination_type VARCHAR(32) NOT NULL CHECK (destination_type IN ('BANK_ACCOUNT', 'MOBILE_MONEY')),
  destination_provider VARCHAR(64) NOT NULL,
  destination_account_masked VARCHAR(64) NOT NULL,
  destination_name VARCHAR(255) NOT NULL,
  currency CHAR(3) NOT NULL,
  amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
  fee_minor BIGINT NOT NULL DEFAULT 0,
  requires_dual_approval BOOLEAN NOT NULL DEFAULT FALSE,
  approval_status VARCHAR(32) NOT NULL CHECK (approval_status IN ('AUTO_APPROVED', 'AWAITING_SECOND_APPROVER', 'APPROVED', 'REJECTED')),
  initiated_by UUID NOT NULL REFERENCES pay_users(id),
  approved_by UUID REFERENCES pay_users(id),
  status VARCHAR(32) NOT NULL CHECK (status IN ('PENDING_APPROVAL', 'PROCESSING', 'SUCCEEDED', 'FAILED', 'CANCELLED')),
  is_simulated BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS fees (
  id UUID PRIMARY KEY,
  transaction_id UUID NOT NULL REFERENCES transactions(id) ON DELETE RESTRICT,
  fee_type VARCHAR(64) NOT NULL,
  currency CHAR(3) NOT NULL,
  amount_minor BIGINT NOT NULL CHECK (amount_minor >= 0),
  rate_bps INTEGER NOT NULL,
  fixed_minor BIGINT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 6. PROVIDERS, SETTLEMENTS & FX TABLES
-- ============================================================================

CREATE TABLE IF NOT EXISTS payment_providers (
  id UUID PRIMARY KEY,
  code VARCHAR(64) NOT NULL UNIQUE,
  display_name VARCHAR(255) NOT NULL,
  provider_category VARCHAR(32) NOT NULL CHECK (provider_category IN ('SANDBOX_SIMULATOR', 'MOBILE_MONEY', 'CARD_PROCESSOR', 'BANK_GATEWAY', 'FX_LIQUIDITY')),
  supported_countries JSONB NOT NULL,
  supported_currencies JSONB NOT NULL,
  capabilities JSONB NOT NULL,
  environment_mode VARCHAR(32) NOT NULL CHECK (environment_mode IN ('SIMULATED_SANDBOX', 'PARTNER_SANDBOX_AWAITING_KEYS', 'AWAITING_REGULATORY_APPROVAL')),
  status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS provider_accounts (
  id UUID PRIMARY KEY,
  provider_id UUID NOT NULL REFERENCES payment_providers(id) ON DELETE RESTRICT,
  currency CHAR(3) NOT NULL,
  clearing_ledger_account_id UUID NOT NULL REFERENCES ledger_accounts(id),
  external_account_ref VARCHAR(128) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS provider_events (
  id UUID PRIMARY KEY,
  provider_code VARCHAR(64) NOT NULL,
  external_event_id VARCHAR(128) NOT NULL UNIQUE,
  event_type VARCHAR(64) NOT NULL,
  signature_verified BOOLEAN NOT NULL DEFAULT FALSE,
  payload JSONB NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS settlements (
  id UUID PRIMARY KEY,
  provider_code VARCHAR(64) NOT NULL,
  settlement_reference VARCHAR(128) NOT NULL UNIQUE,
  currency CHAR(3) NOT NULL,
  gross_amount_minor BIGINT NOT NULL,
  provider_fee_minor BIGINT NOT NULL,
  net_settled_minor BIGINT NOT NULL,
  reconciliation_status VARCHAR(32) NOT NULL CHECK (reconciliation_status IN ('PENDING', 'RECONCILED', 'DISCREPANCY_FLAGGED')),
  is_simulated BOOLEAN NOT NULL DEFAULT TRUE,
  period_start TIMESTAMPTZ NOT NULL,
  period_end TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS settlement_items (
  id UUID PRIMARY KEY,
  settlement_id UUID NOT NULL REFERENCES settlements(id) ON DELETE CASCADE,
  transaction_id UUID NOT NULL REFERENCES transactions(id),
  currency CHAR(3) NOT NULL,
  amount_minor BIGINT NOT NULL,
  matched BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS fx_quotes (
  id UUID PRIMARY KEY,
  source_currency CHAR(3) NOT NULL,
  target_currency CHAR(3) NOT NULL,
  rate_scaled BIGINT NOT NULL, -- Scaled by 10^6 integer precision
  source_amount_minor BIGINT NOT NULL,
  target_amount_minor BIGINT NOT NULL,
  permitted_corridor BOOLEAN NOT NULL DEFAULT FALSE,
  regulatory_note TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS fx_trades (
  id UUID PRIMARY KEY,
  quote_id UUID NOT NULL REFERENCES fx_quotes(id),
  transaction_id UUID NOT NULL REFERENCES transactions(id),
  status VARCHAR(32) NOT NULL,
  executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 7. DEVELOPERS, WEBHOOKS & IDEMPOTENCY TABLES
-- ============================================================================

CREATE TABLE IF NOT EXISTS developer_apps (
  id UUID PRIMARY KEY,
  owner_user_id UUID NOT NULL REFERENCES pay_users(id),
  business_id UUID REFERENCES business_accounts(id),
  name VARCHAR(255) NOT NULL,
  environment VARCHAR(16) NOT NULL CHECK (environment IN ('SANDBOX', 'LIVE_RESTRICTED')),
  description TEXT,
  status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS api_keys (
  id UUID PRIMARY KEY,
  app_id UUID NOT NULL REFERENCES developer_apps(id) ON DELETE CASCADE,
  key_prefix VARCHAR(24) NOT NULL,
  key_hash CHAR(64) NOT NULL UNIQUE,
  masked_key VARCHAR(64) NOT NULL,
  scopes JSONB NOT NULL,
  environment VARCHAR(16) NOT NULL DEFAULT 'SANDBOX',
  status VARCHAR(16) NOT NULL CHECK (status IN ('ACTIVE', 'REVOKED')),
  last_used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS webhook_endpoints (
  id UUID PRIMARY KEY,
  app_id UUID NOT NULL REFERENCES developer_apps(id) ON DELETE CASCADE,
  url VARCHAR(512) NOT NULL,
  signing_secret_masked VARCHAR(64) NOT NULL,
  subscribed_events JSONB NOT NULL,
  status VARCHAR(16) NOT NULL CHECK (status IN ('ACTIVE', 'DISABLED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id UUID PRIMARY KEY,
  endpoint_id UUID NOT NULL REFERENCES webhook_endpoints(id) ON DELETE CASCADE,
  event_id VARCHAR(128) NOT NULL,
  event_type VARCHAR(64) NOT NULL,
  payload JSONB NOT NULL,
  hmac_signature VARCHAR(128) NOT NULL,
  timestamp_header BIGINT NOT NULL,
  attempt_count INTEGER NOT NULL DEFAULT 1,
  http_status INTEGER,
  delivery_status VARCHAR(32) NOT NULL CHECK (delivery_status IN ('DELIVERED', 'RETRY_SCHEDULED', 'DEAD_LETTER')),
  delivered_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  key VARCHAR(128) PRIMARY KEY,
  actor_id UUID NOT NULL,
  endpoint VARCHAR(128) NOT NULL,
  request_hash CHAR(64) NOT NULL,
  response_status INTEGER NOT NULL,
  response_body JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL
);

-- ============================================================================
-- 8. SECURITY & AUDIT TABLES
-- ============================================================================

CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY,
  actor_id UUID NOT NULL,
  actor_role VARCHAR(64) NOT NULL,
  action VARCHAR(128) NOT NULL,
  resource_type VARCHAR(64) NOT NULL,
  resource_id VARCHAR(128) NOT NULL,
  ip_address VARCHAR(64) NOT NULL,
  mfa_verified BOOLEAN NOT NULL DEFAULT FALSE,
  details JSONB NOT NULL,
  immutable_hash CHAR(64) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS device_sessions (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES pay_users(id) ON DELETE CASCADE,
  device_fingerprint VARCHAR(128) NOT NULL,
  user_agent VARCHAR(255) NOT NULL,
  ip_address VARCHAR(64) NOT NULL,
  mfa_elevated BOOLEAN NOT NULL DEFAULT FALSE,
  risk_level VARCHAR(16) NOT NULL DEFAULT 'LOW',
  revoked BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS security_events (
  id UUID PRIMARY KEY,
  user_id UUID REFERENCES pay_users(id),
  event_category VARCHAR(64) NOT NULL,
  severity VARCHAR(16) NOT NULL CHECK (severity IN ('INFO', 'WARNING', 'CRITICAL')),
  description TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS access_policies (
  id UUID PRIMARY KEY,
  role_code VARCHAR(64) NOT NULL UNIQUE,
  domain VARCHAR(32) NOT NULL CHECK (domain IN ('PERSONAL', 'BUSINESS', 'CREATOR', 'DEVELOPER', 'ADMIN_OPS', 'ADMIN_FINANCE', 'ADMIN_COMPLIANCE')),
  permissions JSONB NOT NULL,
  can_modify_posted_balances BOOLEAN NOT NULL DEFAULT FALSE CHECK (can_modify_posted_balances = FALSE),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMIT;
