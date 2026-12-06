// LOOMA PAY — Authoritative PostgreSQL Relational Ledger Store
// Enforces relational PostgreSQL tables (ledger_accounts, accounting_periods, journal_entries, journal_lines)
// as the single authoritative ledger source of truth, with atomic commits alongside looma_runtime_state.

import { getPgPool, isDatabaseConfigured, runAtomicSqlTransaction, type SqlStatement } from './index';
import {
  getNormalBalanceForClass,
  type AccountClass,
  type EntryDirection,
  type LedgerAccountRecord,
  type SerializedLedgerEntry,
  type SerializedLedgerLine,
  type SerializedLedgerState,
} from '../core/ledger';
import {
  computeRelationalTrialBalance,
  deterministicPeriodUuid,
  extractEntrySequenceNumber,
  reconcileLedgerStates,
  type CurrencyTrialBalance,
  type LedgerReconciliationReport,
} from '../core/ledgerReconciliation';
import { formatMoney, isSupportedCurrency, type CurrencyCode } from '../core/money';
import type { LoomaPayPlatformService, SerializedPlatformState } from '../core/platform';
import { cardIssuingService } from '../core/issuing';
import { loomaTaxService } from '../core/loomaTax';
import { settlementAccountsService } from '../core/settlementAccounts';

function assertSupportedLedgerCurrency(rawCurrency: string, context: string): CurrencyCode {
  if (!isSupportedCurrency(rawCurrency)) {
    throw new Error(
      `Unsupported ledger currency '${rawCurrency}' encountered while reading ${context}. Silent fallback to USD is prohibited.`
    );
  }
  return rawCurrency;
}

const STATE_ROW_ID = 'primary';

const knownRelationalAccountIds = new Set<string>();
const knownRelationalEntryIds = new Set<string>();

export function resetRelationalLedgerTracking(): void {
  knownRelationalAccountIds.clear();
  knownRelationalEntryIds.clear();
}

export interface RelationalLedgerData {
  accounts: LedgerAccountRecord[];
  entries: SerializedLedgerEntry[];
  lineCount: number;
}

export async function readRelationalLedgerFromPostgres(): Promise<RelationalLedgerData> {
  const pool = getPgPool();
  if (!pool) {
    throw new Error('PostgreSQL connection pool is unavailable.');
  }

  const accRes = await pool.query<{
    id: string;
    code: string;
    name: string;
    accountClass: AccountClass;
    normalBalance: EntryDirection;
    currency: string;
    financialAccountId: string | null;
    isSystemAccount: boolean;
    allowNegativeBalance: boolean;
    status: 'ACTIVE' | 'FROZEN' | 'CLOSED';
    createdAt: Date | string;
  }>(`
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

  const entryRes = await pool.query<{
    id: string;
    entryNumber: string;
    transactionId: string;
    transactionReference: string | null;
    idempotencyKey: string | null;
    accountingPeriodCode: string;
    currency: string;
    totalDebitMinor: string;
    totalCreditMinor: string;
    description: string;
    isReversal: boolean;
    reversesEntryId: string | null;
    immutableHash: string;
    postedAt: Date | string;
  }>(`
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
    ORDER BY posted_at DESC, entry_number DESC
  `);

  const lineRes = await pool.query<{
    id: string;
    journalEntryId: string;
    ledgerAccountId: string;
    direction: EntryDirection;
    currency: string;
    amountMinor: string;
    lineMemo: string;
    createdAt: Date | string;
  }>(`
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

  const linesByEntry = new Map<string, SerializedLedgerLine[]>();
  for (const row of lineRes.rows) {
    const currency = assertSupportedLedgerCurrency(row.currency, `journal_line ${row.id}`);
    const list = linesByEntry.get(row.journalEntryId) || [];
    list.push({
      id: row.id,
      journalEntryId: row.journalEntryId,
      ledgerAccountId: row.ledgerAccountId,
      direction: row.direction,
      amountMinor: row.amountMinor,
      currency,
      lineMemo: row.lineMemo,
      createdAt: new Date(row.createdAt).toISOString(),
    });
    linesByEntry.set(row.journalEntryId, list);
  }

  const accounts: LedgerAccountRecord[] = accRes.rows.map((row) => ({
    id: row.id,
    code: row.code,
    name: row.name,
    accountClass: row.accountClass,
    normalBalance: row.normalBalance || getNormalBalanceForClass(row.accountClass),
    currency: assertSupportedLedgerCurrency(row.currency, `ledger_account ${row.id}`),
    financialAccountId: row.financialAccountId ?? undefined,
    isSystemAccount: Boolean(row.isSystemAccount),
    allowNegativeBalance: Boolean(row.allowNegativeBalance),
    status: row.status,
    createdAt: new Date(row.createdAt).toISOString(),
  }));

  const entries: SerializedLedgerEntry[] = entryRes.rows.map((row) => ({
    id: row.id,
    entryNumber: row.entryNumber,
    transactionId: row.transactionId,
    accountingPeriodCode: row.accountingPeriodCode,
    currency: assertSupportedLedgerCurrency(row.currency, `journal_entry ${row.id}`),
    totalDebitMinor: row.totalDebitMinor,
    totalCreditMinor: row.totalCreditMinor,
    description: row.description,
    isReversal: Boolean(row.isReversal),
    reversesEntryId: row.reversesEntryId ?? undefined,
    immutableHash: row.immutableHash,
    postedAt: new Date(row.postedAt).toISOString(),
    lines: linesByEntry.get(row.id) || [],
  }));

  return {
    accounts,
    entries,
    lineCount: lineRes.rows.length,
  };
}

export async function hydrateLedgerFromRelational(
  platform: LoomaPayPlatformService
): Promise<{ hydrated: boolean; accountsCount: number; entriesCount: number }> {
  if (!isDatabaseConfigured()) {
    return { hydrated: false, accountsCount: 0, entriesCount: 0 };
  }
  const relational = await readRelationalLedgerFromPostgres();
  if (relational.accounts.length === 0 && relational.entries.length === 0) {
    knownRelationalAccountIds.clear();
    knownRelationalEntryIds.clear();
    return { hydrated: false, accountsCount: 0, entriesCount: 0 };
  }

  knownRelationalAccountIds.clear();
  for (const acc of relational.accounts) {
    knownRelationalAccountIds.add(acc.id);
  }
  knownRelationalEntryIds.clear();
  for (const entry of relational.entries) {
    knownRelationalEntryIds.add(entry.id);
  }

  const existingLedger = platform.ledger.exportState();
  const transactionToEntryId: [string, string][] = [];
  const reversedEntryIds: string[] = [];
  let maxSeq = 1000;

  for (const entry of relational.entries) {
    transactionToEntryId.push([entry.transactionId, entry.id]);
    if (entry.reversesEntryId) {
      reversedEntryIds.push(entry.reversesEntryId);
    }
    const seq = extractEntrySequenceNumber(entry.entryNumber);
    if (seq > maxSeq) maxSeq = seq;
  }

  const authoritativeState: SerializedLedgerState = {
    accounts: relational.accounts,
    entries: relational.entries,
    transactionToEntryId,
    reversedEntryIds,
    holdsByAccount: existingLedger.holdsByAccount || [],
    reservesByAccount: existingLedger.reservesByAccount || [],
    sequenceCounter: maxSeq,
  };

  platform.ledger.hydrateState(authoritativeState);
  return {
    hydrated: true,
    accountsCount: relational.accounts.length,
    entriesCount: relational.entries.length,
  };
}

export async function commitRelationalLedgerAndSnapshot(
  platform: LoomaPayPlatformService
): Promise<{
  updatedAtMs: number;
  committedAccounts: number;
  committedEntries: number;
  committedLines: number;
}> {
  const snapshot = platform.exportState();
  const txMap = new Map(snapshot.transactions || []);
  const statements: SqlStatement[] = [];

  const newAccounts = (snapshot.ledger.accounts || []).filter(
    (acc) => !knownRelationalAccountIds.has(acc.id)
  );
  const newEntries = ([...(snapshot.ledger.entries || [])] as SerializedLedgerEntry[])
    .filter((entry) => !knownRelationalEntryIds.has(entry.id))
    .sort((a, b) =>
      a.postedAt === b.postedAt
        ? a.entryNumber.localeCompare(b.entryNumber)
        : a.postedAt.localeCompare(b.postedAt)
    );

  const periodCodes = new Set<string>();
  for (const entry of newEntries) {
    const code = (entry.accountingPeriodCode || entry.postedAt.slice(0, 7)).slice(0, 7);
    periodCodes.add(code);
  }

  for (const periodCode of periodCodes) {
    statements.push({
      text: `INSERT INTO accounting_periods (id, period_code, status, opened_at)
             VALUES ($1, $2, 'OPEN', NOW())
             ON CONFLICT (period_code) DO NOTHING`,
      values: [deterministicPeriodUuid(periodCode), periodCode],
    });
  }

  for (const acc of newAccounts) {
    statements.push({
      text: `INSERT INTO ledger_accounts (
               id, code, name, account_class, normal_balance, currency,
               financial_account_id, is_system_account, allow_negative_balance, status, created_at
             )
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
             ON CONFLICT (id) DO NOTHING`,
      values: [
        acc.id,
        acc.code,
        acc.name,
        acc.accountClass,
        acc.normalBalance || getNormalBalanceForClass(acc.accountClass),
        acc.currency,
        acc.financialAccountId ?? null,
        Boolean(acc.isSystemAccount),
        Boolean(acc.allowNegativeBalance),
        acc.status || 'ACTIVE',
        acc.createdAt,
      ],
    });
  }

  let committedLines = 0;
  for (const entry of newEntries) {
    const periodCode = (entry.accountingPeriodCode || entry.postedAt.slice(0, 7)).slice(0, 7);
    const tx = txMap.get(entry.transactionId);

    // Intentionally omits ON CONFLICT DO NOTHING so DB unique constraints
    // (transaction_id, idempotency_key, entry_number, reverses_entry_id) strictly reject duplicates.
    statements.push({
      text: `INSERT INTO journal_entries (
               id, entry_number, transaction_id, transaction_reference, idempotency_key,
               accounting_period_id, accounting_period_code, currency,
               total_debit_minor, total_credit_minor, description,
               is_reversal, reverses_entry_id, immutable_hash, posted_at
             )
             VALUES (
               $1, $2, $3, $4, $5,
               (SELECT id FROM accounting_periods WHERE period_code = $6 LIMIT 1),
               $6, $7, $8, $9, $10, $11, $12, $13, $14
             )`,
      values: [
        entry.id,
        entry.entryNumber,
        entry.transactionId,
        tx?.reference ?? null,
        tx?.idempotencyKey ?? null,
        periodCode,
        entry.currency,
        entry.totalDebitMinor,
        entry.totalCreditMinor,
        entry.description,
        Boolean(entry.isReversal),
        entry.reversesEntryId ?? null,
        entry.immutableHash,
        entry.postedAt,
      ],
    });

    for (const line of entry.lines || []) {
      statements.push({
        text: `INSERT INTO journal_lines (
                 id, journal_entry_id, ledger_account_id, direction, currency,
                 amount_minor, line_memo, created_at
               )
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        values: [
          line.id,
          line.journalEntryId || entry.id,
          line.ledgerAccountId,
          line.direction,
          line.currency,
          line.amountMinor,
          line.lineMemo ?? '',
          line.createdAt || entry.postedAt,
        ],
      });
      committedLines += 1;
    }
  }

  const persistedSnapshot = {
    ...snapshot,
    cardIssuing: cardIssuingService.exportState(),
    loomaTax: loomaTaxService.exportState(),
    settlementAccounts: settlementAccountsService.exportState(),
  };

  statements.push({
    text: `INSERT INTO looma_runtime_state (id, schema_version, state_json, updated_at)
           VALUES ($1, $2, $3::jsonb, NOW())
           ON CONFLICT (id) DO UPDATE
             SET schema_version = EXCLUDED.schema_version,
                 state_json = EXCLUDED.state_json,
                 updated_at = NOW()
           RETURNING updated_at`,
    values: [STATE_ROW_ID, snapshot.schemaVersion, JSON.stringify(persistedSnapshot)],
  });

  const results = await runAtomicSqlTransaction(statements);
  const snapshotResult = results[results.length - 1];
  const updatedAtRaw = snapshotResult?.rows?.[0]?.updated_at;
  const updatedAtMs = updatedAtRaw ? new Date(updatedAtRaw).getTime() : Date.now();

  for (const acc of newAccounts) {
    knownRelationalAccountIds.add(acc.id);
  }
  for (const entry of newEntries) {
    knownRelationalEntryIds.add(entry.id);
  }

  return {
    updatedAtMs,
    committedAccounts: newAccounts.length,
    committedEntries: newEntries.length,
    committedLines,
  };
}

export async function verifyRelationalLedgerIntegrity(): Promise<{
  valid: boolean;
  totalEntriesChecked: number;
  totalAccountsChecked: number;
  totalLinesChecked: number;
  currenciesVerified: Record<string, { totalDebits: string; totalCredits: string; balanced: boolean }>;
  errors: string[];
  source: 'postgres_relational';
}> {
  const pool = getPgPool();
  if (!pool) {
    throw new Error('PostgreSQL connection pool is unavailable.');
  }

  const countsRes = await pool.query<{
    accountCount: number;
    entryCount: number;
    lineCount: number;
  }>(`
    SELECT
      (SELECT COUNT(*)::int FROM ledger_accounts) AS "accountCount",
      (SELECT COUNT(*)::int FROM journal_entries) AS "entryCount",
      (SELECT COUNT(*)::int FROM journal_lines) AS "lineCount"
  `);

  const invalidEntriesRes = await pool.query<{
    entryNumber: string;
    lineCount: number;
    debitSum: string;
    creditSum: string;
    headerDebit: string;
    headerCredit: string;
  }>(`
    SELECT
      je.entry_number AS "entryNumber",
      COUNT(jl.id)::int AS "lineCount",
      COALESCE(SUM(CASE WHEN jl.direction = 'DEBIT' THEN jl.amount_minor ELSE 0 END), 0)::text AS "debitSum",
      COALESCE(SUM(CASE WHEN jl.direction = 'CREDIT' THEN jl.amount_minor ELSE 0 END), 0)::text AS "creditSum",
      je.total_debit_minor::text AS "headerDebit",
      je.total_credit_minor::text AS "headerCredit"
    FROM journal_entries je
    LEFT JOIN journal_lines jl ON jl.journal_entry_id = je.id
    GROUP BY je.id, je.entry_number, je.total_debit_minor, je.total_credit_minor, je.currency
    HAVING
      COUNT(jl.id) < 2
      OR COALESCE(SUM(CASE WHEN jl.direction = 'DEBIT' THEN jl.amount_minor ELSE 0 END), 0)
         <> COALESCE(SUM(CASE WHEN jl.direction = 'CREDIT' THEN jl.amount_minor ELSE 0 END), 0)
      OR COALESCE(SUM(CASE WHEN jl.direction = 'DEBIT' THEN jl.amount_minor ELSE 0 END), 0)
         <> je.total_debit_minor
      OR je.total_debit_minor <> je.total_credit_minor
      OR COUNT(DISTINCT jl.currency) <> 1
      OR MIN(jl.currency) <> je.currency
  `);

  const currencyRows = await pool.query<{
    currency: string;
    totalDebits: string;
    totalCredits: string;
  }>(`
    SELECT
      jl.currency,
      COALESCE(SUM(CASE WHEN jl.direction = 'DEBIT' THEN jl.amount_minor ELSE 0 END), 0)::text AS "totalDebits",
      COALESCE(SUM(CASE WHEN jl.direction = 'CREDIT' THEN jl.amount_minor ELSE 0 END), 0)::text AS "totalCredits"
    FROM journal_lines jl
    GROUP BY jl.currency
    ORDER BY jl.currency ASC
  `);

  const errors: string[] = [];
  for (const bad of invalidEntriesRes.rows) {
    errors.push(
      `Entry ${bad.entryNumber} failed relational balance check (lines=${bad.lineCount}, dr=${bad.debitSum}, cr=${bad.creditSum}, hdr=${bad.headerDebit}/${bad.headerCredit}).`
    );
  }

  const currenciesVerified: Record<string, { totalDebits: string; totalCredits: string; balanced: boolean }> = {};
  for (const row of currencyRows.rows) {
    const dr = BigInt(row.totalDebits);
    const cr = BigInt(row.totalCredits);
    const balanced = dr === cr;
    if (!balanced) {
      errors.push(`Currency ${row.currency} trial balance mismatch in PostgreSQL (${dr} vs ${cr}).`);
    }
    currenciesVerified[row.currency] = {
      totalDebits: row.totalDebits,
      totalCredits: row.totalCredits,
      balanced,
    };
  }

  const counts = countsRes.rows[0] || { accountCount: 0, entryCount: 0, lineCount: 0 };
  return {
    valid: errors.length === 0,
    totalEntriesChecked: counts.entryCount,
    totalAccountsChecked: counts.accountCount,
    totalLinesChecked: counts.lineCount,
    currenciesVerified,
    errors,
    source: 'postgres_relational',
  };
}

export async function runRelationalSnapshotReconciliation(): Promise<LedgerReconciliationReport> {
  const pool = getPgPool();
  if (!pool) {
    throw new Error('PostgreSQL connection pool is unavailable.');
  }

  const relational = await readRelationalLedgerFromPostgres();
  const snapRes = await pool.query<{ state_json: SerializedPlatformState }>(
    `SELECT state_json FROM looma_runtime_state WHERE id = $1 LIMIT 1`,
    [STATE_ROW_ID]
  );
  const snapshotLedger = snapRes.rows[0]?.state_json?.ledger;

  return reconcileLedgerStates({
    snapshotLedger,
    relationalAccounts: relational.accounts,
    relationalEntries: relational.entries,
  });
}

export interface AdminRelationalLedgerResponse {
  source: 'postgres_relational' | 'memory';
  verifiedAt: string;
  ledgerAccounts: {
    id: string;
    code: string;
    name: string;
    accountClass: string;
    normalBalance: string;
    currency: string;
    financialAccountId?: string;
    isSystemAccount: boolean;
    status: string;
    totalDebitsMinor: string;
    totalCreditsMinor: string;
    postedBalanceMinor: string;
    availableBalanceMinor: string;
    formattedPosted: string;
    formattedDebits: string;
    formattedCredits: string;
  }[];
  journalEntries: {
    id: string;
    entryNumber: string;
    transactionId: string;
    accountingPeriodCode: string;
    currency: string;
    totalDebitMinor: string;
    totalCreditMinor: string;
    formattedTotal: string;
    description: string;
    isReversal: boolean;
    reversesEntryId?: string;
    immutableHash: string;
    postedAt: string;
    lines: {
      id: string;
      ledgerAccountId: string;
      accountCode: string;
      accountName: string;
      direction: EntryDirection;
      currency: string;
      amountMinor: string;
      formattedAmount: string;
      lineMemo: string;
    }[];
  }[];
  ledgerIntegrity: {
    valid: boolean;
    totalEntriesChecked: number;
    totalAccountsChecked: number;
    totalLinesChecked: number;
    currenciesVerified: Record<string, { totalDebits: string; totalCredits: string; balanced: boolean }>;
    errors: string[];
  };
  currencyTotals: Record<string, CurrencyTrialBalance>;
  reconciliation: LedgerReconciliationReport;
}

export async function readRelationalAdminLedgerView(
  platform: LoomaPayPlatformService
): Promise<AdminRelationalLedgerResponse> {
  if (!isDatabaseConfigured()) {
    const exported = platform.ledger.exportState();
    const trial = computeRelationalTrialBalance(exported.accounts, exported.entries);
    const accMap = new Map(exported.accounts.map((a) => [a.id, a]));
    const holdsByAcc = new Map((exported.holdsByAccount || []).map(([k, v]) => [k, BigInt(v)]));
    const resByAcc = new Map((exported.reservesByAccount || []).map(([k, v]) => [k, BigInt(v)]));
    const reconciliation = reconcileLedgerStates({
      snapshotLedger: exported,
      relationalAccounts: exported.accounts,
      relationalEntries: exported.entries,
    });
    const integrity = platform.ledger.verifyLedgerIntegrity();
    return {
      source: 'memory',
      verifiedAt: new Date().toISOString(),
      ledgerAccounts: trial.accountBalances.map((b) => {
        const holds = holdsByAcc.get(b.ledgerAccountId) ?? 0n;
        const resv = resByAcc.get(b.ledgerAccountId) ?? 0n;
        const avail = BigInt(b.postedBalanceMinor) - holds - resv;
        return {
          id: b.ledgerAccountId,
          code: b.code,
          name: b.name,
          accountClass: b.accountClass,
          normalBalance: b.normalBalance,
          currency: b.currency,
          financialAccountId: b.financialAccountId,
          isSystemAccount: b.isSystemAccount,
          status: b.status,
          totalDebitsMinor: b.totalDebitsMinor,
          totalCreditsMinor: b.totalCreditsMinor,
          postedBalanceMinor: b.postedBalanceMinor,
          availableBalanceMinor: avail.toString(),
          formattedPosted: formatMoney({ amountMinor: BigInt(b.postedBalanceMinor), currency: b.currency }),
          formattedDebits: formatMoney({ amountMinor: BigInt(b.totalDebitsMinor), currency: b.currency }),
          formattedCredits: formatMoney({ amountMinor: BigInt(b.totalCreditsMinor), currency: b.currency }),
        };
      }),
      journalEntries: exported.entries
        .slice()
        .sort((a, b) => (a.postedAt < b.postedAt ? 1 : -1))
        .map((je) => ({
          id: je.id,
          entryNumber: je.entryNumber,
          transactionId: je.transactionId,
          accountingPeriodCode: je.accountingPeriodCode,
          currency: je.currency,
          totalDebitMinor: je.totalDebitMinor,
          totalCreditMinor: je.totalCreditMinor,
          formattedTotal: formatMoney({ amountMinor: BigInt(je.totalDebitMinor), currency: je.currency }),
          description: je.description,
          isReversal: je.isReversal,
          reversesEntryId: je.reversesEntryId,
          immutableHash: je.immutableHash,
          postedAt: je.postedAt,
          lines: je.lines.map((l) => {
            const acc = accMap.get(l.ledgerAccountId);
            return {
              id: l.id,
              ledgerAccountId: l.ledgerAccountId,
              accountCode: acc?.code || l.ledgerAccountId,
              accountName: acc?.name || 'Ledger Account',
              direction: l.direction,
              currency: l.currency,
              amountMinor: l.amountMinor,
              formattedAmount: formatMoney({ amountMinor: BigInt(l.amountMinor), currency: l.currency }),
              lineMemo: l.lineMemo,
            };
          }),
        })),
      ledgerIntegrity: {
        ...integrity,
        totalAccountsChecked: exported.accounts.length,
        totalLinesChecked: exported.entries.reduce((n, e) => n + e.lines.length, 0),
      },
      currencyTotals: trial.currencyTotals,
      reconciliation,
    };
  }

  const relational = await readRelationalLedgerFromPostgres();
  const trial = computeRelationalTrialBalance(relational.accounts, relational.entries);
  const integrity = await verifyRelationalLedgerIntegrity();
  const reconciliation = await runRelationalSnapshotReconciliation();
  const runtimeLedger = platform.ledger.exportState();
  const holdsByAcc = new Map((runtimeLedger.holdsByAccount || []).map(([k, v]) => [k, BigInt(v)]));
  const resByAcc = new Map((runtimeLedger.reservesByAccount || []).map(([k, v]) => [k, BigInt(v)]));
  const accMap = new Map(relational.accounts.map((a) => [a.id, a]));

  return {
    source: 'postgres_relational',
    verifiedAt: new Date().toISOString(),
    ledgerAccounts: trial.accountBalances.map((b) => {
      const holds = holdsByAcc.get(b.ledgerAccountId) ?? 0n;
      const resv = resByAcc.get(b.ledgerAccountId) ?? 0n;
      const avail = BigInt(b.postedBalanceMinor) - holds - resv;
      const ccy: CurrencyCode = assertSupportedLedgerCurrency(b.currency, `trial balance account ${b.ledgerAccountId}`);
      return {
        id: b.ledgerAccountId,
        code: b.code,
        name: b.name,
        accountClass: b.accountClass,
        normalBalance: b.normalBalance,
        currency: b.currency,
        financialAccountId: b.financialAccountId,
        isSystemAccount: b.isSystemAccount,
        status: b.status,
        totalDebitsMinor: b.totalDebitsMinor,
        totalCreditsMinor: b.totalCreditsMinor,
        postedBalanceMinor: b.postedBalanceMinor,
        availableBalanceMinor: avail.toString(),
        formattedPosted: formatMoney({ amountMinor: BigInt(b.postedBalanceMinor), currency: ccy }),
        formattedDebits: formatMoney({ amountMinor: BigInt(b.totalDebitsMinor), currency: ccy }),
        formattedCredits: formatMoney({ amountMinor: BigInt(b.totalCreditsMinor), currency: ccy }),
      };
    }),
    journalEntries: relational.entries.map((je) => {
      const entryCcy: CurrencyCode = assertSupportedLedgerCurrency(je.currency, `admin journal entry ${je.id}`);
      return {
        id: je.id,
        entryNumber: je.entryNumber,
        transactionId: je.transactionId,
        accountingPeriodCode: je.accountingPeriodCode,
        currency: je.currency,
        totalDebitMinor: je.totalDebitMinor,
        totalCreditMinor: je.totalCreditMinor,
        formattedTotal: formatMoney({ amountMinor: BigInt(je.totalDebitMinor), currency: entryCcy }),
        description: je.description,
        isReversal: je.isReversal,
        reversesEntryId: je.reversesEntryId,
        immutableHash: je.immutableHash,
        postedAt: je.postedAt,
        lines: je.lines.map((l) => {
          const acc = accMap.get(l.ledgerAccountId);
          const lineCcy: CurrencyCode = isSupportedCurrency(l.currency) ? l.currency : entryCcy;
          return {
            id: l.id,
            ledgerAccountId: l.ledgerAccountId,
            accountCode: acc?.code || l.ledgerAccountId,
            accountName: acc?.name || 'Ledger Account',
            direction: l.direction,
            currency: l.currency,
            amountMinor: l.amountMinor,
            formattedAmount: formatMoney({ amountMinor: BigInt(l.amountMinor), currency: lineCcy }),
            lineMemo: l.lineMemo,
          };
        }),
      };
    }),
    ledgerIntegrity: integrity,
    currencyTotals: trial.currencyTotals,
    reconciliation,
  };
}
