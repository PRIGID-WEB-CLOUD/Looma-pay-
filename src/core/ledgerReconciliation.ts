// LOOMA PAY — Pure Relational Ledger Trial Balance, Reconciliation & Error Classification
// Decoupled pure BigInt-exact logic verified by node:test unit tests.

import crypto from 'crypto';
import type {
  AccountClass,
  EntryDirection,
  LedgerAccountRecord,
  SerializedLedgerEntry,
  SerializedLedgerLine,
  SerializedLedgerState,
} from './ledger';
import type { CurrencyCode } from './money';

export interface RelationalAccountSummary {
  ledgerAccountId: string;
  code: string;
  name: string;
  accountClass: AccountClass;
  normalBalance: EntryDirection;
  currency: CurrencyCode;
  financialAccountId?: string;
  isSystemAccount: boolean;
  allowNegativeBalance: boolean;
  status: 'ACTIVE' | 'FROZEN' | 'CLOSED';
  totalDebitsMinor: string;
  totalCreditsMinor: string;
  postedBalanceMinor: string;
}

export interface CurrencyTrialBalance {
  currency: string;
  totalDebitsMinor: string;
  totalCreditsMinor: string;
  balanced: boolean;
  entryCount: number;
  lineCount: number;
}

export interface LedgerReconciliationDiscrepancy {
  scope: 'ACCOUNT' | 'ENTRY' | 'LINE' | 'BALANCE' | 'CURRENCY';
  id: string;
  reason: string;
}

export interface LedgerReconciliationReport {
  matched: boolean;
  checkedAt: string;
  source: 'POSTGRES_RELATIONAL_VS_RUNTIME_SNAPSHOT';
  snapshotAccountCount: number;
  relationalAccountCount: number;
  snapshotEntryCount: number;
  relationalEntryCount: number;
  snapshotLineCount: number;
  relationalLineCount: number;
  allCurrenciesBalanced: boolean;
  currencyTotals: Record<string, CurrencyTrialBalance>;
  accountBalances: RelationalAccountSummary[];
  discrepancies: LedgerReconciliationDiscrepancy[];
}

export function deterministicPeriodUuid(periodCode: string): string {
  const hash = crypto.createHash('sha256').update(`looma_accounting_period:${periodCode}`).digest('hex');
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

export function deterministicLedgerAccountUuid(code: string): string {
  const hash = crypto.createHash('sha256').update(`looma_ledger_account:${code}`).digest('hex');
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

export function extractEntrySequenceNumber(entryNumber: string): number {
  const match = entryNumber.match(/(\d+)$/);
  if (!match) return 0;
  const parsed = Number.parseInt(match[1], 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function computeRelationalTrialBalance(
  accounts: readonly LedgerAccountRecord[],
  entries: readonly SerializedLedgerEntry[]
): {
  valid: boolean;
  errors: string[];
  currencyTotals: Record<string, CurrencyTrialBalance>;
  accountBalances: RelationalAccountSummary[];
} {
  const errors: string[] = [];
  const debitsByAcc = new Map<string, bigint>();
  const creditsByAcc = new Map<string, bigint>();
  const currencyMap = new Map<
    string,
    { debits: bigint; credits: bigint; entryCount: number; lineCount: number }
  >();

  for (const entry of entries) {
    let entryDebit = 0n;
    let entryCredit = 0n;
    const lines = entry.lines || [];

    if (lines.length < 2) {
      errors.push(`Entry ${entry.entryNumber} has fewer than 2 lines (${lines.length}).`);
    }

    for (const line of lines) {
      const amt = BigInt(line.amountMinor);
      if (amt <= 0n) {
        errors.push(`Line ${line.id} in ${entry.entryNumber} has non-positive amount ${amt}.`);
      }
      if (line.currency !== entry.currency) {
        errors.push(`Line ${line.id} currency (${line.currency}) mismatches entry currency (${entry.currency}).`);
      }
      if (line.direction === 'DEBIT') {
        entryDebit += amt;
        debitsByAcc.set(line.ledgerAccountId, (debitsByAcc.get(line.ledgerAccountId) ?? 0n) + amt);
      } else {
        entryCredit += amt;
        creditsByAcc.set(line.ledgerAccountId, (creditsByAcc.get(line.ledgerAccountId) ?? 0n) + amt);
      }
    }

    const declaredDebit = BigInt(entry.totalDebitMinor);
    const declaredCredit = BigInt(entry.totalCreditMinor);
    if (entryDebit !== entryCredit || entryDebit !== declaredDebit || entryCredit !== declaredCredit) {
      errors.push(
        `Entry ${entry.entryNumber} unbalanced: lineDr=${entryDebit}, lineCr=${entryCredit}, hdrDr=${declaredDebit}, hdrCr=${declaredCredit}.`
      );
    }

    const curr = currencyMap.get(entry.currency) ?? {
      debits: 0n,
      credits: 0n,
      entryCount: 0,
      lineCount: 0,
    };
    curr.debits += entryDebit;
    curr.credits += entryCredit;
    curr.entryCount += 1;
    curr.lineCount += lines.length;
    currencyMap.set(entry.currency, curr);
  }

  const currencyTotals: Record<string, CurrencyTrialBalance> = {};
  for (const [currency, totals] of currencyMap.entries()) {
    const balanced = totals.debits === totals.credits;
    if (!balanced) {
      errors.push(`Currency ${currency} debits (${totals.debits}) !== credits (${totals.credits}).`);
    }
    currencyTotals[currency] = {
      currency,
      totalDebitsMinor: totals.debits.toString(),
      totalCreditsMinor: totals.credits.toString(),
      balanced,
      entryCount: totals.entryCount,
      lineCount: totals.lineCount,
    };
  }

  const accountBalances: RelationalAccountSummary[] = accounts.map((acc) => {
    const debits = debitsByAcc.get(acc.id) ?? 0n;
    const credits = creditsByAcc.get(acc.id) ?? 0n;
    const posted = acc.normalBalance === 'CREDIT' ? credits - debits : debits - credits;
    return {
      ledgerAccountId: acc.id,
      code: acc.code,
      name: acc.name,
      accountClass: acc.accountClass,
      normalBalance: acc.normalBalance,
      currency: acc.currency,
      financialAccountId: acc.financialAccountId,
      isSystemAccount: acc.isSystemAccount,
      allowNegativeBalance: acc.allowNegativeBalance,
      status: acc.status,
      totalDebitsMinor: debits.toString(),
      totalCreditsMinor: credits.toString(),
      postedBalanceMinor: posted.toString(),
    };
  });

  return {
    valid: errors.length === 0,
    errors,
    currencyTotals,
    accountBalances,
  };
}

export function reconcileLedgerStates(params: {
  snapshotLedger: SerializedLedgerState | null | undefined;
  relationalAccounts: readonly LedgerAccountRecord[];
  relationalEntries: readonly SerializedLedgerEntry[];
}): LedgerReconciliationReport {
  const discrepancies: LedgerReconciliationDiscrepancy[] = [];
  const snapAccounts = params.snapshotLedger?.accounts ?? [];
  const snapEntries = params.snapshotLedger?.entries ?? [];

  const snapLineCount = snapEntries.reduce((sum, e) => sum + (e.lines?.length ?? 0), 0);
  const relLineCount = params.relationalEntries.reduce((sum, e) => sum + (e.lines?.length ?? 0), 0);

  const relTrial = computeRelationalTrialBalance(params.relationalAccounts, params.relationalEntries);
  const snapTrial = computeRelationalTrialBalance(snapAccounts, snapEntries);

  for (const err of relTrial.errors) {
    discrepancies.push({ scope: 'BALANCE', id: 'relational', reason: err });
  }

  const relAccById = new Map(params.relationalAccounts.map((a) => [a.id, a]));
  const snapAccById = new Map(snapAccounts.map((a) => [a.id, a]));

  for (const sa of snapAccounts) {
    const ra = relAccById.get(sa.id);
    if (!ra) {
      discrepancies.push({
        scope: 'ACCOUNT',
        id: sa.id,
        reason: `Snapshot account ${sa.code} (${sa.id}) is missing in relational ledger_accounts.`,
      });
      continue;
    }
    if (
      ra.code !== sa.code ||
      ra.currency !== sa.currency ||
      ra.accountClass !== sa.accountClass ||
      ra.normalBalance !== sa.normalBalance ||
      (ra.financialAccountId ?? undefined) !== (sa.financialAccountId ?? undefined)
    ) {
      discrepancies.push({
        scope: 'ACCOUNT',
        id: sa.id,
        reason: `Account metadata mismatch for ${sa.code} (${sa.id}).`,
      });
    }
  }

  for (const ra of params.relationalAccounts) {
    if (!snapAccById.has(ra.id)) {
      discrepancies.push({
        scope: 'ACCOUNT',
        id: ra.id,
        reason: `Relational account ${ra.code} (${ra.id}) is missing in runtime snapshot.`,
      });
    }
  }

  const snapBalById = new Map(snapTrial.accountBalances.map((b) => [b.ledgerAccountId, b]));
  for (const rb of relTrial.accountBalances) {
    const sb = snapBalById.get(rb.ledgerAccountId);
    if (!sb) continue;
    if (
      sb.totalDebitsMinor !== rb.totalDebitsMinor ||
      sb.totalCreditsMinor !== rb.totalCreditsMinor ||
      sb.postedBalanceMinor !== rb.postedBalanceMinor
    ) {
      discrepancies.push({
        scope: 'BALANCE',
        id: rb.ledgerAccountId,
        reason: `Balance mismatch on ${rb.code}: snapshot=${sb.postedBalanceMinor} (Dr ${sb.totalDebitsMinor}/Cr ${sb.totalCreditsMinor}) vs relational=${rb.postedBalanceMinor} (Dr ${rb.totalDebitsMinor}/Cr ${rb.totalCreditsMinor}).`,
      });
    }
  }

  const relEntryById = new Map(params.relationalEntries.map((e) => [e.id, e]));
  const snapEntryById = new Map(snapEntries.map((e) => [e.id, e]));

  for (const se of snapEntries) {
    const re = relEntryById.get(se.id);
    if (!re) {
      discrepancies.push({
        scope: 'ENTRY',
        id: se.id,
        reason: `Snapshot entry ${se.entryNumber} (${se.id}) is missing in relational journal_entries.`,
      });
      continue;
    }
    if (
      re.entryNumber !== se.entryNumber ||
      re.transactionId !== se.transactionId ||
      re.currency !== se.currency ||
      BigInt(re.totalDebitMinor) !== BigInt(se.totalDebitMinor) ||
      BigInt(re.totalCreditMinor) !== BigInt(se.totalCreditMinor) ||
      re.immutableHash !== se.immutableHash
    ) {
      discrepancies.push({
        scope: 'ENTRY',
        id: se.id,
        reason: `Entry header mismatch for ${se.entryNumber} (${se.id}).`,
      });
    }

    const relLinesById = new Map<string, SerializedLedgerLine>((re.lines || []).map((l) => [l.id, l]));
    const snapLines = se.lines || [];
    if (relLinesById.size !== snapLines.length) {
      discrepancies.push({
        scope: 'LINE',
        id: se.id,
        reason: `Line count mismatch on ${se.entryNumber}: snapshot=${snapLines.length} vs relational=${relLinesById.size}.`,
      });
    }
    for (const sl of snapLines) {
      const rl = relLinesById.get(sl.id);
      if (!rl) {
        discrepancies.push({
          scope: 'LINE',
          id: sl.id,
          reason: `Snapshot line ${sl.id} on ${se.entryNumber} is missing in relational journal_lines.`,
        });
        continue;
      }
      if (
        rl.ledgerAccountId !== sl.ledgerAccountId ||
        rl.direction !== sl.direction ||
        rl.currency !== sl.currency ||
        BigInt(rl.amountMinor) !== BigInt(sl.amountMinor)
      ) {
        discrepancies.push({
          scope: 'LINE',
          id: sl.id,
          reason: `Line value mismatch on ${sl.id} (${se.entryNumber}).`,
        });
      }
    }
  }

  for (const re of params.relationalEntries) {
    if (!snapEntryById.has(re.id)) {
      discrepancies.push({
        scope: 'ENTRY',
        id: re.id,
        reason: `Relational entry ${re.entryNumber} (${re.id}) is missing in runtime snapshot.`,
      });
    }
  }

  const allCurrencies = new Set([
    ...Object.keys(snapTrial.currencyTotals),
    ...Object.keys(relTrial.currencyTotals),
  ]);
  for (const ccy of allCurrencies) {
    const s = snapTrial.currencyTotals[ccy];
    const r = relTrial.currencyTotals[ccy];
    if (!s || !r) {
      discrepancies.push({
        scope: 'CURRENCY',
        id: ccy,
        reason: `Currency ${ccy} present in one ledger store but missing in the other.`,
      });
      continue;
    }
    if (s.totalDebitsMinor !== r.totalDebitsMinor || s.totalCreditsMinor !== r.totalCreditsMinor) {
      discrepancies.push({
        scope: 'CURRENCY',
        id: ccy,
        reason: `Currency ${ccy} totals differ: snapshot (${s.totalDebitsMinor}/${s.totalCreditsMinor}) vs relational (${r.totalDebitsMinor}/${r.totalCreditsMinor}).`,
      });
    }
  }

  const allCurrenciesBalanced =
    relTrial.valid && Object.values(relTrial.currencyTotals).every((ct) => ct.balanced);

  return {
    matched: discrepancies.length === 0 && allCurrenciesBalanced,
    checkedAt: new Date().toISOString(),
    source: 'POSTGRES_RELATIONAL_VS_RUNTIME_SNAPSHOT',
    snapshotAccountCount: snapAccounts.length,
    relationalAccountCount: params.relationalAccounts.length,
    snapshotEntryCount: snapEntries.length,
    relationalEntryCount: params.relationalEntries.length,
    snapshotLineCount: snapLineCount,
    relationalLineCount: relLineCount,
    allCurrenciesBalanced,
    currencyTotals: relTrial.currencyTotals,
    accountBalances: relTrial.accountBalances,
    discrepancies,
  };
}

export function classifyLedgerDbError(err: unknown): {
  statusCode: 400 | 409 | 500;
  code: string;
  message: string;
} {
  const msg = String((err as any)?.message || err || '');
  const constraint = String((err as any)?.constraint || '');
  const dbCode = String((err as any)?.code || '');

  if (
    /uq_journal_entries_tx_non_reversal|uq_journal_entries_idempotency_key|uq_journal_entries_reverses_entry_id|journal_entries_entry_number_key/i.test(
      `${msg} ${constraint}`
    ) ||
    dbCode === '23505'
  ) {
    return {
      statusCode: 409,
      code: 'DUPLICATE_LEDGER_POSTING',
      message: 'Duplicate ledger posting or idempotency key rejected by relational database constraint.',
    };
  }

  if (
    /IMMUTABLE_LEDGER_VIOLATION|UNBALANCED_JOURNAL_ENTRY|PARTIAL_JOURNAL_ENTRY|HEADER_LINE_MISMATCH|CURRENCY_MISMATCH|ACCOUNT_CURRENCY_MISMATCH|INACTIVE_LEDGER_ACCOUNT|INVALID_JOURNAL_LINE/i.test(
      msg
    )
  ) {
    return {
      statusCode: 409,
      code: 'LEDGER_INVARIANT_VIOLATION',
      message: msg,
    };
  }

  if (/40001|40P01/.test(dbCode)) {
    return {
      statusCode: 409,
      code: 'LEDGER_CONCURRENCY_CONFLICT',
      message: 'Concurrent ledger transaction conflict. Please retry safely with your idempotency key.',
    };
  }

  return {
    statusCode: 500,
    code: 'LEDGER_PERSISTENCE_FAILURE',
    message: msg || 'Relational ledger persistence failed; transaction rolled back.',
  };
}
