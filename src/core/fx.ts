// LOOMA PAY — Foreign Exchange (FX) Quoting, Locking, Conversion & Accounting Engine
// Uses fixed-point BigInt rate math (scale 10^8) with ZERO floating-point arithmetic.
// External live FX rate sourcing requires a configured FxRateProvider; never fabricates live market rates.

import crypto from 'crypto';
import {
  formatExtendedMoney,
  getExtendedCurrencySpec,
  isFxPairSupported,
  isWalletCurrencySupported,
} from './currencies';
import type { CurrencyCode } from './money';
import type { LoomaPayPlatformService } from './platform';

export const FX_RATE_SCALE = 100_000_000n; // 10^8 fixed-point precision

export interface FxRateLookupResult {
  providerName: string;
  sourceCurrency: string;
  destinationCurrency: string;
  /** Exchange rate scaled by 10^8 (e.g. 1 USD = 15.50 GHS => 1_550_000_000n) */
  midMarketRateScaled: bigint;
  rateTimestamp: string;
}

export interface FxRateProvider {
  readonly providerName: string;
  getRate(sourceCurrency: string, destinationCurrency: string): Promise<FxRateLookupResult>;
}

/**
 * Formats a 10^8 scaled BigInt exchange rate to a human-readable decimal string without floating-point math.
 */
export function formatScaledRate(rateScaled: bigint, precision = 6): string {
  const whole = rateScaled / FX_RATE_SCALE;
  const frac = (rateScaled % FX_RATE_SCALE).toString().padStart(8, '0').slice(0, precision);
  return `${whole.toString()}.${frac}`;
}

/**
 * Parses a decimal rate string (e.g. "15.4250") into an exact 10^8 scaled BigInt without Number/parseFloat.
 */
export function parseRateStringToScaled(rateStr: string): bigint {
  const clean = rateStr.trim();
  if (!/^\d+(\.\d{1,8})?$/.test(clean)) {
    throw new Error(`Invalid FX rate string '${rateStr}'. Expected positive decimal with <= 8 fractional digits.`);
  }
  const [whole, frac = ''] = clean.split('.');
  const scaled = BigInt(whole) * FX_RATE_SCALE + BigInt(frac.padEnd(8, '0'));
  if (scaled <= 0n) {
    throw new Error('FX rate must be strictly positive.');
  }
  return scaled;
}

export interface FxQuoteRecord {
  id: string;
  ownerId: string;
  providerName: string;
  sourceCurrency: string;
  destinationCurrency: string;
  sourceAmountMinor: string;
  formattedSourceAmount: string;
  destinationAmountMinor: string;
  formattedDestinationAmount: string;
  midMarketRateScaled: string;
  midMarketRateDisplay: string;
  customerRateScaled: string;
  customerRateDisplay: string;
  spreadBps: number;
  spreadDestinationMinor: string;
  feeBps: number;
  feeSourceMinor: string;
  formattedFeeSource: string;
  netSourceConvertedMinor: string;
  rateTimestamp: string;
  expiresAt: string;
  locked: boolean;
  lockedAt?: string;
  status: 'OPEN' | 'LOCKED' | 'EXECUTED' | 'EXPIRED' | 'CANCELLED';
  createdAt: string;
}

export interface FxConversionRecord {
  id: string;
  quoteId: string;
  ownerId: string;
  sourceAccountId: string;
  destinationAccountId: string;
  sourceCurrency: string;
  destinationCurrency: string;
  sourceAmountMinor: string;
  feeSourceMinor: string;
  destinationAmountMinor: string;
  spreadGainDestinationMinor: string;
  customerRateDisplay: string;
  midMarketRateDisplay: string;
  sourceJournalEntryId: string;
  destinationJournalEntryId: string;
  status: 'COMPLETED' | 'REVERSED';
  reversalSourceJournalEntryId?: string;
  reversalDestinationJournalEntryId?: string;
  reversalReason?: string;
  createdAt: string;
  reversedAt?: string;
}

export class FxEngineService {
  private rateProvider: FxRateProvider | null = null;
  private quotes = new Map<string, FxQuoteRecord>();
  private conversions = new Map<string, FxConversionRecord>();

  public setRateProvider(provider: FxRateProvider | null): void {
    this.rateProvider = provider;
  }

  public getRateProviderStatus(): {
    configured: boolean;
    providerName: string | null;
    status: 'CONFIGURED' | 'BLOCKED_BY_PROVIDER';
  } {
    if (!this.rateProvider) {
      return {
        configured: false,
        providerName: null,
        status: 'BLOCKED_BY_PROVIDER',
      };
    }
    return {
      configured: true,
      providerName: this.rateProvider.providerName,
      status: 'CONFIGURED',
    };
  }

  public async createQuote(params: {
    ownerId: string;
    sourceCurrency: string;
    destinationCurrency: string;
    sourceAmountMinor: bigint;
    spreadBps?: number;
    feeBps?: number;
    ttlSeconds?: number;
  }): Promise<FxQuoteRecord> {
    if (!this.rateProvider) {
      throw new Error(
        'FX rate provider is not configured (BLOCKED_BY_PROVIDER). Configure a licensed FX rate feed before creating live FX quotes.'
      );
    }

    const src = params.sourceCurrency.trim().toUpperCase();
    const dst = params.destinationCurrency.trim().toUpperCase();
    if (src === dst) {
      throw new Error('Source and destination currencies must be different for FX conversion.');
    }
    if (!isFxPairSupported(src, dst)) {
      throw new Error(`FX currency pair ${src}/${dst} is not enabled.`);
    }
    if (params.sourceAmountMinor <= 0n) {
      throw new Error('Source amount must be strictly positive.');
    }

    const spreadBps = params.spreadBps ?? 75; // 0.75% default spread
    const feeBps = params.feeBps ?? 50; // 0.50% default FX service fee
    const ttlSeconds = Math.min(Math.max(params.ttlSeconds ?? 300, 30), 900);

    if (!Number.isInteger(spreadBps) || spreadBps < 0 || spreadBps > 1000) {
      throw new Error('spreadBps must be an integer between 0 and 1000.');
    }
    if (!Number.isInteger(feeBps) || feeBps < 0 || feeBps > 1000) {
      throw new Error('feeBps must be an integer between 0 and 1000.');
    }

    const lookup = await this.rateProvider.getRate(src, dst);
    if (lookup.midMarketRateScaled <= 0n) {
      throw new Error('FX provider returned a non-positive exchange rate.');
    }

    const srcSpec = getExtendedCurrencySpec(src);
    const dstSpec = getExtendedCurrencySpec(dst);

    // Fee deducted from source amount using half-up integer basis points
    const feeSourceMinor = (params.sourceAmountMinor * BigInt(feeBps) + 5000n) / 10000n;
    const netSourceConvertedMinor = params.sourceAmountMinor - feeSourceMinor;
    if (netSourceConvertedMinor <= 0n) {
      throw new Error('Source amount is too small to cover the FX service fee.');
    }

    // Customer rate applies spread: customerRate = midMarket * (10000 - spreadBps) / 10000
    const customerRateScaled =
      (lookup.midMarketRateScaled * BigInt(10000 - spreadBps)) / 10000n;

    // Exact cross-exponent conversion:
    // destMinor = netSourceMinor * rateScaled * dstScale / (srcScale * FX_RATE_SCALE)
    const midDestinationMinor =
      (netSourceConvertedMinor * lookup.midMarketRateScaled * dstSpec.scaleFactor) /
      (srcSpec.scaleFactor * FX_RATE_SCALE);
    const destinationAmountMinor =
      (netSourceConvertedMinor * customerRateScaled * dstSpec.scaleFactor) /
      (srcSpec.scaleFactor * FX_RATE_SCALE);

    if (destinationAmountMinor <= 0n) {
      throw new Error('Converted destination amount rounds to zero minor units.');
    }
    const spreadDestinationMinor =
      midDestinationMinor > destinationAmountMinor
        ? midDestinationMinor - destinationAmountMinor
        : 0n;

    const now = Date.now();
    const quote: FxQuoteRecord = {
      id: `fxq_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
      ownerId: params.ownerId,
      providerName: lookup.providerName,
      sourceCurrency: src,
      destinationCurrency: dst,
      sourceAmountMinor: params.sourceAmountMinor.toString(),
      formattedSourceAmount: formatExtendedMoney(params.sourceAmountMinor, src),
      destinationAmountMinor: destinationAmountMinor.toString(),
      formattedDestinationAmount: formatExtendedMoney(destinationAmountMinor, dst),
      midMarketRateScaled: lookup.midMarketRateScaled.toString(),
      midMarketRateDisplay: formatScaledRate(lookup.midMarketRateScaled),
      customerRateScaled: customerRateScaled.toString(),
      customerRateDisplay: formatScaledRate(customerRateScaled),
      spreadBps,
      spreadDestinationMinor: spreadDestinationMinor.toString(),
      feeBps,
      feeSourceMinor: feeSourceMinor.toString(),
      formattedFeeSource: formatExtendedMoney(feeSourceMinor, src),
      netSourceConvertedMinor: netSourceConvertedMinor.toString(),
      rateTimestamp: lookup.rateTimestamp,
      expiresAt: new Date(now + ttlSeconds * 1000).toISOString(),
      locked: false,
      status: 'OPEN',
      createdAt: new Date(now).toISOString(),
    };
    this.quotes.set(quote.id, quote);
    return quote;
  }

  public getQuote(quoteId: string): FxQuoteRecord | undefined {
    const quote = this.quotes.get(quoteId);
    if (!quote) return undefined;
    if ((quote.status === 'OPEN' || quote.status === 'LOCKED') && Date.now() > Date.parse(quote.expiresAt)) {
      quote.status = 'EXPIRED';
    }
    return quote;
  }

  public listQuotes(ownerId?: string): FxQuoteRecord[] {
    const all = Array.from(this.quotes.values()).map((q) => this.getQuote(q.id)!);
    return ownerId ? all.filter((q) => q.ownerId === ownerId) : all;
  }

  public lockQuote(quoteId: string, ownerId?: string): FxQuoteRecord {
    const quote = this.getQuote(quoteId);
    if (!quote) throw new Error(`FX quote '${quoteId}' not found.`);
    if (ownerId && quote.ownerId !== ownerId) {
      throw new Error('Not authorized to lock this FX quote.');
    }
    if (quote.status === 'EXPIRED') {
      throw new Error(`FX quote '${quoteId}' has expired and cannot be locked.`);
    }
    if (quote.status !== 'OPEN' && quote.status !== 'LOCKED') {
      throw new Error(`FX quote '${quoteId}' cannot be locked from status '${quote.status}'.`);
    }
    quote.locked = true;
    quote.lockedAt = new Date().toISOString();
    quote.status = 'LOCKED';
    return quote;
  }

  /**
   * Executes an FX conversion between two owned wallets in different currencies,
   * posting balanced double-entry journals in both source and destination currencies.
   */
  public executeConversion(params: {
    platform: LoomaPayPlatformService;
    quoteId: string;
    sourceAccountId: string;
    destinationAccountId: string;
    ownerId?: string;
  }): FxConversionRecord {
    const quote = this.getQuote(params.quoteId);
    if (!quote) throw new Error(`FX quote '${params.quoteId}' not found.`);
    if (params.ownerId && quote.ownerId !== params.ownerId) {
      throw new Error('Not authorized to execute this FX quote.');
    }
    if (quote.status === 'EXPIRED' || Date.now() > Date.parse(quote.expiresAt)) {
      quote.status = 'EXPIRED';
      throw new Error(`FX quote '${quote.id}' has expired. Request a fresh FX quote.`);
    }
    if (quote.status === 'EXECUTED') {
      throw new Error(`FX quote '${quote.id}' has already been executed.`);
    }
    if (!isWalletCurrencySupported(quote.sourceCurrency) || !isWalletCurrencySupported(quote.destinationCurrency)) {
      throw new Error(
        `Wallet FX conversion requires both currencies to be wallet-supported (${quote.sourceCurrency} -> ${quote.destinationCurrency}).`
      );
    }

    const snap = params.platform.getFullPlatformSnapshot({ scopeForUser: false });
    const srcAccount = snap.accounts.find((a) => a.id === params.sourceAccountId);
    const dstAccount = snap.accounts.find((a) => a.id === params.destinationAccountId);
    if (!srcAccount || !dstAccount) {
      throw new Error('Source or destination wallet account not found.');
    }
    if (srcAccount.currency !== quote.sourceCurrency) {
      throw new Error(`Source account currency (${srcAccount.currency}) does not match quote source (${quote.sourceCurrency}).`);
    }
    if (dstAccount.currency !== quote.destinationCurrency) {
      throw new Error(
        `Destination account currency (${dstAccount.currency}) does not match quote destination (${quote.destinationCurrency}).`
      );
    }

    const sourceAmountMinor = BigInt(quote.sourceAmountMinor);
    const feeSourceMinor = BigInt(quote.feeSourceMinor);
    const netSourceConvertedMinor = BigInt(quote.netSourceConvertedMinor);
    const destinationAmountMinor = BigInt(quote.destinationAmountMinor);
    const spreadGainDestinationMinor = BigInt(quote.spreadDestinationMinor);

    const srcBal = params.platform.ledger.getAccountBalance(srcAccount.ledgerAccountId);
    if (srcBal.availableBalanceMinor < sourceAmountMinor) {
      throw new Error(
        `Insufficient available ${quote.sourceCurrency} balance for FX conversion.`
      );
    }

    const findSystemLedger = (codePrefix: string, currency: string): string => {
      const acc = params.platform.ledger
        .listAccounts()
        .find((a) => a.isSystemAccount && a.currency === currency && a.code.includes(codePrefix));
      if (!acc) {
        throw new Error(`System ledger account (${codePrefix}) missing for currency ${currency}.`);
      }
      return acc.id;
    };

    const srcClearingId = findSystemLedger('CLEARING', quote.sourceCurrency);
    const srcFeeId = findSystemLedger('FEE', quote.sourceCurrency);
    const dstClearingId = findSystemLedger('CLEARING', quote.destinationCurrency);

    const conversionId = `fxc_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;

    // 1. Source-currency balanced journal: DEBIT customer source wallet; CREDIT FX clearing + FX fee revenue
    const srcLines: Array<{
      ledgerAccountId: string;
      direction: 'DEBIT' | 'CREDIT';
      amountMinor: bigint;
      currency: CurrencyCode;
      lineMemo: string;
    }> = [
      {
        ledgerAccountId: srcAccount.ledgerAccountId,
        direction: 'DEBIT',
        amountMinor: sourceAmountMinor,
        currency: quote.sourceCurrency,
        lineMemo: `FX conversion debit ${quote.sourceCurrency}->${quote.destinationCurrency} (${conversionId})`,
      },
      {
        ledgerAccountId: srcClearingId,
        direction: 'CREDIT',
        amountMinor: netSourceConvertedMinor,
        currency: quote.sourceCurrency,
        lineMemo: `FX treasury clearing ${quote.sourceCurrency} (${conversionId})`,
      },
    ];
    if (feeSourceMinor > 0n) {
      srcLines.push({
        ledgerAccountId: srcFeeId,
        direction: 'CREDIT',
        amountMinor: feeSourceMinor,
        currency: quote.sourceCurrency,
        lineMemo: `FX service fee ${quote.sourceCurrency} (${conversionId})`,
      });
    }

    const srcEntry = params.platform.ledger.postJournalEntry({
      transactionId: `${conversionId}_src`,
      currency: quote.sourceCurrency,
      description: `FX Conversion Out (${quote.sourceCurrency} -> ${quote.destinationCurrency}) @ ${quote.customerRateDisplay}`,
      lines: srcLines,
    });

    // 2. Destination-currency balanced journal: DEBIT FX clearing; CREDIT customer destination wallet
    const dstEntry = params.platform.ledger.postJournalEntry({
      transactionId: `${conversionId}_dst`,
      currency: quote.destinationCurrency,
      description: `FX Conversion In (${quote.sourceCurrency} -> ${quote.destinationCurrency}) @ ${quote.customerRateDisplay}`,
      lines: [
        {
          ledgerAccountId: dstClearingId,
          direction: 'DEBIT',
          amountMinor: destinationAmountMinor,
          currency: quote.destinationCurrency,
          lineMemo: `FX treasury release ${quote.destinationCurrency} (${conversionId})`,
        },
        {
          ledgerAccountId: dstAccount.ledgerAccountId,
          direction: 'CREDIT',
          amountMinor: destinationAmountMinor,
          currency: quote.destinationCurrency,
          lineMemo: `FX converted credit ${quote.destinationCurrency} (${conversionId})`,
        },
      ],
    });

    quote.status = 'EXECUTED';
    quote.locked = true;

    const record: FxConversionRecord = {
      id: conversionId,
      quoteId: quote.id,
      ownerId: quote.ownerId,
      sourceAccountId: srcAccount.id,
      destinationAccountId: dstAccount.id,
      sourceCurrency: quote.sourceCurrency,
      destinationCurrency: quote.destinationCurrency,
      sourceAmountMinor: quote.sourceAmountMinor,
      feeSourceMinor: quote.feeSourceMinor,
      destinationAmountMinor: quote.destinationAmountMinor,
      spreadGainDestinationMinor: spreadGainDestinationMinor.toString(),
      customerRateDisplay: quote.customerRateDisplay,
      midMarketRateDisplay: quote.midMarketRateDisplay,
      sourceJournalEntryId: srcEntry.id,
      destinationJournalEntryId: dstEntry.id,
      status: 'COMPLETED',
      createdAt: new Date().toISOString(),
    };
    this.conversions.set(record.id, record);
    return record;
  }

  public reverseConversion(params: {
    platform: LoomaPayPlatformService;
    conversionId: string;
    reason: string;
  }): FxConversionRecord {
    const conv = this.conversions.get(params.conversionId);
    if (!conv) throw new Error(`FX conversion '${params.conversionId}' not found.`);
    if (conv.status === 'REVERSED') {
      throw new Error(`FX conversion '${conv.id}' is already reversed.`);
    }

    const revSrc = params.platform.ledger.reverseJournalEntry({
      originalEntryId: conv.sourceJournalEntryId,
      reversalTransactionId: `${conv.id}_rev_src`,
      reason: `FX Reversal (${conv.sourceCurrency}): ${params.reason}`,
    });
    const revDst = params.platform.ledger.reverseJournalEntry({
      originalEntryId: conv.destinationJournalEntryId,
      reversalTransactionId: `${conv.id}_rev_dst`,
      reason: `FX Reversal (${conv.destinationCurrency}): ${params.reason}`,
    });

    conv.status = 'REVERSED';
    conv.reversalSourceJournalEntryId = revSrc.id;
    conv.reversalDestinationJournalEntryId = revDst.id;
    conv.reversalReason = params.reason;
    conv.reversedAt = new Date().toISOString();
    return conv;
  }

  public listConversions(ownerId?: string): FxConversionRecord[] {
    const all = Array.from(this.conversions.values());
    return ownerId ? all.filter((c) => c.ownerId === ownerId) : all;
  }

  public getFxReconciliationSummary() {
    const conversions = Array.from(this.conversions.values());
    const volumeBySourceCurrency: Record<string, bigint> = {};
    const feesBySourceCurrency: Record<string, bigint> = {};
    const spreadGainByDestCurrency: Record<string, bigint> = {};

    for (const c of conversions) {
      if (c.status !== 'COMPLETED') continue;
      volumeBySourceCurrency[c.sourceCurrency] =
        (volumeBySourceCurrency[c.sourceCurrency] ?? 0n) + BigInt(c.sourceAmountMinor);
      feesBySourceCurrency[c.sourceCurrency] =
        (feesBySourceCurrency[c.sourceCurrency] ?? 0n) + BigInt(c.feeSourceMinor);
      spreadGainByDestCurrency[c.destinationCurrency] =
        (spreadGainByDestCurrency[c.destinationCurrency] ?? 0n) + BigInt(c.spreadGainDestinationMinor);
    }

    return {
      totalQuotes: this.quotes.size,
      totalConversions: conversions.length,
      completedConversions: conversions.filter((c) => c.status === 'COMPLETED').length,
      reversedConversions: conversions.filter((c) => c.status === 'REVERSED').length,
      volumeBySourceCurrency: Object.fromEntries(
        Object.entries(volumeBySourceCurrency).map(([k, v]) => [k, v.toString()])
      ),
      feesBySourceCurrency: Object.fromEntries(
        Object.entries(feesBySourceCurrency).map(([k, v]) => [k, v.toString()])
      ),
      spreadGainByDestCurrency: Object.fromEntries(
        Object.entries(spreadGainByDestCurrency).map(([k, v]) => [k, v.toString()])
      ),
    };
  }
}

export function createLiveHttpFxRateProvider(options?: {
  baseUrl?: string;
  fetchFn?: typeof globalThis.fetch;
}): FxRateProvider {
  const baseUrl = (
    options?.baseUrl ||
    process.env.LOOMA_FX_RATE_API_URL ||
    'https://open.er-api.com/v6/latest'
  ).replace(/\/+$/, '');
  const fetchImpl = options?.fetchFn ?? globalThis.fetch;

  return {
    providerName: 'ExchangeRate-API Live Feed',
    async getRate(sourceCurrency: string, destinationCurrency: string): Promise<FxRateLookupResult> {
      const src = sourceCurrency.trim().toUpperCase();
      const dst = destinationCurrency.trim().toUpperCase();
      const url = `${baseUrl}/${encodeURIComponent(src)}`;
      const res = await fetchImpl(url, {
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) {
        throw new Error(`Live FX feed returned HTTP ${res.status} for ${src}/${dst}.`);
      }
      const payload = (await res.json()) as {
        result?: string;
        rates?: Record<string, number | string>;
        time_last_update_utc?: string;
      };
      if (payload?.result && payload.result !== 'success') {
        throw new Error(`Live FX feed rejected currency pair ${src}/${dst}.`);
      }
      const rawRate = payload?.rates?.[dst];
      const numericRate = typeof rawRate === 'string' ? Number(rawRate) : rawRate;
      if (typeof numericRate !== 'number' || !Number.isFinite(numericRate) || numericRate <= 0) {
        throw new Error(`Live FX rate for ${src}/${dst} is unavailable from upstream feed.`);
      }
      const decimalRate = numericRate.toFixed(8).replace(/\.?0+$/, '');
      const midMarketRateScaled = parseRateStringToScaled(decimalRate);
      const parsedTs = payload?.time_last_update_utc
        ? Date.parse(payload.time_last_update_utc)
        : NaN;
      return {
        providerName: 'ExchangeRate-API Live Feed',
        sourceCurrency: src,
        destinationCurrency: dst,
        midMarketRateScaled,
        rateTimestamp: Number.isFinite(parsedTs)
          ? new Date(parsedTs).toISOString()
          : new Date().toISOString(),
      };
    },
  };
}

export const fxEngineService = new FxEngineService();
