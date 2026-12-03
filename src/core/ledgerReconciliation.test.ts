import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeRelationalTrialBalance,
  reconcileLedgerStates,
  classifyLedgerDbError,
  deterministicPeriodUuid,
} from './ledgerReconciliation';
import { DoubleEntryLedgerEngine } from './ledger';

test('UNIT: deterministicPeriodUuid is stable across calls and unique across periods', () => {
  assert.equal(deterministicPeriodUuid('2026-12'), deterministicPeriodUuid('2026-12'));
  assert.notEqual(deterministicPeriodUuid('2026-11'), deterministicPeriodUuid('2026-12'));
  assert.match(deterministicPeriodUuid('2026-12'), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/);
});

test('UNIT: reconcileLedgerStates reports matched=true when snapshot and relational records match exactly', () => {
  const engine = new DoubleEntryLedgerEngine();
  const clearing = engine.registerLedgerAccount({
    id: '11111111-1111-4111-8111-111111111111',
    code: '1100-PARTNER-CLEARING-USD',
    name: 'Partner Clearing (USD)',
    accountClass: 'ASSET',
    currency: 'USD',
    isSystemAccount: true,
    allowNegativeBalance: true,
  });
  const merchant = engine.registerLedgerAccount({
    id: '22222222-2222-4222-8222-222222222222',
    code: '2200-MERCHANT-USD',
    name: 'Merchant Account (USD)',
    accountClass: 'LIABILITY',
    currency: 'USD',
    financialAccountId: 'acc_merchant_1',
  });
  const feeRev = engine.registerLedgerAccount({
    id: '33333333-3333-4333-8333-333333333333',
    code: '4100-PLATFORM-FEE-REV-USD',
    name: 'Platform Fee Revenue (USD)',
    accountClass: 'REVENUE',
    currency: 'USD',
    isSystemAccount: true,
  });

  engine.postJournalEntry({
    transactionId: 'tx_1001',
    currency: 'USD',
    description: 'Checkout settlement',
    lines: [
      { ledgerAccountId: clearing.id, direction: 'DEBIT', amountMinor: 5000n, currency: 'USD', lineMemo: 'Clearing inflow' },
      { ledgerAccountId: merchant.id, direction: 'CREDIT', amountMinor: 4925n, currency: 'USD', lineMemo: 'Merchant net' },
      { ledgerAccountId: feeRev.id, direction: 'CREDIT', amountMinor: 75n, currency: 'USD', lineMemo: 'Fee revenue' },
    ],
  });

  const exported = engine.exportState();
  const report = reconcileLedgerStates({
    snapshotLedger: exported,
    relationalAccounts: exported.accounts,
    relationalEntries: exported.entries,
  });

  assert.equal(report.matched, true);
  assert.equal(report.allCurrenciesBalanced, true);
  assert.equal(report.discrepancies.length, 0);
  assert.equal(report.relationalAccountCount, 3);
  assert.equal(report.relationalEntryCount, 1);
  assert.equal(report.relationalLineCount, 3);
  assert.equal(report.currencyTotals.USD.totalDebitsMinor, '5000');
  assert.equal(report.currencyTotals.USD.totalCreditsMinor, '5000');
});

test('UNIT: reconcileLedgerStates catches missing entries, balance drift, and line tampering', () => {
  const engine = new DoubleEntryLedgerEngine();
  const clearing = engine.registerLedgerAccount({
    id: '11111111-1111-4111-8111-111111111111',
    code: '1100-CLR-USD',
    name: 'Clearing',
    accountClass: 'ASSET',
    currency: 'USD',
    allowNegativeBalance: true,
  });
  const merchant = engine.registerLedgerAccount({
    id: '22222222-2222-4222-8222-222222222222',
    code: '2200-MRC-USD',
    name: 'Merchant',
    accountClass: 'LIABILITY',
    currency: 'USD',
  });
  engine.postJournalEntry({
    transactionId: 'tx_2001',
    currency: 'USD',
    description: 'Payment',
    lines: [
      { ledgerAccountId: clearing.id, direction: 'DEBIT', amountMinor: 1200n, currency: 'USD', lineMemo: 'Dr' },
      { ledgerAccountId: merchant.id, direction: 'CREDIT', amountMinor: 1200n, currency: 'USD', lineMemo: 'Cr' },
    ],
  });

  const exported = engine.exportState();
  const tamperedEntries = structuredClone(exported.entries);
  tamperedEntries[0].lines[1].amountMinor = '1100';

  const report = reconcileLedgerStates({
    snapshotLedger: exported,
    relationalAccounts: exported.accounts,
    relationalEntries: tamperedEntries,
  });

  assert.equal(report.matched, false);
  assert.equal(report.allCurrenciesBalanced, false);
  assert.ok(report.discrepancies.some((d) => d.scope === 'BALANCE'));
  assert.ok(report.discrepancies.some((d) => d.scope === 'LINE'));

  const trial = computeRelationalTrialBalance(exported.accounts, tamperedEntries);
  assert.equal(trial.valid, false);
});

test('UNIT: classifyLedgerDbError maps PostgreSQL invariants and duplicate constraints safely', () => {
  const dup = classifyLedgerDbError({
    code: '23505',
    constraint: 'uq_journal_entries_tx_non_reversal',
    message: 'duplicate key value violates unique constraint',
  });
  assert.equal(dup.statusCode, 409);
  assert.equal(dup.code, 'DUPLICATE_LEDGER_POSTING');

  const imm = classifyLedgerDbError(new Error('IMMUTABLE_LEDGER_VIOLATION: Posted records cannot be modified'));
  assert.equal(imm.statusCode, 409);
  assert.equal(imm.code, 'LEDGER_INVARIANT_VIOLATION');

  const partial = classifyLedgerDbError(new Error('PARTIAL_JOURNAL_ENTRY: Journal entry must have at least 2 lines'));
  assert.equal(partial.statusCode, 409);
  assert.equal(partial.code, 'LEDGER_INVARIANT_VIOLATION');
});
