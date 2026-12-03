-- LOOMA PAY — Versioned PostgreSQL Migration 0004
-- Authoritative Relational Double-Entry Ledger Persistence
-- Enforces atomic double-entry accounting, immutability, idempotency, and currency consistency at the database layer.

BEGIN;

-- 1. Evolve ledger_accounts to support exact runtime financial_account_id strings (e.g. acc_...) and negative-balance policy
ALTER TABLE ledger_accounts
  DROP CONSTRAINT IF EXISTS ledger_accounts_financial_account_id_fkey;

ALTER TABLE ledger_accounts
  ALTER COLUMN financial_account_id TYPE VARCHAR(128) USING financial_account_id::text;

ALTER TABLE ledger_accounts
  ADD COLUMN IF NOT EXISTS allow_negative_balance BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_ledger_accounts_financial_account
  ON ledger_accounts(financial_account_id);

-- 2. Evolve journal_entries to preserve exact runtime transaction IDs (tx_...), references, period codes, and idempotency keys
ALTER TABLE journal_entries
  DROP CONSTRAINT IF EXISTS journal_entries_transaction_id_fkey;

ALTER TABLE journal_entries
  ALTER COLUMN transaction_id TYPE VARCHAR(128) USING transaction_id::text;

ALTER TABLE journal_entries
  ADD COLUMN IF NOT EXISTS accounting_period_code CHAR(7);

ALTER TABLE journal_entries
  ADD COLUMN IF NOT EXISTS transaction_reference VARCHAR(128);

ALTER TABLE journal_entries
  ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(160);

-- Prevent duplicate postings per non-reversal transaction, idempotency key, and duplicate reversals
CREATE UNIQUE INDEX IF NOT EXISTS uq_journal_entries_tx_non_reversal
  ON journal_entries(transaction_id)
  WHERE is_reversal = FALSE;

CREATE UNIQUE INDEX IF NOT EXISTS uq_journal_entries_idempotency_key
  ON journal_entries(idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_journal_entries_reverses_entry_id
  ON journal_entries(reverses_entry_id)
  WHERE reverses_entry_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_journal_entries_posted_at
  ON journal_entries(posted_at DESC);

CREATE INDEX IF NOT EXISTS idx_journal_lines_account
  ON journal_lines(ledger_account_id);

CREATE INDEX IF NOT EXISTS idx_journal_lines_entry
  ON journal_lines(journal_entry_id);

-- 3. Immutable ledger enforcement: posted journal entries and lines cannot be modified or deleted
CREATE OR REPLACE FUNCTION looma_prevent_immutable_ledger_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'IMMUTABLE_LEDGER_VIOLATION: Posted % records cannot be modified or deleted. Post a contra-reversal entry instead.', TG_TABLE_NAME
    USING ERRCODE = 'P0001';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_journal_entries_immutable ON journal_entries;
CREATE TRIGGER trg_journal_entries_immutable
  BEFORE UPDATE OR DELETE ON journal_entries
  FOR EACH ROW
  EXECUTE FUNCTION looma_prevent_immutable_ledger_mutation();

DROP TRIGGER IF EXISTS trg_journal_lines_immutable ON journal_lines;
CREATE TRIGGER trg_journal_lines_immutable
  BEFORE UPDATE OR DELETE ON journal_lines
  FOR EACH ROW
  EXECUTE FUNCTION looma_prevent_immutable_ledger_mutation();

-- 4. Currency consistency & active account enforcement before inserting any journal line
CREATE OR REPLACE FUNCTION looma_validate_journal_line_consistency()
RETURNS TRIGGER AS $$
DECLARE
  v_entry_currency CHAR(3);
  v_acc_currency CHAR(3);
  v_acc_status VARCHAR(32);
BEGIN
  IF NEW.amount_minor IS NULL OR NEW.amount_minor <= 0 THEN
    RAISE EXCEPTION 'INVALID_JOURNAL_LINE: amount_minor must be strictly positive.'
      USING ERRCODE = 'P0002';
  END IF;

  SELECT currency INTO v_entry_currency
  FROM journal_entries
  WHERE id = NEW.journal_entry_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORPHAN_JOURNAL_LINE: journal_entry_id % does not exist.', NEW.journal_entry_id
      USING ERRCODE = '23503';
  END IF;

  IF NEW.currency <> v_entry_currency THEN
    RAISE EXCEPTION 'CURRENCY_MISMATCH: Journal line currency (%) does not match journal entry currency (%).', NEW.currency, v_entry_currency
      USING ERRCODE = 'P0003';
  END IF;

  SELECT currency, status INTO v_acc_currency, v_acc_status
  FROM ledger_accounts
  WHERE id = NEW.ledger_account_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'MISSING_LEDGER_ACCOUNT: ledger_account_id % does not exist.', NEW.ledger_account_id
      USING ERRCODE = '23503';
  END IF;

  IF v_acc_currency <> NEW.currency THEN
    RAISE EXCEPTION 'ACCOUNT_CURRENCY_MISMATCH: Ledger account currency (%) does not match journal line currency (%).', v_acc_currency, NEW.currency
      USING ERRCODE = 'P0003';
  END IF;

  IF v_acc_status <> 'ACTIVE' THEN
    RAISE EXCEPTION 'INACTIVE_LEDGER_ACCOUNT: Ledger account % has status % and cannot accept postings.', NEW.ledger_account_id, v_acc_status
      USING ERRCODE = 'P0004';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_journal_lines_consistency ON journal_lines;
CREATE TRIGGER trg_journal_lines_consistency
  BEFORE INSERT ON journal_lines
  FOR EACH ROW
  EXECUTE FUNCTION looma_validate_journal_line_consistency();

-- 5. Deferred commit-time double-entry verification (blocks partial or unbalanced entries)
CREATE OR REPLACE FUNCTION looma_verify_journal_entry_balanced(p_entry_id UUID)
RETURNS VOID AS $$
DECLARE
  v_entry RECORD;
  v_line_count INTEGER;
  v_debit_sum BIGINT;
  v_credit_sum BIGINT;
  v_distinct_currencies INTEGER;
BEGIN
  SELECT id, entry_number, currency, total_debit_minor, total_credit_minor
  INTO v_entry
  FROM journal_entries
  WHERE id = p_entry_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'MISSING_JOURNAL_ENTRY: journal_entry % not found at commit check.', p_entry_id
      USING ERRCODE = 'P0005';
  END IF;

  SELECT
    COUNT(*)::INTEGER,
    COALESCE(SUM(CASE WHEN direction = 'DEBIT' THEN amount_minor ELSE 0 END), 0)::BIGINT,
    COALESCE(SUM(CASE WHEN direction = 'CREDIT' THEN amount_minor ELSE 0 END), 0)::BIGINT,
    COUNT(DISTINCT currency)::INTEGER
  INTO v_line_count, v_debit_sum, v_credit_sum, v_distinct_currencies
  FROM journal_lines
  WHERE journal_entry_id = p_entry_id;

  IF v_line_count < 2 THEN
    RAISE EXCEPTION 'PARTIAL_JOURNAL_ENTRY: Journal entry % must have at least 2 lines (found %).', v_entry.entry_number, v_line_count
      USING ERRCODE = 'P0006';
  END IF;

  IF v_distinct_currencies <> 1 THEN
    RAISE EXCEPTION 'CURRENCY_MISMATCH: Journal entry % lines span multiple currencies.', v_entry.entry_number
      USING ERRCODE = 'P0003';
  END IF;

  IF v_debit_sum <= 0 OR v_debit_sum <> v_credit_sum THEN
    RAISE EXCEPTION 'UNBALANCED_JOURNAL_ENTRY: Journal entry % debits (%) !== credits (%).', v_entry.entry_number, v_debit_sum, v_credit_sum
      USING ERRCODE = 'P0007';
  END IF;

  IF v_debit_sum <> v_entry.total_debit_minor OR v_credit_sum <> v_entry.total_credit_minor THEN
    RAISE EXCEPTION 'HEADER_LINE_MISMATCH: Journal entry % header totals (% / %) do not match line totals (% / %).',
      v_entry.entry_number, v_entry.total_debit_minor, v_entry.total_credit_minor, v_debit_sum, v_credit_sum
      USING ERRCODE = 'P0007';
  END IF;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION looma_trg_check_entry_on_commit()
RETURNS TRIGGER AS $$
BEGIN
  PERFORM looma_verify_journal_entry_balanced(NEW.id);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION looma_trg_check_lines_on_commit()
RETURNS TRIGGER AS $$
BEGIN
  PERFORM looma_verify_journal_entry_balanced(NEW.journal_entry_id);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_journal_entries_require_lines ON journal_entries;
CREATE CONSTRAINT TRIGGER trg_journal_entries_require_lines
  AFTER INSERT ON journal_entries
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION looma_trg_check_entry_on_commit();

DROP TRIGGER IF EXISTS trg_journal_lines_double_entry ON journal_lines;
CREATE CONSTRAINT TRIGGER trg_journal_lines_double_entry
  AFTER INSERT ON journal_lines
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION looma_trg_check_lines_on_commit();

COMMIT;
