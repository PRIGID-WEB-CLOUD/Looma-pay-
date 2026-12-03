// LOOMA PAY — Idempotent Relational Ledger Backfill & Verification Script
// Safely migrates existing ledger_accounts, accounting_periods, journal_entries, and journal_lines
// from looma_runtime_state into authoritative PostgreSQL relational tables within a single atomic transaction,
// preserving every existing ID, reference, currency, amount, debit, credit, immutable hash, and timestamp.

import { Pool } from 'pg';
import { getNormalBalanceForClass, type LedgerAccountRecord, type SerializedLedgerEntry } from '../src/core/ledger';
import {
  computeRelationalTrialBalance,
  deterministicPeriodUuid,
  reconcileLedgerStates,
} from '../src/core/ledgerReconciliation';
import type { SerializedPlatformState } from '../src/core/platform';

async function main() {
  const databaseUrl = (process.env.DATABASE_URL || '').trim();
  if (!databaseUrl) {
    throw new Error('DATABASE_URL environment variable is required to run relational ledger migration.');
  }

  const pool = new Pool({ connectionString: databaseUrl });
  const client = await pool.connect();

  try {
    // 1. Read runtime snapshot safely (read-only)
    const stateRes = await client.query<{
      state_json: SerializedPlatformState;
      updated_at: Date | string;
    }>(`SELECT state_json, updated_at FROM looma_runtime_state WHERE id = 'primary' LIMIT 1`);

    if (stateRes.rows.length === 0 || !stateRes.rows[0]?.state_json?.ledger) {
      throw new Error('No runtime snapshot found in looma_runtime_state (id=primary).');
    }

    const state = stateRes.rows[0].state_json;
    const snapAccounts = (state.ledger.accounts || []) as LedgerAccountRecord[];
    const snapEntries = ([...(state.ledger.entries || [])] as SerializedLedgerEntry[]).sort((a, b) =>
      a.postedAt === b.postedAt ? a.entryNumber.localeCompare(b.entryNumber) : a.postedAt.localeCompare(b.postedAt)
    );
    const txMap = new Map(state.transactions || []);

    console.log(
      `[MIGRATE] Snapshot loaded: ${snapAccounts.length} accounts, ${snapEntries.length} journal entries, ${snapEntries.reduce(
        (n, e) => n + (e.lines?.length || 0),
        0
      )} journal lines.`
    );

    // Collect distinct accounting periods
    const periodCodes = new Set<string>(['2026-12']);
    for (const entry of snapEntries) {
      const code = (entry.accountingPeriodCode || entry.postedAt.slice(0, 7)).slice(0, 7);
      periodCodes.add(code);
    }

    // 2. Execute atomic migration transaction
    await client.query('BEGIN');

    // Check existing relational IDs to keep script idempotent without masking new duplicate bugs
    const existingAccRes = await client.query<{ id: string }>(`SELECT id::text AS id FROM ledger_accounts`);
    const existingAccIds = new Set(existingAccRes.rows.map((r) => r.id));

    const existingEntryRes = await client.query<{ id: string }>(`SELECT id::text AS id FROM journal_entries`);
    const existingEntryIds = new Set(existingEntryRes.rows.map((r) => r.id));

    let insertedPeriods = 0;
    for (const periodCode of periodCodes) {
      const periodId = deterministicPeriodUuid(periodCode);
      const res = await client.query(
        `INSERT INTO accounting_periods (id, period_code, status, opened_at)
         VALUES ($1, $2, 'OPEN', NOW())
         ON CONFLICT (period_code) DO NOTHING`,
        [periodId, periodCode]
      );
      insertedPeriods += res.rowCount ?? 0;
    }

    let insertedAccounts = 0;
    for (const acc of snapAccounts) {
      if (existingAccIds.has(acc.id)) continue;
      const normalBalance = acc.normalBalance || getNormalBalanceForClass(acc.accountClass);
      const res = await client.query(
        `INSERT INTO ledger_accounts (
           id, code, name, account_class, normal_balance, currency,
           financial_account_id, is_system_account, allow_negative_balance, status, created_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [
          acc.id,
          acc.code,
          acc.name,
          acc.accountClass,
          normalBalance,
          acc.currency,
          acc.financialAccountId ?? null,
          Boolean(acc.isSystemAccount),
          Boolean(acc.allowNegativeBalance),
          acc.status || 'ACTIVE',
          acc.createdAt,
        ]
      );
      insertedAccounts += res.rowCount ?? 0;
    }

    let insertedEntries = 0;
    let insertedLines = 0;
    for (const entry of snapEntries) {
      if (existingEntryIds.has(entry.id)) continue;
      const periodCode = (entry.accountingPeriodCode || entry.postedAt.slice(0, 7)).slice(0, 7);
      const periodRow = await client.query<{ id: string }>(
        `SELECT id::text AS id FROM accounting_periods WHERE period_code = $1 LIMIT 1`,
        [periodCode]
      );
      const periodId = periodRow.rows[0]?.id || deterministicPeriodUuid(periodCode);
      const tx = txMap.get(entry.transactionId);

      await client.query(
        `INSERT INTO journal_entries (
           id, entry_number, transaction_id, transaction_reference, idempotency_key,
           accounting_period_id, accounting_period_code, currency,
           total_debit_minor, total_credit_minor, description,
           is_reversal, reverses_entry_id, immutable_hash, posted_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
        [
          entry.id,
          entry.entryNumber,
          entry.transactionId,
          tx?.reference ?? null,
          tx?.idempotencyKey ?? null,
          periodId,
          periodCode,
          entry.currency,
          entry.totalDebitMinor,
          entry.totalCreditMinor,
          entry.description,
          Boolean(entry.isReversal),
          entry.reversesEntryId ?? null,
          entry.immutableHash,
          entry.postedAt,
        ]
      );
      insertedEntries += 1;

      for (const line of entry.lines || []) {
        await client.query(
          `INSERT INTO journal_lines (
             id, journal_entry_id, ledger_account_id, direction, currency,
             amount_minor, line_memo, created_at
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [
            line.id,
            line.journalEntryId || entry.id,
            line.ledgerAccountId,
            line.direction,
            line.currency,
            line.amountMinor,
            line.lineMemo ?? '',
            line.createdAt || entry.postedAt,
          ]
        );
        insertedLines += 1;
      }
    }

    await client.query('COMMIT');
    console.log('[MIGRATE] Transaction committed:', {
      insertedPeriods,
      insertedAccounts,
      insertedEntries,
      insertedLines,
    });

    // 3. Authoritative post-migration read & reconciliation verification
    const relAccRows = await client.query(`
      SELECT
        id::text AS id,
        code,
        name,
        account_class AS "accountClass",
        normal_balance AS "normalBalance",
        currency,
        financial_account_id AS "financialAccountId",
        is_system_account AS "isSystemAccount",
        allow_negative_balance AS "allowNegativeBalance",
        status,
        created_at AS "createdAt"
      FROM ledger_accounts
      ORDER BY code ASC
    `);

    const relEntryRows = await client.query(`
      SELECT
        id::text AS id,
        entry_number AS "entryNumber",
        transaction_id AS "transactionId",
        transaction_reference AS "transactionReference",
        idempotency_key AS "idempotencyKey",
        COALESCE(accounting_period_code, to_char(posted_at AT TIME ZONE 'UTC', 'YYYY-MM')) AS "accountingPeriodCode",
        currency,
        total_debit_minor::text AS "totalDebitMinor",
        total_credit_minor::text AS "totalCreditMinor",
        description,
        is_reversal AS "isReversal",
        reverses_entry_id::text AS "reversesEntryId",
        immutable_hash AS "immutableHash",
        posted_at AS "postedAt"
      FROM journal_entries
      ORDER BY posted_at ASC, entry_number ASC
    `);

    const relLineRows = await client.query(`
      SELECT
        id::text AS id,
        journal_entry_id::text AS "journalEntryId",
        ledger_account_id::text AS "ledgerAccountId",
        direction,
        currency,
        amount_minor::text AS "amountMinor",
        COALESCE(line_memo, '') AS "lineMemo",
        created_at AS "createdAt"
      FROM journal_lines
      ORDER BY created_at ASC, id ASC
    `);

    const linesByEntry = new Map<string, any[]>();
    for (const line of relLineRows.rows) {
      const list = linesByEntry.get(line.journalEntryId) || [];
      list.push({
        ...line,
        createdAt: new Date(line.createdAt).toISOString(),
      });
      linesByEntry.set(line.journalEntryId, list);
    }

    const relAccounts: LedgerAccountRecord[] = relAccRows.rows.map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      accountClass: r.accountClass,
      normalBalance: r.normalBalance,
      currency: r.currency,
      financialAccountId: r.financialAccountId ?? undefined,
      isSystemAccount: Boolean(r.isSystemAccount),
      allowNegativeBalance: Boolean(r.allowNegativeBalance),
      status: r.status,
      createdAt: new Date(r.createdAt).toISOString(),
    }));

    const relEntries: SerializedLedgerEntry[] = relEntryRows.rows.map((e) => ({
      id: e.id,
      entryNumber: e.entryNumber,
      transactionId: e.transactionId,
      accountingPeriodCode: e.accountingPeriodCode,
      currency: e.currency,
      totalDebitMinor: e.totalDebitMinor,
      totalCreditMinor: e.totalCreditMinor,
      description: e.description,
      isReversal: Boolean(e.isReversal),
      reversesEntryId: e.reversesEntryId ?? undefined,
      immutableHash: e.immutableHash,
      postedAt: new Date(e.postedAt).toISOString(),
      lines: linesByEntry.get(e.id) || [],
    }));

    const trial = computeRelationalTrialBalance(relAccounts, relEntries);
    const reconciliation = reconcileLedgerStates({
      snapshotLedger: state.ledger,
      relationalAccounts: relAccounts,
      relationalEntries: relEntries,
    });

    console.log('[VERIFY] Relational row counts:', {
      accounts: relAccounts.length,
      entries: relEntries.length,
      lines: relLineRows.rows.length,
    });
    console.log('[VERIFY] Currency trial balance:', trial.currencyTotals);
    console.log(
      '[VERIFY] Non-zero account balances:',
      trial.accountBalances
        .filter((a) => a.totalDebitsMinor !== '0' || a.totalCreditsMinor !== '0')
        .map((a) => ({
          id: a.ledgerAccountId,
          code: a.code,
          currency: a.currency,
          debitsMinor: a.totalDebitsMinor,
          creditsMinor: a.totalCreditsMinor,
          postedMinor: a.postedBalanceMinor,
        }))
    );
    console.log('[VERIFY] Reconciliation matched:', reconciliation.matched, 'Discrepancies:', reconciliation.discrepancies);

    if (!reconciliation.matched || relAccounts.length !== 17 || relEntries.length !== 4 || relLineRows.rows.length !== 12) {
      throw new Error('Post-migration verification failed!');
    }
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Ignore rollback errors if not in tx
    }
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error('[MIGRATE FAILED]', err);
  process.exit(1);
});
