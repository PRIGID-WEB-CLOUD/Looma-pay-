-- LOOMA PAY — Migration 0002: Flexible Checkout Sessions, Orders & Shopping Carts
-- Relaxes mandatory amount_minor and order_reference constraints on payment_intents,
-- adds merchant_orders and shopping_carts tables, and enforces FIXED_AMOUNT vs
-- CUSTOMER_ENTERS_AMOUNT integrity checks at the database layer.

CREATE TABLE IF NOT EXISTS merchant_orders (
  id UUID PRIMARY KEY,
  merchant_business_id UUID NOT NULL REFERENCES business_accounts(id) ON DELETE RESTRICT,
  order_reference VARCHAR(128) NOT NULL UNIQUE,
  currency CHAR(3) NOT NULL,
  subtotal_minor BIGINT NOT NULL CHECK (subtotal_minor >= 0),
  tax_minor BIGINT NOT NULL DEFAULT 0 CHECK (tax_minor >= 0),
  discount_minor BIGINT NOT NULL DEFAULT 0 CHECK (discount_minor >= 0),
  fee_minor BIGINT NOT NULL DEFAULT 0 CHECK (fee_minor >= 0),
  total_minor BIGINT NOT NULL CHECK (total_minor > 0),
  line_items_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  description VARCHAR(255) NOT NULL,
  customer_name VARCHAR(255),
  customer_email VARCHAR(255),
  status VARCHAR(32) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'PAID', 'CANCELLED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_merchant_orders_biz_status
  ON merchant_orders(merchant_business_id, status);

CREATE TABLE IF NOT EXISTS shopping_carts (
  id UUID PRIMARY KEY,
  merchant_business_id UUID NOT NULL REFERENCES business_accounts(id) ON DELETE RESTRICT,
  label VARCHAR(255) NOT NULL,
  currency CHAR(3) NOT NULL,
  line_items_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  subtotal_minor BIGINT NOT NULL CHECK (subtotal_minor >= 0),
  tax_minor BIGINT NOT NULL DEFAULT 0 CHECK (tax_minor >= 0),
  tax_rate_bps INTEGER NOT NULL DEFAULT 0 CHECK (tax_rate_bps >= 0 AND tax_rate_bps <= 10000),
  discount_minor BIGINT NOT NULL DEFAULT 0 CHECK (discount_minor >= 0),
  fee_minor BIGINT NOT NULL DEFAULT 0 CHECK (fee_minor >= 0),
  total_minor BIGINT NOT NULL CHECK (total_minor > 0),
  customer_name VARCHAR(255),
  customer_email VARCHAR(255),
  status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'CHECKED_OUT', 'EXPIRED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_shopping_carts_biz_status
  ON shopping_carts(merchant_business_id, status);

ALTER TABLE payment_intents
  ADD COLUMN IF NOT EXISTS checkout_mode VARCHAR(32) NOT NULL DEFAULT 'FIXED_AMOUNT',
  ADD COLUMN IF NOT EXISTS pricing_source VARCHAR(32) NOT NULL DEFAULT 'MERCHANT_FIXED',
  ADD COLUMN IF NOT EXISTS order_id UUID REFERENCES merchant_orders(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS cart_id UUID REFERENCES shopping_carts(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS transaction_reference VARCHAR(128),
  ADD COLUMN IF NOT EXISTS linked_invoice_number VARCHAR(128),
  ADD COLUMN IF NOT EXISTS generated_invoice_number VARCHAR(128),
  ADD COLUMN IF NOT EXISTS description VARCHAR(255) NOT NULL DEFAULT 'Looma Checkout',
  ADD COLUMN IF NOT EXISTS min_amount_minor BIGINT,
  ADD COLUMN IF NOT EXISTS max_amount_minor BIGINT,
  ADD COLUMN IF NOT EXISTS subtotal_minor BIGINT,
  ADD COLUMN IF NOT EXISTS tax_minor BIGINT,
  ADD COLUMN IF NOT EXISTS discount_minor BIGINT,
  ADD COLUMN IF NOT EXISTS fee_minor BIGINT,
  ADD COLUMN IF NOT EXISTS line_items_json JSONB,
  ADD COLUMN IF NOT EXISTS is_account_default BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS deletable BOOLEAN NOT NULL DEFAULT TRUE;

-- Backfill unique transaction references on any existing rows before adding NOT NULL + UNIQUE
UPDATE payment_intents
SET transaction_reference = 'TXN-MIG-' || REPLACE(id::text, '-', '')
WHERE transaction_reference IS NULL;

ALTER TABLE payment_intents
  ALTER COLUMN transaction_reference SET NOT NULL,
  ALTER COLUMN order_reference DROP NOT NULL,
  ALTER COLUMN amount_minor DROP NOT NULL;

ALTER TABLE payment_intents
  DROP CONSTRAINT IF EXISTS payment_intents_amount_minor_check;

ALTER TABLE payment_intents
  DROP CONSTRAINT IF EXISTS chk_payment_intents_mode_amount;

ALTER TABLE payment_intents
  ADD CONSTRAINT chk_payment_intents_mode_amount CHECK (
    checkout_mode IN ('FIXED_AMOUNT', 'CUSTOMER_ENTERS_AMOUNT')
    AND pricing_source IN ('MERCHANT_FIXED', 'ORDER', 'CART', 'CUSTOMER_ENTERED')
    AND (
      (checkout_mode = 'FIXED_AMOUNT' AND amount_minor IS NOT NULL AND amount_minor > 0)
      OR (checkout_mode = 'CUSTOMER_ENTERS_AMOUNT' AND (amount_minor IS NULL OR amount_minor > 0))
    )
  );

CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_intents_transaction_ref
  ON payment_intents(transaction_reference);
