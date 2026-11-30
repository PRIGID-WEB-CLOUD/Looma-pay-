import {
  CurrencyCode,
  calculateFeeMinor,
  createMoney,
  formatMoney,
  parseDisplayAmountToMinor,
} from './money';

export type TransferChannel = 'INTERNAL_LEDGER' | 'MOBILE_MONEY' | 'BANK_TRANSFER';

export interface TransferFeeRuleResolution {
  feeType: string;
  rateBps: number; // 100 bps = 1.00%
  ratePercentLabel: string;
  tierLabel: string;
}

export interface TransferFeeQuote {
  channel: TransferChannel;
  currency: CurrencyCode;
  amountMinor: bigint;
  rateBps: number;
  ratePercentLabel: string;
  tierLabel: string;
  feeMinor: bigint;
  totalSendingMinor: bigint;
  formattedAmount: string;
  formattedFee: string;
  formattedTotalSending: string;
}

function formatBpsPercent(rateBps: number): string {
  const whole = Math.floor(rateBps / 100);
  const frac = rateBps % 100;
  return `${whole}.${frac.toString().padStart(2, '0')}%`;
}

/**
 * Resolves the transfer fee percentage tier strictly from the transfer channel and amount
 * using integer minor units (BigInt):
 * - Tier 1: Up to 100.00 (<= 10_000n)
 * - Tier 2: 100.01 to 1,000.00 (10_001n..100_000n)
 * - Tier 3: Over 1,000.00 (> 100_000n)
 */
export function resolveTransferFeeRule(
  channel: TransferChannel,
  amountMinor: bigint
): TransferFeeRuleResolution {
  const tier1Max = 10000n;   // 100.00
  const tier2Max = 100000n;  // 1,000.00

  let tierLabel = 'Up to 100.00';
  let tierIndex: 0 | 1 | 2 = 0;

  if (amountMinor > tier2Max) {
    tierIndex = 2;
    tierLabel = 'Over 1,000.00';
  } else if (amountMinor > tier1Max) {
    tierIndex = 1;
    tierLabel = '100.01 – 1,000.00';
  }

  const bpsSchedule: Record<TransferChannel, [number, number, number]> = {
    INTERNAL_LEDGER: [25, 50, 75],   // 0.25% / 0.50% / 0.75%
    MOBILE_MONEY: [50, 100, 150],    // 0.50% / 1.00% / 1.50%
    BANK_TRANSFER: [75, 125, 150],   // 0.75% / 1.25% / 1.50%
  };

  const feeTypeMap: Record<TransferChannel, string> = {
    INTERNAL_LEDGER: 'LOOMA_CONNECT_TRANSFER',
    MOBILE_MONEY: 'MOBILE_MONEY_TRANSFER',
    BANK_TRANSFER: 'BANK_TRANSFER',
  };

  const rateBps = bpsSchedule[channel][tierIndex];
  return {
    feeType: feeTypeMap[channel],
    rateBps,
    ratePercentLabel: formatBpsPercent(rateBps),
    tierLabel,
  };
}

/**
 * Computes exact transfer fee and total sending amount using BigInt minor units.
 * Shared by both backend ledger execution and frontend Looma Transfer Summary preview.
 */
export function calculateTransferFeeQuote(
  amountMinor: bigint,
  currency: CurrencyCode,
  channel: TransferChannel
): TransferFeeQuote {
  const safeAmount = amountMinor > 0n ? amountMinor : 0n;
  const resolved = resolveTransferFeeRule(channel, safeAmount);

  const feeMinor =
    safeAmount > 0n
      ? calculateFeeMinor(createMoney(safeAmount, currency), {
          feeType: resolved.feeType,
          rateBps: resolved.rateBps,
          fixedMinor: 0n,
        }).feeMinor
      : 0n;

  const totalSendingMinor = safeAmount + feeMinor;

  return {
    channel,
    currency,
    amountMinor: safeAmount,
    rateBps: resolved.rateBps,
    ratePercentLabel: resolved.ratePercentLabel,
    tierLabel: resolved.tierLabel,
    feeMinor,
    totalSendingMinor,
    formattedAmount: formatMoney(createMoney(safeAmount, currency)),
    formattedFee: formatMoney(createMoney(feeMinor, currency)),
    formattedTotalSending: formatMoney(createMoney(totalSendingMinor, currency)),
  };
}

/**
 * Parses a live user input string into minor units for real-time Transfer Summary calculation
 * without throwing on empty or partial inputs (e.g. "125.").
 */
export function safeParseTransferAmountMinor(
  displayValue: string,
  currency: CurrencyCode
): bigint | null {
  const trimmed = displayValue.trim().replace(/,/g, '');
  if (!trimmed) return 0n;
  const normalized = trimmed.endsWith('.') ? trimmed.slice(0, -1) : trimmed;
  if (!normalized) return 0n;
  try {
    return parseDisplayAmountToMinor(normalized, currency).amountMinor;
  } catch {
    return null;
  }
}
