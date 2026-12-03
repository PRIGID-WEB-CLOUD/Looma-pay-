-- LOOMA PAY — Rollback Script for Migration 0004
-- Cleanly reverses relational ledger triggers, indexes, and column changes on rollback test or pre-migration state.

BEGIN;

DROP TRIGGER IF EXISTS trg_journal_lines_double_entry ON journal_lines;
DROP TRIGGER IF EXISTS trg_journal_entries_require_lines ON journal_entries;
DROP TRIGGER IF EXISTS trg_journal_lines_consistency ON journal_lines;
DROP TRIGGER IF EXISTS trg_journal_lines_immutable ON journal_lines;
DROP TRIGGER IF EXISTS trg_journal_entries_immutable ON journal_entries;

DROP FUNCTION IF EXISTS looma_trg_check_lines_on_commit();
DROP FUNCTION IF EXISTS looma_trg_check_entry_on_commit();
DROP FUNCTION IF EXISTS looma_verify_journal_entry_balanced(UUID);
DROP FUNCTION IF EXISTS looma_validate_journal_line_consistency();
DROP FUNCTION IF EXISTS looma_prevent_immutable_ledger_mutation();

DROP INDEX IF EXISTS idx_journal_entries_posted_at;
DROP INDEX IF EXISTS uq_journal_entries_reverses_entry_id;
DROP INDEX IF EXISTS uq_journal_entries_idempotency_key;
DROP INDEX IF EXISTS uq_journal_entries_tx_non_reversal;
DROP INDEX IF EXISTS idx_ledger_accounts_financial_account;

ALTER TABLE journal_entries
  DROP COLUMN IF EXISTS idempotency_key,
  DROP COLUMN IF EXISTS transaction_reference,
  DROP COLUMN IF EXISTS accounting_period_code;

ALTER TABLE journal_entries
  ALTER COLUMN transaction_id TYPE UUID USING transaction_id::uuid;

ALTER TABLE journal_entries
  ADD CONSTRAINT journal_entries_transaction_id_fkey
  FOREIGN KEY (transaction_id) REFERENCES transactions(id) ON DELETE RESTRICT;

ALTER TABLE ledger_accounts
  DROP COLUMN IF EXISTS allow_negative_balance;

ALTER TABLE ledger_accounts
  ALTER COLUMN financial_account_id TYPE UUID USING financial_account_id::uuid;

ALTER TABLE ledger_accounts
  ADD CONSTRAINT ledger_accounts_financial_account_id_fkey
  FOREIGN KEY (financial_account_id) REFERENCES financial_accounts(id) ON DELETE RESTRICT;

COMMIT;
