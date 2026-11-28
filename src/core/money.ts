// LOOMA PAY — Exact Integer Minor-Unit Money & Fee Engine
// NON-NEGOTIABLE RULE #7: Never use floating-point arithmetic for financial calculations.
// All monetary values are represented as integer minor units (BigInt).

export type CurrencyCode = 'GHS' | 'USD' | 'EUR' | 'GBP' | 'NGN' | 'KES';

export interface CurrencySpecification {
  code: CurrencyCode;
  name: string;
  symbol: string;
  minorUnitName: string;
  decimals: number;
  scaleFactor: bigint;
}

export const CURRENCIES: Record<CurrencyCode, CurrencySpecification> = {
  GHS: { code: 'GHS', name: 'Ghana Cedi', symbol: 'GH₵', minorUnitName: 'pesewa', decimals: 2, scaleFactor: 100n },
  USD: { code: 'USD', name: 'US Dollar', symbol: '$', minorUnitName: 'cent', decimals: 2, scaleFactor: 100n },
  EUR: { code: 'EUR', name: 'Euro', symbol: '€', minorUnitName: 'cent', decimals: 2, scaleFactor: 100n },
  GBP: { code: 'GBP', name: 'British Pound', symbol: '£', minorUnitName: 'penny', decimals: 2, scaleFactor: 100n },
  NGN: { code: 'NGN', name: 'Nigerian Naira', symbol: '₦', minorUnitName: 'kobo', decimals: 2, scaleFactor: 100n },
  KES: { code: 'KES', name: 'Kenyan Shilling', symbol: 'KSh', minorUnitName: 'cent', decimals: 2, scaleFactor: 100n },
};

export interface Money {
  amountMinor: bigint;
  currency: CurrencyCode;
}

export function isSupportedCurrency(code: string): code is CurrencyCode {
  return Object.prototype.hasOwnProperty.call(CURRENCIES, code);
}

export function createMoney(amountMinor: bigint | number | string, currency: CurrencyCode): Money {
  if (!isSupportedCurrency(currency)) {
    throw new Error(`Unsupported currency code: ${currency}`);
  }
  if (typeof amountMinor === 'number') {
    if (!Number.isInteger(amountMinor)) {
      throw new Error('Floating-point numbers are strictly prohibited for money construction. Pass integer minor units.');
    }
    return { amountMinor: BigInt(amountMinor), currency };
  }
  if (typeof amountMinor === 'string') {
    if (!/^-?\d+$/.test(amountMinor.trim())) {
      throw new Error(`Invalid integer minor unit string: "${amountMinor}"`);
    }
    return { amountMinor: BigInt(amountMinor.trim()), currency };
  }
  return { amountMinor, currency };
}

/**
 * Parses a user-entered decimal string (e.g. "125.50") into exact integer minor units (e.g. 12550n)
 * using string splitting and integer arithmetic only — never parseFloat or Number().
 */
export function parseDisplayAmountToMinor(displayString: string, currency: CurrencyCode): Money {
  if (!isSupportedCurrency(currency)) {
    throw new Error(`Unsupported currency: ${currency}`);
  }
  const cleaned = displayString.trim().replace(/,/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) {
    throw new Error(`Invalid monetary input "${displayString}". Use exact digits with at most 2 decimal places.`);
  }
  const [majorPart, fractionPart = ''] = cleaned.split('.');
  const paddedFraction = fractionPart.padEnd(2, '0');
  const minorBigInt = BigInt(majorPart) * 100n + BigInt(paddedFraction);
  return { amountMinor: minorBigInt, currency };
}

/**
 * Formats integer minor units (BigInt) into an exact human-readable string without floating-point division.
 */
export function formatMoney(money: Money, includeSymbol = true): string {
  const spec = CURRENCIES[money.currency];
  const isNegative = money.amountMinor < 0n;
  const absMinor = isNegative ? -money.amountMinor : money.amountMinor;
  const major = absMinor / spec.scaleFactor;
  const minor = absMinor % spec.scaleFactor;

  const majorFormatted = major.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const minorFormatted = minor.toString().padStart(spec.decimals, '0');
  const sign = isNegative ? '-' : '';
  const prefix = includeSymbol ? `${spec.symbol}` : '';
  return `${sign}${prefix}${majorFormatted}.${minorFormatted}`;
}

export function assertSameCurrency(a: Money, b: Money): void {
  if (a.currency !== b.currency) {
    throw new Error(`Currency mismatch error: Cannot combine ${a.currency} and ${b.currency} without an explicit permitted FX trade.`);
  }
}

export function addMoney(a: Money, b: Money): Money {
  assertSameCurrency(a, b);
  return { amountMinor: a.amountMinor + b.amountMinor, currency: a.currency };
}

export function subtractMoney(a: Money, b: Money): Money {
  assertSameCurrency(a, b);
  return { amountMinor: a.amountMinor - b.amountMinor, currency: a.currency };
}

export interface FeeRule {
  feeType: string;
  rateBps: number; // Basis points: 100 bps = 1.00%
  fixedMinor: bigint;
  capMinor?: bigint;
}

/**
 * Computes exact fee in integer minor units using integer basis-point math with half-up rounding:
 * fee = ((amountMinor * BigInt(rateBps) + 5000n) / 10000n) + fixedMinor
 */
export function calculateFeeMinor(amount: Money, rule: FeeRule): {
  grossMinor: bigint;
  feeMinor: bigint;
  netMinor: bigint;
  currency: CurrencyCode;
} {
  if (amount.amountMinor <= 0n) {
    throw new Error('Transaction amount must be strictly positive.');
  }
  if (!Number.isInteger(rule.rateBps) || rule.rateBps < 0) {
    throw new Error('Fee basis points must be a non-negative integer.');
  }
  const proportionalFee = (amount.amountMinor * BigInt(rule.rateBps) + 5000n) / 10000n;
  let totalFee = proportionalFee + rule.fixedMinor;
  if (rule.capMinor !== undefined && totalFee > rule.capMinor) {
    totalFee = rule.capMinor;
  }
  const netMinor = amount.amountMinor > totalFee ? amount.amountMinor - totalFee : 0n;
  return {
    grossMinor: amount.amountMinor,
    feeMinor: totalFee,
    netMinor,
    currency: amount.currency,
  };
}
