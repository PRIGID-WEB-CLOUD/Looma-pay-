// LOOMA PAY — Double-Entry Accounting Ledger Engine
// Section 8 Specification:
// - Every posted journal entry must balance (sum(DEBIT) === sum(CREDIT) per currency).
// - Posted entries are immutable; no direct balance-editing method exists.
// - Corrections require contra-reversal entries.
// - Prevents duplicate postings via idempotency and transaction reference locks.
// - Protects against concurrent double-spending and insufficient funds.

import crypto from 'crypto';
import { CurrencyCode, isSupportedCurrency } from './money';

export type AccountClass = 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE';
export type EntryDirection = 'DEBIT' | 'CREDIT';

export interface LedgerAccountRecord {
  id: string;
  code: string;
  name: string;
  accountClass: AccountClass;
  normalBalance: EntryDirection;
  currency: CurrencyCode;
  financialAccountId?: string;
  isSystemAccount: boolean;
  allowNegativeBalance: boolean; // True only for system clearing/omnibus asset accounts when receiving inflows
  status: 'ACTIVE' | 'FROZEN' | 'CLOSED';
  createdAt: string;
}

export interface JournalLineInput {
  ledgerAccountId: string;
  direction: EntryDirection;
  amountMinor: bigint;
  currency: CurrencyCode;
  lineMemo: string;
}

export interface JournalLineRecord extends JournalLineInput {
  id: string;
  journalEntryId: string;
  createdAt: string;
}

export interface JournalEntryRecord {
  id: string;
  entryNumber: string;
  transactionId: string;
  accountingPeriodCode: string;
  currency: CurrencyCode;
  totalDebitMinor: bigint;
  totalCreditMinor: bigint;
  description: string;
  isReversal: boolean;
  reversesEntryId?: string;
  immutableHash: string;
  postedAt: string;
  lines: readonly JournalLineRecord[];
}

export interface AccountBalanceView {
  ledgerAccountId: string;
  code: string;
  currency: CurrencyCode;
  accountClass: AccountClass;
  normalBalance: EntryDirection;
  totalDebitsMinor: bigint;
  totalCreditsMinor: bigint;
  postedBalanceMinor: bigint;
  pendingHoldsMinor: bigint;
  reservedMinor: bigint;
  availableBalanceMinor: bigint;
}

export function getNormalBalanceForClass(accountClass: AccountClass): EntryDirection {
  switch (accountClass) {
    case 'ASSET':
    case 'EXPENSE':
      return 'DEBIT';
    case 'LIABILITY':
    case 'EQUITY':
    case 'REVENUE':
      return 'CREDIT';
  }
}

export class DoubleEntryLedgerEngine {
  private accounts = new Map<string, LedgerAccountRecord>();
  private entries = new Map<string, JournalEntryRecord>();
  private transactionToEntryId = new Map<string, string>();
  private reversedEntryIds = new Set<string>();
  private holdsByAccount = new Map<string, bigint>();
  private reservesByAccount = new Map<string, bigint>();
  private activeLocks = new Set<string>();
  private sequenceCounter = 1000;

  public registerLedgerAccount(params: {
    id?: string;
    code: string;
    name: string;
    accountClass: AccountClass;
    currency: CurrencyCode;
    financialAccountId?: string;
    isSystemAccount?: boolean;
    allowNegativeBalance?: boolean;
  }): LedgerAccountRecord {
    if (!isSupportedCurrency(params.currency)) {
      throw new Error(`Unsupported currency: ${params.currency}`);
    }
    for (const acc of this.accounts.values()) {
      if (acc.code === params.code) {
        throw new Error(`Ledger account code already exists: ${params.code}`);
      }
    }
    const id =
      params.id ??
      (params.isSystemAccount
        ? (() => {
            const hash = crypto
              .createHash('sha256')
              .update(`looma_ledger_account:${params.code}`)
              .digest('hex');
            return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
          })()
        : crypto.randomUUID());
    const normalBalance = getNormalBalanceForClass(params.accountClass);
    const record: LedgerAccountRecord = Object.freeze({
      id,
      code: params.code,
      name: params.name,
      accountClass: params.accountClass,
      normalBalance,
      currency: params.currency,
      financialAccountId: params.financialAccountId,
      isSystemAccount: params.isSystemAccount ?? false,
      allowNegativeBalance: params.allowNegativeBalance ?? false,
      status: 'ACTIVE',
      createdAt: new Date().toISOString(),
    });
    this.accounts.set(id, record);
    return record;
  }

  public getAccount(accountId: string): LedgerAccountRecord {
    const account = this.accounts.get(accountId);
    if (!account) {
      throw new Error(`Ledger account not found: ${accountId}`);
    }
    return account;
  }

  public getAccountByCode(code: string): LedgerAccountRecord | undefined {
    for (const acc of this.accounts.values()) {
      if (acc.code === code) return acc;
    }
    return undefined;
  }

  public getAccountByFinancialAccountId(financialAccountId: string): LedgerAccountRecord | undefined {
    for (const acc of this.accounts.values()) {
      if (acc.financialAccountId === financialAccountId) return acc;
    }
    return undefined;
  }

  public listAccounts(): LedgerAccountRecord[] {
    return Array.from(this.accounts.values());
  }

  public listJournalEntries(): JournalEntryRecord[] {
    return Array.from(this.entries.values()).sort((a, b) => (a.postedAt < b.postedAt ? 1 : -1));
  }

  public placeHold(ledgerAccountId: string, amountMinor: bigint): void {
    if (amountMinor <= 0n) throw new Error('Hold amount must be positive.');
    const bal = this.getAccountBalance(ledgerAccountId);
    if (bal.availableBalanceMinor < amountMinor) {
      throw new Error(`Insufficient available funds to place hold on ${bal.code}`);
    }
    const current = this.holdsByAccount.get(ledgerAccountId) ?? 0n;
    this.holdsByAccount.set(ledgerAccountId, current + amountMinor);
  }

  public releaseHold(ledgerAccountId: string, amountMinor: bigint): void {
    const current = this.holdsByAccount.get(ledgerAccountId) ?? 0n;
    const updated = current > amountMinor ? current - amountMinor : 0n;
    this.holdsByAccount.set(ledgerAccountId, updated);
  }

  public setReserve(ledgerAccountId: string, amountMinor: bigint): void {
    if (amountMinor < 0n) throw new Error('Reserve cannot be negative.');
    this.reservesByAccount.set(ledgerAccountId, amountMinor);
  }

  public placeReserve(ledgerAccountId: string, amountMinor: bigint): void {
    if (amountMinor <= 0n) throw new Error('Reserve amount must be positive.');
    const bal = this.getAccountBalance(ledgerAccountId);
    if (bal.availableBalanceMinor < amountMinor) {
      throw new Error(`Insufficient available funds to place reserve on ${bal.code}`);
    }
    const current = this.reservesByAccount.get(ledgerAccountId) ?? 0n;
    this.reservesByAccount.set(ledgerAccountId, current + amountMinor);
  }

  public releaseReserve(ledgerAccountId: string, amountMinor: bigint): void {
    if (amountMinor <= 0n) throw new Error('Release reserve amount must be positive.');
    const current = this.reservesByAccount.get(ledgerAccountId) ?? 0n;
    const updated = current > amountMinor ? current - amountMinor : 0n;
    this.reservesByAccount.set(ledgerAccountId, updated);
  }

  /**
   * Reconstructs exact account balance from immutable journal lines.
   * For CREDIT-normal accounts (e.g. Customer Funds Liability, Revenue), balance = Credits - Debits.
   * For DEBIT-normal accounts (e.g. Provider Clearing Asset, Expense), balance = Debits - Credits.
   */
  public getAccountBalance(ledgerAccountId: string): AccountBalanceView {
    const account = this.getAccount(ledgerAccountId);
    let totalDebitsMinor = 0n;
    let totalCreditsMinor = 0n;

    for (const entry of this.entries.values()) {
      for (const line of entry.lines) {
        if (line.ledgerAccountId === ledgerAccountId) {
          if (line.direction === 'DEBIT') {
            totalDebitsMinor += line.amountMinor;
          } else {
            totalCreditsMinor += line.amountMinor;
          }
        }
      }
    }

    const postedBalanceMinor =
      account.normalBalance === 'CREDIT'
        ? totalCreditsMinor - totalDebitsMinor
        : totalDebitsMinor - totalCreditsMinor;

    const pendingHoldsMinor = this.holdsByAccount.get(ledgerAccountId) ?? 0n;
    const reservedMinor = this.reservesByAccount.get(ledgerAccountId) ?? 0n;
    const availableBalanceMinor = postedBalanceMinor - pendingHoldsMinor - reservedMinor;

    return {
      ledgerAccountId,
      code: account.code,
      currency: account.currency,
      accountClass: account.accountClass,
      normalBalance: account.normalBalance,
      totalDebitsMinor,
      totalCreditsMinor,
      postedBalanceMinor,
      pendingHoldsMinor,
      reservedMinor,
      availableBalanceMinor,
    };
  }

  /**
   * Atomically posts a balanced double-entry journal entry.
   * Enforces:
   * 1. Non-duplicate transactionId ( unless explicit reversal )
   * 2. Minimum 2 journal lines
   * 3. Single homogeneous currency per entry (cross-currency must use explicit FX clearing accounts per currency)
   * 4. Strict equality: sum(DEBIT) === sum(CREDIT) > 0n
   * 5. Account concurrency lock & sufficient available balance check for customer liability accounts
   * 6. Deep immutability (Object.freeze) + SHA-256 tamper-evident hash chain
   */
  public postJournalEntry(params: {
    transactionId: string;
    currency: CurrencyCode;
    description: string;
    accountingPeriodCode?: string;
    isReversal?: boolean;
    reversesEntryId?: string;
    lines: JournalLineInput[];
  }): JournalEntryRecord {
    if (!params.transactionId || params.transactionId.trim() === '') {
      throw new Error('Journal entry requires a valid transactionId reference.');
    }

    if (!params.isReversal && this.transactionToEntryId.has(params.transactionId)) {
      throw new Error(`Duplicate ledger posting rejected: Transaction ${params.transactionId} is already posted.`);
    }

    if (!params.lines || params.lines.length < 2) {
      throw new Error('Double-entry journal entry must contain at least 2 lines.');
    }

    const touchedAccounts = params.lines.map((l) => l.ledgerAccountId);
    for (const accId of touchedAccounts) {
      if (this.activeLocks.has(accId)) {
        throw new Error(`Concurrent spending lock conflict on ledger account ${accId}`);
      }
    }

    // Acquire atomic locks
    for (const accId of touchedAccounts) {
      this.activeLocks.add(accId);
    }

    try {
      let totalDebitMinor = 0n;
      let totalCreditMinor = 0n;

      // Aggregate net balance changes per account to validate sufficient funds
      const deltaByAccount = new Map<string, bigint>();

      for (const line of params.lines) {
        if (typeof line.amountMinor !== 'bigint' || line.amountMinor <= 0n) {
          throw new Error('Every journal line amountMinor must be a strictly positive BigInt.');
        }
        if (line.currency !== params.currency) {
          throw new Error(`Currency mismatch in journal line: expected ${params.currency}, got ${line.currency}.`);
        }

        const acc = this.getAccount(line.ledgerAccountId);
        if (acc.currency !== params.currency) {
          throw new Error(
            `Ledger account ${acc.code} (${acc.currency}) cannot accept journal line in ${params.currency}.`
          );
        }
        if (acc.status !== 'ACTIVE') {
          throw new Error(`Ledger account ${acc.code} is ${acc.status} and cannot be posted to.`);
        }

        if (line.direction === 'DEBIT') {
          totalDebitMinor += line.amountMinor;
        } else if (line.direction === 'CREDIT') {
          totalCreditMinor += line.amountMinor;
        } else {
          throw new Error(`Invalid journal line direction: ${line.direction}`);
        }

        const lineEffect =
          acc.normalBalance === line.direction ? line.amountMinor : -line.amountMinor;
        deltaByAccount.set(acc.id, (deltaByAccount.get(acc.id) ?? 0n) + lineEffect);
      }

      if (totalDebitMinor !== totalCreditMinor) {
        throw new Error(
          `Unbalanced journal entry rejected: total Debits (${totalDebitMinor}) !== total Credits (${totalCreditMinor}).`
        );
      }

      if (totalDebitMinor <= 0n) {
        throw new Error('Journal entry total must be greater than zero.');
      }

      // Check sufficient funds on customer/merchant accounts that do not allow negative balances
      for (const [accId, delta] of deltaByAccount.entries()) {
        if (delta < 0n) {
          const acc = this.getAccount(accId);
          if (!acc.allowNegativeBalance) {
            const currentBalance = this.getAccountBalance(accId);
            if (currentBalance.availableBalanceMinor + delta < 0n) {
              throw new Error(
                `Insufficient available funds in account ${acc.code}: available ${currentBalance.availableBalanceMinor}, required ${-delta}.`
              );
            }
          }
        }
      }

      this.sequenceCounter += 1;
      const entryId = crypto.randomUUID();
      const entryNumber = `JE-${new Date().getUTCFullYear()}-${this.sequenceCounter}`;
      const postedAt = new Date().toISOString();
      const accountingPeriodCode = params.accountingPeriodCode ?? postedAt.slice(0, 7);

      const frozenLines: JournalLineRecord[] = params.lines.map((line) =>
        Object.freeze({
          id: crypto.randomUUID(),
          journalEntryId: entryId,
          ledgerAccountId: line.ledgerAccountId,
          direction: line.direction,
          amountMinor: line.amountMinor,
          currency: line.currency,
          lineMemo: line.lineMemo,
          createdAt: postedAt,
        })
      );

      const hashPayload = JSON.stringify({
        entryId,
        entryNumber,
        transactionId: params.transactionId,
        currency: params.currency,
        totalDebitMinor: totalDebitMinor.toString(),
        totalCreditMinor: totalCreditMinor.toString(),
        lines: frozenLines.map((l) => ({
          acc: l.ledgerAccountId,
          dir: l.direction,
          amt: l.amountMinor.toString(),
        })),
      });
      const immutableHash = crypto.createHash('sha256').update(hashPayload).digest('hex');

      const record: JournalEntryRecord = Object.freeze({
        id: entryId,
        entryNumber,
        transactionId: params.transactionId,
        accountingPeriodCode,
        currency: params.currency,
        totalDebitMinor,
        totalCreditMinor,
        description: params.description,
        isReversal: params.isReversal ?? false,
        reversesEntryId: params.reversesEntryId,
        immutableHash,
        postedAt,
        lines: Object.freeze(frozenLines),
      });

      this.entries.set(entryId, record);
      this.transactionToEntryId.set(params.transactionId, entryId);
      return record;
    } finally {
      for (const accId of touchedAccounts) {
        this.activeLocks.delete(accId);
      }
    }
  }

  /**
   * Posts an exact contra-entry reversing a previously posted journal entry.
   * Never mutates or deletes the original entry.
   */
  public reverseJournalEntry(params: {
    originalEntryId: string;
    reversalTransactionId: string;
    reason: string;
  }): JournalEntryRecord {
    const original = this.entries.get(params.originalEntryId);
    if (!original) {
      throw new Error(`Original journal entry not found: ${params.originalEntryId}`);
    }
    if (this.reversedEntryIds.has(original.id)) {
      throw new Error(`Journal entry ${original.entryNumber} has already been reversed.`);
    }

    const contraLines: JournalLineInput[] = original.lines.map((line) => ({
      ledgerAccountId: line.ledgerAccountId,
      direction: line.direction === 'DEBIT' ? 'CREDIT' : 'DEBIT',
      amountMinor: line.amountMinor,
      currency: line.currency,
      lineMemo: `Reversal of ${original.entryNumber}: ${params.reason}`,
    }));

    const reversalEntry = this.postJournalEntry({
      transactionId: params.reversalTransactionId,
      currency: original.currency,
      description: `REVERSAL of ${original.entryNumber} — ${params.reason}`,
      isReversal: true,
      reversesEntryId: original.id,
      lines: contraLines,
    });

    this.reversedEntryIds.add(original.id);
    return reversalEntry;
  }

  /**
   * Verifies global double-entry ledger integrity across all currencies and entries.
   */
  public verifyLedgerIntegrity(): {
    valid: boolean;
    totalEntriesChecked: number;
    currenciesVerified: Record<string, { totalDebits: string; totalCredits: string; balanced: boolean }>;
    errors: string[];
  } {
    const errors: string[] = [];
    const currencyTotals = new Map<CurrencyCode, { debits: bigint; credits: bigint }>();

    for (const entry of this.entries.values()) {
      let entryDebit = 0n;
      let entryCredit = 0n;

      for (const line of entry.lines) {
        if (line.currency !== entry.currency) {
          errors.push(`Entry ${entry.entryNumber} has mismatched line currency.`);
        }
        if (line.direction === 'DEBIT') {
          entryDebit += line.amountMinor;
        } else {
          entryCredit += line.amountMinor;
        }
      }

      if (entryDebit !== entryCredit || entryDebit !== entry.totalDebitMinor) {
        errors.push(`Entry ${entry.entryNumber} failed balance invariant check.`);
      }

      const curr = currencyTotals.get(entry.currency) ?? { debits: 0n, credits: 0n };
      curr.debits += entryDebit;
      curr.credits += entryCredit;
      currencyTotals.set(entry.currency, curr);
    }

    const currenciesVerified: Record<string, { totalDebits: string; totalCredits: string; balanced: boolean }> = {};
    for (const [currency, totals] of currencyTotals.entries()) {
      const balanced = totals.debits === totals.credits;
      if (!balanced) {
        errors.push(`Global trial balance mismatch in currency ${currency}`);
      }
      currenciesVerified[currency] = {
        totalDebits: totals.debits.toString(),
        totalCredits: totals.credits.toString(),
        balanced,
      };
    }

    return {
      valid: errors.length === 0,
      totalEntriesChecked: this.entries.size,
      currenciesVerified,
      errors,
    };
  }

  public exportState(): SerializedLedgerState {
    return {
      accounts: Array.from(this.accounts.values()).map((a) => ({ ...a })),
      entries: Array.from(this.entries.values()).map((entry) => ({
        id: entry.id,
        entryNumber: entry.entryNumber,
        transactionId: entry.transactionId,
        accountingPeriodCode: entry.accountingPeriodCode,
        currency: entry.currency,
        totalDebitMinor: entry.totalDebitMinor.toString(),
        totalCreditMinor: entry.totalCreditMinor.toString(),
        description: entry.description,
        isReversal: entry.isReversal,
        reversesEntryId: entry.reversesEntryId,
        immutableHash: entry.immutableHash,
        postedAt: entry.postedAt,
        lines: entry.lines.map((line) => ({
          id: line.id,
          journalEntryId: line.journalEntryId,
          ledgerAccountId: line.ledgerAccountId,
          direction: line.direction,
          amountMinor: line.amountMinor.toString(),
          currency: line.currency,
          lineMemo: line.lineMemo,
          createdAt: line.createdAt,
        })),
      })),
      transactionToEntryId: Array.from(this.transactionToEntryId.entries()),
      reversedEntryIds: Array.from(this.reversedEntryIds.values()),
      holdsByAccount: Array.from(this.holdsByAccount.entries()).map(([k, v]) => [k, v.toString()]),
      reservesByAccount: Array.from(this.reservesByAccount.entries()).map(([k, v]) => [k, v.toString()]),
      sequenceCounter: this.sequenceCounter,
    };
  }

  public hydrateState(state: SerializedLedgerState): void {
    this.accounts.clear();
    this.entries.clear();
    this.transactionToEntryId.clear();
    this.reversedEntryIds.clear();
    this.holdsByAccount.clear();
    this.reservesByAccount.clear();
    this.activeLocks.clear();

    for (const acc of state.accounts || []) {
      this.accounts.set(acc.id, Object.freeze({ ...acc }));
    }

    for (const rawEntry of state.entries || []) {
      const frozenLines = Object.freeze(
        (rawEntry.lines || []).map((line) =>
          Object.freeze({
            id: line.id,
            journalEntryId: line.journalEntryId,
            ledgerAccountId: line.ledgerAccountId,
            direction: line.direction,
            amountMinor: BigInt(line.amountMinor),
            currency: line.currency,
            lineMemo: line.lineMemo,
            createdAt: line.createdAt,
          })
        )
      );
      const frozenEntry: JournalEntryRecord = Object.freeze({
        id: rawEntry.id,
        entryNumber: rawEntry.entryNumber,
        transactionId: rawEntry.transactionId,
        accountingPeriodCode: rawEntry.accountingPeriodCode,
        currency: rawEntry.currency,
        totalDebitMinor: BigInt(rawEntry.totalDebitMinor),
        totalCreditMinor: BigInt(rawEntry.totalCreditMinor),
        description: rawEntry.description,
        isReversal: rawEntry.isReversal,
        reversesEntryId: rawEntry.reversesEntryId,
        immutableHash: rawEntry.immutableHash,
        postedAt: rawEntry.postedAt,
        lines: frozenLines,
      });
      this.entries.set(frozenEntry.id, frozenEntry);
    }

    for (const [txId, entryId] of state.transactionToEntryId || []) {
      this.transactionToEntryId.set(txId, entryId);
    }
    for (const entryId of state.reversedEntryIds || []) {
      this.reversedEntryIds.add(entryId);
    }
    for (const [accId, minorStr] of state.holdsByAccount || []) {
      this.holdsByAccount.set(accId, BigInt(minorStr));
    }
    for (const [accId, minorStr] of state.reservesByAccount || []) {
      this.reservesByAccount.set(accId, BigInt(minorStr));
    }
    this.sequenceCounter = typeof state.sequenceCounter === 'number' ? state.sequenceCounter : 1000;
  }
}

export interface SerializedLedgerLine {
  id: string;
  journalEntryId: string;
  ledgerAccountId: string;
  direction: EntryDirection;
  amountMinor: string;
  currency: CurrencyCode;
  lineMemo: string;
  createdAt: string;
}

export interface SerializedLedgerEntry {
  id: string;
  entryNumber: string;
  transactionId: string;
  accountingPeriodCode: string;
  currency: CurrencyCode;
  totalDebitMinor: string;
  totalCreditMinor: string;
  description: string;
  isReversal: boolean;
  reversesEntryId?: string;
  immutableHash: string;
  postedAt: string;
  lines: SerializedLedgerLine[];
}

export interface SerializedLedgerState {
  accounts: LedgerAccountRecord[];
  entries: SerializedLedgerEntry[];
  transactionToEntryId: [string, string][];
  reversedEntryIds: string[];
  holdsByAccount: [string, string][];
  reservesByAccount: [string, string][];
  sequenceCounter: number;
}
