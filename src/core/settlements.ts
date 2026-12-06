// LOOMA PAY — Settlement Batches, Rolling Reserves, Partner Report Reconciliation & Treasury Liquidity (Programme 11)

import crypto from 'crypto';
import { formatMoney, type CurrencyCode } from './money';
import type { LoomaPayPlatformService } from './platform';

export type SettlementBatchStatus = 'PENDING' | 'PROCESSING' | 'SETTLED' | 'FAILED_REVERSED';

export interface SettlementBatchItem {
  id: string;
  businessId: string;
  merchantAccountId: string;
  merchantLedgerAccountId: string;
  grossMinor: string;
  reserveHeldMinor: string;
  netPayoutMinor: string;
  reference: string;
}

export interface SettlementBatchRecord {
  id: string;
  batchReference: string;
  currency: CurrencyCode;
  reserveRateBps: number;
  totalGrossMinor: string;
  totalReserveMinor: string;
  totalNetPayoutMinor: string;
  formattedTotalNetPayout: string;
  items: SettlementBatchItem[];
  status: SettlementBatchStatus;
  journalEntryId: string;
  reversalJournalEntryId?: string;
  partnerSettlementRef?: string;
  failureReason?: string;
  createdAt: string;
  settledAt?: string;
  reversedAt?: string;
}

export interface PartnerSettlementReportRow {
  reference: string;
  currency: CurrencyCode;
  amountMinor: string;
}

export interface PartnerReconciliationReport {
  reconciledAt: string;
  matchedCount: number;
  discrepancyCount: number;
  matched: Array<{ reference: string; amountMinor: string; currency: CurrencyCode }>;
  missingInPartner: Array<{ reference: string; loomaAmountMinor: string; currency: CurrencyCode }>;
  missingInLooma: Array<{ reference: string; partnerAmountMinor: string; currency: CurrencyCode }>;
  amountMismatches: Array<{
    reference: string;
    currency: CurrencyCode;
    loomaAmountMinor: string;
    partnerAmountMinor: string;
    deltaMinor: string;
  }>;
}

export class SettlementsTreasuryService {
  private batches = new Map<string, SettlementBatchRecord>();

  /**
   * Creates a merchant settlement batch, placing an optional rolling reserve (`reserveRateBps`)
   * and moving net settlement payable funds via a balanced double-entry journal entry.
   */
  public createSettlementBatch(params: {
    platform: LoomaPayPlatformService;
    currency: CurrencyCode;
    reserveRateBps?: number;
    entries: Array<{
      businessId: string;
      merchantAccountId: string;
      grossMinor: bigint;
    }>;
  }): SettlementBatchRecord {
    const reserveRateBps = params.reserveRateBps ?? 500; // 5.00% default rolling reserve
    if (!Number.isInteger(reserveRateBps) || reserveRateBps < 0 || reserveRateBps > 5000) {
      throw new Error('reserveRateBps must be an integer between 0 and 5000.');
    }
    if (!Array.isArray(params.entries) || params.entries.length === 0) {
      throw new Error('Settlement batch requires at least one merchant entry.');
    }

    const snap = params.platform.getFullPlatformSnapshot({ scopeForUser: false });
    const payableLedger = params.platform.ledger
      .listAccounts()
      .find((a) => a.isSystemAccount && a.currency === params.currency && a.code.includes('SETTLEMENT'));
    if (!payableLedger) {
      throw new Error(`System settlement payable ledger missing for ${params.currency}.`);
    }

    let totalGross = 0n;
    let totalReserve = 0n;
    let totalNet = 0n;
    const items: SettlementBatchItem[] = [];
    const debitLines: Array<{
      ledgerAccountId: string;
      direction: 'DEBIT';
      amountMinor: bigint;
      currency: CurrencyCode;
      lineMemo: string;
    }> = [];

    const batchId = `stlb_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
    const batchRef = `STL-${params.currency}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    for (const row of params.entries) {
      if (row.grossMinor <= 0n) throw new Error('Settlement entry grossMinor must be strictly positive.');
      const account = snap.accounts.find((a) => a.id === row.merchantAccountId);
      if (!account) throw new Error(`Merchant account '${row.merchantAccountId}' not found.`);
      if (account.currency !== params.currency) {
        throw new Error(`Merchant account '${account.id}' currency (${account.currency}) != batch currency (${params.currency}).`);
      }

      const bal = params.platform.ledger.getAccountBalance(account.ledgerAccountId);
      if (bal.availableBalanceMinor < row.grossMinor) {
        throw new Error(`Insufficient available balance on merchant account '${account.id}' for settlement.`);
      }

      const reserveMinor = (row.grossMinor * BigInt(reserveRateBps) + 5000n) / 10000n;
      const netMinor = row.grossMinor - reserveMinor;
      if (netMinor <= 0n) throw new Error('Net settlement payout after reserve must be positive.');

      if (reserveMinor > 0n) {
        params.platform.ledger.placeReserve(account.ledgerAccountId, reserveMinor);
      }

      const itemRef = `${batchRef}-${String(items.length + 1).padStart(3, '0')}`;
      items.push({
        id: `stli_${crypto.randomBytes(6).toString('hex')}`,
        businessId: row.businessId,
        merchantAccountId: account.id,
        merchantLedgerAccountId: account.ledgerAccountId,
        grossMinor: row.grossMinor.toString(),
        reserveHeldMinor: reserveMinor.toString(),
        netPayoutMinor: netMinor.toString(),
        reference: itemRef,
      });

      debitLines.push({
        ledgerAccountId: account.ledgerAccountId,
        direction: 'DEBIT',
        amountMinor: netMinor,
        currency: params.currency,
        lineMemo: `Settlement batch sweep (${itemRef})`,
      });

      totalGross += row.grossMinor;
      totalReserve += reserveMinor;
      totalNet += netMinor;
    }

    const entry = params.platform.ledger.postJournalEntry({
      transactionId: batchId,
      currency: params.currency,
      description: `Merchant Settlement Batch ${batchRef} (${items.length} payouts)`,
      lines: [
        ...debitLines,
        {
          ledgerAccountId: payableLedger.id,
          direction: 'CREDIT',
          amountMinor: totalNet,
          currency: params.currency,
          lineMemo: `Settlement payable pool for ${batchRef}`,
        },
      ],
    });

    const record: SettlementBatchRecord = {
      id: batchId,
      batchReference: batchRef,
      currency: params.currency,
      reserveRateBps,
      totalGrossMinor: totalGross.toString(),
      totalReserveMinor: totalReserve.toString(),
      totalNetPayoutMinor: totalNet.toString(),
      formattedTotalNetPayout: formatMoney({ amountMinor: totalNet, currency: params.currency }),
      items,
      status: 'PROCESSING',
      journalEntryId: entry.id,
      createdAt: new Date().toISOString(),
    };
    this.batches.set(record.id, record);
    return record;
  }

  public markBatchSettled(batchId: string, partnerSettlementRef: string): SettlementBatchRecord {
    const batch = this.batches.get(batchId);
    if (!batch) throw new Error(`Settlement batch '${batchId}' not found.`);
    if (batch.status !== 'PROCESSING' && batch.status !== 'PENDING') {
      throw new Error(`Settlement batch '${batch.id}' cannot be settled from status '${batch.status}'.`);
    }
    batch.status = 'SETTLED';
    batch.partnerSettlementRef = partnerSettlementRef.trim();
    batch.settledAt = new Date().toISOString();
    return batch;
  }

  /**
   * Automatically reverses a failed settlement batch in the double-entry ledger and releases
   * any rolling reserves held for the failed batch.
   */
  public failAndReverseBatch(params: {
    platform: LoomaPayPlatformService;
    batchId: string;
    failureReason: string;
  }): SettlementBatchRecord {
    const batch = this.batches.get(params.batchId);
    if (!batch) throw new Error(`Settlement batch '${params.batchId}' not found.`);
    if (batch.status === 'FAILED_REVERSED' || batch.status === 'SETTLED') {
      throw new Error(`Settlement batch '${batch.id}' cannot be reversed from status '${batch.status}'.`);
    }

    const revEntry = params.platform.ledger.reverseJournalEntry({
      originalEntryId: batch.journalEntryId,
      reversalTransactionId: `${batch.id}_rev`,
      reason: `Failed settlement batch reversal: ${params.failureReason}`,
    });

    for (const item of batch.items) {
      const resMinor = BigInt(item.reserveHeldMinor);
      if (resMinor > 0n) {
        params.platform.ledger.releaseReserve(item.merchantLedgerAccountId, resMinor);
      }
    }

    batch.status = 'FAILED_REVERSED';
    batch.reversalJournalEntryId = revEntry.id;
    batch.failureReason = params.failureReason;
    batch.reversedAt = new Date().toISOString();
    return batch;
  }

  /**
   * Reconciles a bank/partner settlement report against Looma Pay's settlement batch items.
   */
  public reconcilePartnerReport(rows: PartnerSettlementReportRow[]): PartnerReconciliationReport {
    const loomaItemsByRef = new Map<string, { amountMinor: bigint; currency: CurrencyCode }>();
    for (const batch of this.batches.values()) {
      if (batch.status === 'FAILED_REVERSED') continue;
      for (const item of batch.items) {
        loomaItemsByRef.set(item.reference, {
          amountMinor: BigInt(item.netPayoutMinor),
          currency: batch.currency,
        });
      }
    }

    const matched: PartnerReconciliationReport['matched'] = [];
    const missingInLooma: PartnerReconciliationReport['missingInLooma'] = [];
    const amountMismatches: PartnerReconciliationReport['amountMismatches'] = [];
    const seenRefs = new Set<string>();

    for (const row of rows) {
      seenRefs.add(row.reference);
      const looma = loomaItemsByRef.get(row.reference);
      const partnerAmt = BigInt(row.amountMinor);
      if (!looma) {
        missingInLooma.push({
          reference: row.reference,
          partnerAmountMinor: partnerAmt.toString(),
          currency: row.currency,
        });
      } else if (looma.amountMinor !== partnerAmt || looma.currency !== row.currency) {
        amountMismatches.push({
          reference: row.reference,
          currency: looma.currency,
          loomaAmountMinor: looma.amountMinor.toString(),
          partnerAmountMinor: partnerAmt.toString(),
          deltaMinor: (partnerAmt - looma.amountMinor).toString(),
        });
      } else {
        matched.push({
          reference: row.reference,
          amountMinor: partnerAmt.toString(),
          currency: row.currency,
        });
      }
    }

    const missingInPartner: PartnerReconciliationReport['missingInPartner'] = [];
    for (const [ref, looma] of loomaItemsByRef.entries()) {
      if (!seenRefs.has(ref)) {
        missingInPartner.push({
          reference: ref,
          loomaAmountMinor: looma.amountMinor.toString(),
          currency: looma.currency,
        });
      }
    }

    return {
      reconciledAt: new Date().toISOString(),
      matchedCount: matched.length,
      discrepancyCount: missingInPartner.length + missingInLooma.length + amountMismatches.length,
      matched,
      missingInPartner,
      missingInLooma,
      amountMismatches,
    };
  }

  public getTreasuryLiquiditySummary(platform: LoomaPayPlatformService) {
    const byCurrency: Record<
      string,
      {
        currency: CurrencyCode;
        customerLiabilityMinor: string;
        availableLiabilityMinor: string;
        heldMinor: string;
        reservedMinor: string;
        settlementPayableMinor: string;
        feeRevenueMinor: string;
      }
    > = {};

    const accs = platform.ledger.listAccounts();
    const agg = new Map<
      CurrencyCode,
      {
        liability: bigint;
        available: bigint;
        held: bigint;
        reserved: bigint;
        settlementPayable: bigint;
        feeRevenue: bigint;
      }
    >();

    for (const acc of accs) {
      const bal = platform.ledger.getAccountBalance(acc.id);
      const cur = agg.get(acc.currency) || {
        liability: 0n,
        available: 0n,
        held: 0n,
        reserved: 0n,
        settlementPayable: 0n,
        feeRevenue: 0n,
      };
      if (!acc.isSystemAccount && acc.accountClass === 'LIABILITY') {
        cur.liability += bal.postedBalanceMinor;
        cur.available += bal.availableBalanceMinor;
        cur.held += bal.pendingHoldsMinor;
        cur.reserved += bal.reservedMinor;
      } else if (acc.isSystemAccount && acc.code.includes('SETTLEMENT')) {
        cur.settlementPayable += bal.postedBalanceMinor;
      } else if (acc.isSystemAccount && acc.accountClass === 'REVENUE') {
        cur.feeRevenue += bal.postedBalanceMinor;
      }
      agg.set(acc.currency, cur);
    }

    for (const [currency, vals] of agg.entries()) {
      byCurrency[currency] = {
        currency,
        customerLiabilityMinor: vals.liability.toString(),
        availableLiabilityMinor: vals.available.toString(),
        heldMinor: vals.held.toString(),
        reservedMinor: vals.reserved.toString(),
        settlementPayableMinor: vals.settlementPayable.toString(),
        feeRevenueMinor: vals.feeRevenue.toString(),
      };
    }

    return {
      generatedAt: new Date().toISOString(),
      totalBatches: this.batches.size,
      currencies: Object.values(byCurrency),
    };
  }

  public listBatches(): SettlementBatchRecord[] {
    return Array.from(this.batches.values());
  }
}

export const settlementsTreasuryService = new SettlementsTreasuryService();
