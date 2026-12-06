// LOOMA PAY — Looma Connect Marketplace Payments, Multi-Merchant Splits & Transfers (Programme 7)
// All split allocations, platform fees, and proportional split refunds post balanced BigInt double-entry ledger journals.

import crypto from 'crypto';
import { formatMoney, isSupportedCurrency, type CurrencyCode } from './money';
import type { LoomaPayPlatformService } from './platform';

export type ConnectedAccountStatus = 'ONBOARDING' | 'ACTIVE' | 'RESTRICTED' | 'SUSPENDED';
export type PayoutSchedule = 'INSTANT' | 'DAILY' | 'WEEKLY' | 'MONTHLY';

export interface ConnectedAccountRecord {
  id: string;
  platformBusinessId: string;
  displayName: string;
  email: string;
  countryCode: string;
  defaultCurrency: CurrencyCode;
  kycStatus: 'PENDING' | 'VERIFIED' | 'REJECTED';
  status: ConnectedAccountStatus;
  payoutSchedule: PayoutSchedule;
  platformFeeBps: number;
  ledgerAccountId: string;
  createdAt: string;
  updatedAt: string;
}

export interface SplitAllocationInput {
  connectedAccountId: string;
  grossShareMinor: bigint;
  platformFeeBpsOverride?: number;
}

export interface PaymentSplitAllocationRecord {
  id: string;
  connectedAccountId: string;
  connectedAccountName: string;
  grossShareMinor: string;
  platformFeeMinor: string;
  netMerchantMinor: string;
  refundedMinor: string;
}

export interface MarketplaceSplitPaymentRecord {
  id: string;
  platformBusinessId: string;
  reference: string;
  currency: CurrencyCode;
  totalGrossMinor: string;
  totalPlatformFeeMinor: string;
  formattedTotalGross: string;
  formattedTotalPlatformFee: string;
  allocations: PaymentSplitAllocationRecord[];
  journalEntryId: string;
  status: 'SUCCEEDED' | 'PARTIALLY_REFUNDED' | 'REFUNDED';
  refundJournalEntryIds: string[];
  createdAt: string;
}

export interface MarketplaceTransferRecord {
  id: string;
  platformBusinessId: string;
  connectedAccountId: string;
  currency: CurrencyCode;
  amountMinor: string;
  formattedAmount: string;
  description: string;
  journalEntryId: string;
  createdAt: string;
}

export class MarketplaceConnectService {
  private connectedAccounts = new Map<string, ConnectedAccountRecord>();
  private splitPayments = new Map<string, MarketplaceSplitPaymentRecord>();
  private transfers = new Map<string, MarketplaceTransferRecord>();

  public createConnectedAccount(params: {
    platform: LoomaPayPlatformService;
    platformBusinessId: string;
    displayName: string;
    email: string;
    countryCode: string;
    defaultCurrency: CurrencyCode;
    payoutSchedule?: PayoutSchedule;
    platformFeeBps?: number;
  }): ConnectedAccountRecord {
    if (!isSupportedCurrency(params.defaultCurrency)) {
      throw new Error(`Unsupported currency '${params.defaultCurrency}'.`);
    }
    const feeBps = params.platformFeeBps ?? 250; // 2.50% default marketplace commission
    if (!Number.isInteger(feeBps) || feeBps < 0 || feeBps > 5000) {
      throw new Error('platformFeeBps must be an integer between 0 and 5000.');
    }

    const id = `acct_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const ledgerAcc = params.platform.ledger.registerLedgerAccount({
      code: `LIAB_CONNECT_${id.slice(-8).toUpperCase()}_${params.defaultCurrency}`,
      name: `Connected Merchant Liability — ${params.displayName.trim()} (${params.defaultCurrency})`,
      accountClass: 'LIABILITY',
      currency: params.defaultCurrency,
      financialAccountId: id,
    });

    const now = new Date().toISOString();
    const record: ConnectedAccountRecord = {
      id,
      platformBusinessId: params.platformBusinessId,
      displayName: params.displayName.trim(),
      email: params.email.trim().toLowerCase(),
      countryCode: params.countryCode.trim().toUpperCase(),
      defaultCurrency: params.defaultCurrency,
      kycStatus: 'PENDING',
      status: 'ONBOARDING',
      payoutSchedule: params.payoutSchedule ?? 'DAILY',
      platformFeeBps: feeBps,
      ledgerAccountId: ledgerAcc.id,
      createdAt: now,
      updatedAt: now,
    };
    this.connectedAccounts.set(record.id, record);
    return record;
  }

  public setConnectedAccountStatus(params: {
    connectedAccountId: string;
    status: ConnectedAccountStatus;
    kycStatus?: 'PENDING' | 'VERIFIED' | 'REJECTED';
  }): ConnectedAccountRecord {
    const acc = this.connectedAccounts.get(params.connectedAccountId);
    if (!acc) throw new Error(`Connected account '${params.connectedAccountId}' not found.`);
    acc.status = params.status;
    if (params.kycStatus) acc.kycStatus = params.kycStatus;
    acc.updatedAt = new Date().toISOString();
    return acc;
  }

  /**
   * Executes a multi-merchant split payment in ONE atomic balanced double-entry journal:
   *   DEBIT  CLEARING_SIM (totalGrossMinor)
   *   CREDIT ConnectedAccount[i].ledger (netMerchantMinor[i])
   *   CREDIT PlatformBusinessAccount.ledger (totalPlatformFeeMinor)
   */
  public executeSplitPayment(params: {
    platform: LoomaPayPlatformService;
    platformBusinessId: string;
    platformSettlementLedgerId: string;
    currency: CurrencyCode;
    reference: string;
    allocations: SplitAllocationInput[];
  }): MarketplaceSplitPaymentRecord {
    if (!Array.isArray(params.allocations) || params.allocations.length === 0) {
      throw new Error('At least one split allocation is required.');
    }

    const clearingLedger = params.platform.ledger
      .listAccounts()
      .find((a) => a.isSystemAccount && a.currency === params.currency && a.code.includes('CLEARING'));
    if (!clearingLedger) {
      throw new Error(`System clearing account missing for ${params.currency}.`);
    }

    let totalGrossMinor = 0n;
    let totalPlatformFeeMinor = 0n;
    const creditLines: Array<{
      ledgerAccountId: string;
      direction: 'CREDIT';
      amountMinor: bigint;
      currency: CurrencyCode;
      lineMemo: string;
    }> = [];
    const savedAllocations: PaymentSplitAllocationRecord[] = [];

    for (const alloc of params.allocations) {
      if (alloc.grossShareMinor <= 0n) {
        throw new Error('Every split allocation grossShareMinor must be strictly positive.');
      }
      const connected = this.connectedAccounts.get(alloc.connectedAccountId);
      if (!connected) {
        throw new Error(`Connected account '${alloc.connectedAccountId}' not found.`);
      }
      if (connected.status !== 'ACTIVE') {
        throw new Error(
          `Connected account '${connected.id}' is '${connected.status}' and cannot receive split funds.`
        );
      }
      if (connected.defaultCurrency !== params.currency) {
        throw new Error(
          `Connected account '${connected.id}' currency (${connected.defaultCurrency}) does not match split currency (${params.currency}).`
        );
      }

      const feeBps = alloc.platformFeeBpsOverride ?? connected.platformFeeBps;
      const platformFeeMinor = (alloc.grossShareMinor * BigInt(feeBps) + 5000n) / 10000n;
      const netMerchantMinor = alloc.grossShareMinor - platformFeeMinor;

      totalGrossMinor += alloc.grossShareMinor;
      totalPlatformFeeMinor += platformFeeMinor;

      creditLines.push({
        ledgerAccountId: connected.ledgerAccountId,
        direction: 'CREDIT',
        amountMinor: netMerchantMinor,
        currency: params.currency,
        lineMemo: `Marketplace split net payout for ${connected.displayName} (${params.reference})`,
      });

      savedAllocations.push({
        id: `spl_${crypto.randomBytes(6).toString('hex')}`,
        connectedAccountId: connected.id,
        connectedAccountName: connected.displayName,
        grossShareMinor: alloc.grossShareMinor.toString(),
        platformFeeMinor: platformFeeMinor.toString(),
        netMerchantMinor: netMerchantMinor.toString(),
        refundedMinor: '0',
      });
    }

    if (totalPlatformFeeMinor > 0n) {
      creditLines.push({
        ledgerAccountId: params.platformSettlementLedgerId,
        direction: 'CREDIT',
        amountMinor: totalPlatformFeeMinor,
        currency: params.currency,
        lineMemo: `Marketplace platform commission (${params.reference})`,
      });
    }

    const splitId = `mspl_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const entry = params.platform.ledger.postJournalEntry({
      transactionId: splitId,
      currency: params.currency,
      description: `Marketplace Split Payment (${savedAllocations.length} merchants) — ${params.reference}`,
      lines: [
        {
          ledgerAccountId: clearingLedger.id,
          direction: 'DEBIT',
          amountMinor: totalGrossMinor,
          currency: params.currency,
          lineMemo: `Customer gross collection (${params.reference})`,
        },
        ...creditLines,
      ],
    });

    const record: MarketplaceSplitPaymentRecord = {
      id: splitId,
      platformBusinessId: params.platformBusinessId,
      reference: params.reference,
      currency: params.currency,
      totalGrossMinor: totalGrossMinor.toString(),
      totalPlatformFeeMinor: totalPlatformFeeMinor.toString(),
      formattedTotalGross: formatMoney({ amountMinor: totalGrossMinor, currency: params.currency }),
      formattedTotalPlatformFee: formatMoney({
        amountMinor: totalPlatformFeeMinor,
        currency: params.currency,
      }),
      allocations: savedAllocations,
      journalEntryId: entry.id,
      status: 'SUCCEEDED',
      refundJournalEntryIds: [],
      createdAt: new Date().toISOString(),
    };
    this.splitPayments.set(record.id, record);
    return record;
  }

  /**
   * Separate charge -> transfer from platform merchant account to an active connected account.
   */
  public transferToConnectedAccount(params: {
    platform: LoomaPayPlatformService;
    platformBusinessId: string;
    sourcePlatformLedgerId: string;
    connectedAccountId: string;
    currency: CurrencyCode;
    amountMinor: bigint;
    description: string;
  }): MarketplaceTransferRecord {
    const connected = this.connectedAccounts.get(params.connectedAccountId);
    if (!connected) throw new Error(`Connected account '${params.connectedAccountId}' not found.`);
    if (connected.status !== 'ACTIVE') {
      throw new Error(`Connected account '${connected.id}' is not ACTIVE.`);
    }
    if (connected.defaultCurrency !== params.currency) {
      throw new Error('Transfer currency must match connected account currency.');
    }
    if (params.amountMinor <= 0n) throw new Error('Transfer amount must be strictly positive.');

    const srcBal = params.platform.ledger.getAccountBalance(params.sourcePlatformLedgerId);
    if (srcBal.availableBalanceMinor < params.amountMinor) {
      throw new Error('Insufficient platform balance for connected-account transfer.');
    }

    const transferId = `mtr_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const entry = params.platform.ledger.postJournalEntry({
      transactionId: transferId,
      currency: params.currency,
      description: `Marketplace Transfer to ${connected.displayName}: ${params.description}`,
      lines: [
        {
          ledgerAccountId: params.sourcePlatformLedgerId,
          direction: 'DEBIT',
          amountMinor: params.amountMinor,
          currency: params.currency,
          lineMemo: `Platform transfer out to ${connected.id}`,
        },
        {
          ledgerAccountId: connected.ledgerAccountId,
          direction: 'CREDIT',
          amountMinor: params.amountMinor,
          currency: params.currency,
          lineMemo: `Connected merchant transfer credit (${transferId})`,
        },
      ],
    });

    const record: MarketplaceTransferRecord = {
      id: transferId,
      platformBusinessId: params.platformBusinessId,
      connectedAccountId: connected.id,
      currency: params.currency,
      amountMinor: params.amountMinor.toString(),
      formattedAmount: formatMoney({ amountMinor: params.amountMinor, currency: params.currency }),
      description: params.description,
      journalEntryId: entry.id,
      createdAt: new Date().toISOString(),
    };
    this.transfers.set(record.id, record);
    return record;
  }

  /**
   * Issues a full or proportional split refund across all connected accounts + platform commission.
   */
  public refundSplitPayment(params: {
    platform: LoomaPayPlatformService;
    splitPaymentId: string;
    platformSettlementLedgerId: string;
    refundGrossMinor?: bigint;
    reason: string;
  }): MarketplaceSplitPaymentRecord {
    const split = this.splitPayments.get(params.splitPaymentId);
    if (!split) throw new Error(`Split payment '${params.splitPaymentId}' not found.`);
    if (split.status === 'REFUNDED') {
      throw new Error(`Split payment '${split.id}' is already fully refunded.`);
    }

    const totalGross = BigInt(split.totalGrossMinor);
    const alreadyRefunded = split.allocations.reduce((s, a) => s + BigInt(a.refundedMinor), 0n);
    const remaining = totalGross - alreadyRefunded;
    const refundTarget = params.refundGrossMinor ?? remaining;
    if (refundTarget <= 0n || refundTarget > remaining) {
      throw new Error('Refund amount must be > 0 and <= remaining refundable split total.');
    }

    const clearingLedger = params.platform.ledger
      .listAccounts()
      .find((a) => a.isSystemAccount && a.currency === split.currency && a.code.includes('CLEARING'));
    if (!clearingLedger) {
      throw new Error(`System clearing account missing for ${split.currency}.`);
    }

    let allocatedRefund = 0n;
    let totalPlatformFeeRefund = 0n;
    const debitLines: Array<{
      ledgerAccountId: string;
      direction: 'DEBIT';
      amountMinor: bigint;
      currency: CurrencyCode;
      lineMemo: string;
    }> = [];

    split.allocations.forEach((alloc, idx) => {
      const allocGross = BigInt(alloc.grossShareMinor);
      const isLast = idx === split.allocations.length - 1;
      const allocRefundGross = isLast
        ? refundTarget - allocatedRefund
        : (refundTarget * allocGross) / totalGross;
      allocatedRefund += allocRefundGross;

      const allocFeeTotal = BigInt(alloc.platformFeeMinor);
      const allocFeeRefund = (allocRefundGross * allocFeeTotal) / allocGross;
      const merchantDebit = allocRefundGross - allocFeeRefund;
      totalPlatformFeeRefund += allocFeeRefund;

      const connected = this.connectedAccounts.get(alloc.connectedAccountId);
      if (!connected) throw new Error(`Connected account '${alloc.connectedAccountId}' missing.`);

      if (merchantDebit > 0n) {
        debitLines.push({
          ledgerAccountId: connected.ledgerAccountId,
          direction: 'DEBIT',
          amountMinor: merchantDebit,
          currency: split.currency,
          lineMemo: `Proportional split refund debit (${split.reference})`,
        });
      }
      alloc.refundedMinor = (BigInt(alloc.refundedMinor) + allocRefundGross).toString();
    });

    if (totalPlatformFeeRefund > 0n) {
      debitLines.push({
        ledgerAccountId: params.platformSettlementLedgerId,
        direction: 'DEBIT',
        amountMinor: totalPlatformFeeRefund,
        currency: split.currency,
        lineMemo: `Platform commission refund reversal (${split.reference})`,
      });
    }

    const refundTxId = `mspl_ref_${crypto.randomBytes(6).toString('hex')}`;
    const entry = params.platform.ledger.postJournalEntry({
      transactionId: refundTxId,
      currency: split.currency,
      description: `Marketplace Split Refund (${split.reference}): ${params.reason}`,
      lines: [
        ...debitLines,
        {
          ledgerAccountId: clearingLedger.id,
          direction: 'CREDIT',
          amountMinor: refundTarget,
          currency: split.currency,
          lineMemo: `Customer split refund clearing credit (${split.reference})`,
        },
      ],
    });

    split.refundJournalEntryIds.push(entry.id);
    const totalRefundedNow = split.allocations.reduce((s, a) => s + BigInt(a.refundedMinor), 0n);
    split.status = totalRefundedNow >= totalGross ? 'REFUNDED' : 'PARTIALLY_REFUNDED';
    return split;
  }

  public listConnectedAccounts(platformBusinessId?: string): ConnectedAccountRecord[] {
    const all = Array.from(this.connectedAccounts.values());
    return platformBusinessId ? all.filter((a) => a.platformBusinessId === platformBusinessId) : all;
  }

  public getConnectedAccount(id: string): ConnectedAccountRecord | undefined {
    return this.connectedAccounts.get(id);
  }

  public listSplitPayments(platformBusinessId?: string): MarketplaceSplitPaymentRecord[] {
    const all = Array.from(this.splitPayments.values());
    return platformBusinessId ? all.filter((s) => s.platformBusinessId === platformBusinessId) : all;
  }

  public listTransfers(platformBusinessId?: string): MarketplaceTransferRecord[] {
    const all = Array.from(this.transfers.values());
    return platformBusinessId ? all.filter((t) => t.platformBusinessId === platformBusinessId) : all;
  }
}

export const marketplaceConnectService = new MarketplaceConnectService();
