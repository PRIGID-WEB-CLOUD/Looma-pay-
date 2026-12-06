// LOOMA PAY — Separate Multi-Currency Capability Registries & Exact Minor-Unit Precision
// Preserves the 6 wallet-holding currencies strictly while separating account, transfer, FX, and settlement capabilities.
// All monetary math uses integer BigInt minor units (0, 2, or 3 decimal currencies) — zero floating-point arithmetic.

import type { CurrencyCode } from './money';

export interface ExtendedCurrencySpec {
  code: string;
  name: string;
  symbol: string;
  decimals: 0 | 2 | 3;
  scaleFactor: bigint;
  region: 'AFRICA' | 'GLOBAL';
}

export const EXTENDED_CURRENCIES: Record<string, ExtendedCurrencySpec> = {
  // 6 Wallet-Holding Currencies (Strictly Preserved)
  GHS: { code: 'GHS', name: 'Ghana Cedi', symbol: 'GH₵', decimals: 2, scaleFactor: 100n, region: 'AFRICA' },
  USD: { code: 'USD', name: 'US Dollar', symbol: '$', decimals: 2, scaleFactor: 100n, region: 'GLOBAL' },
  EUR: { code: 'EUR', name: 'Euro', symbol: '€', decimals: 2, scaleFactor: 100n, region: 'GLOBAL' },
  GBP: { code: 'GBP', name: 'British Pound', symbol: '£', decimals: 2, scaleFactor: 100n, region: 'GLOBAL' },
  NGN: { code: 'NGN', name: 'Nigerian Naira', symbol: '₦', decimals: 2, scaleFactor: 100n, region: 'AFRICA' },
  KES: { code: 'KES', name: 'Kenyan Shilling', symbol: 'KSh', decimals: 2, scaleFactor: 100n, region: 'AFRICA' },

  // Additional Transfer / Settlement / FX Currencies (NOT automatically enabled for wallet holding)
  XOF: { code: 'XOF', name: 'West African CFA Franc', symbol: 'CFA', decimals: 0, scaleFactor: 1n, region: 'AFRICA' },
  XAF: { code: 'XAF', name: 'Central African CFA Franc', symbol: 'FCFA', decimals: 0, scaleFactor: 1n, region: 'AFRICA' },
  ZAR: { code: 'ZAR', name: 'South African Rand', symbol: 'R', decimals: 2, scaleFactor: 100n, region: 'AFRICA' },
  UGX: { code: 'UGX', name: 'Ugandan Shilling', symbol: 'USh', decimals: 0, scaleFactor: 1n, region: 'AFRICA' },
  TZS: { code: 'TZS', name: 'Tanzanian Shilling', symbol: 'TSh', decimals: 2, scaleFactor: 100n, region: 'AFRICA' },
  RWF: { code: 'RWF', name: 'Rwandan Franc', symbol: 'FRw', decimals: 0, scaleFactor: 1n, region: 'AFRICA' },
  EGP: { code: 'EGP', name: 'Egyptian Pound', symbol: 'E£', decimals: 2, scaleFactor: 100n, region: 'AFRICA' },
  MAD: { code: 'MAD', name: 'Moroccan Dirham', symbol: 'MAD', decimals: 2, scaleFactor: 100n, region: 'AFRICA' },
  ZMW: { code: 'ZMW', name: 'Zambian Kwacha', symbol: 'ZK', decimals: 2, scaleFactor: 100n, region: 'AFRICA' },
  BWP: { code: 'BWP', name: 'Botswana Pula', symbol: 'P', decimals: 2, scaleFactor: 100n, region: 'AFRICA' },
  ETB: { code: 'ETB', name: 'Ethiopian Birr', symbol: 'Br', decimals: 2, scaleFactor: 100n, region: 'AFRICA' },
  TND: { code: 'TND', name: 'Tunisian Dinar', symbol: 'DT', decimals: 3, scaleFactor: 1000n, region: 'AFRICA' },
  CAD: { code: 'CAD', name: 'Canadian Dollar', symbol: 'CA$', decimals: 2, scaleFactor: 100n, region: 'GLOBAL' },
  AED: { code: 'AED', name: 'UAE Dirham', symbol: 'AED', decimals: 2, scaleFactor: 100n, region: 'GLOBAL' },
  JPY: { code: 'JPY', name: 'Japanese Yen', symbol: '¥', decimals: 0, scaleFactor: 1n, region: 'GLOBAL' },
};

// Independently configurable capability lists (Section 5.1 & 5.2)
export const WALLET_SUPPORTED_CURRENCIES: readonly CurrencyCode[] = [
  'GHS',
  'USD',
  'EUR',
  'GBP',
  'NGN',
  'KES',
] as const;

export const ACCOUNT_SUPPORTED_CURRENCIES: readonly CurrencyCode[] = [
  'GHS',
  'USD',
  'EUR',
  'GBP',
  'NGN',
  'KES',
] as const;

export const TRANSFER_SUPPORTED_CURRENCIES: readonly string[] = [
  'GHS',
  'USD',
  'EUR',
  'GBP',
  'NGN',
  'KES',
  'XOF',
  'XAF',
  'ZAR',
  'UGX',
  'TZS',
  'RWF',
  'EGP',
  'MAD',
  'ZMW',
  'BWP',
  'ETB',
  'TND',
  'CAD',
  'AED',
  'JPY',
] as const;

export const SETTLEMENT_SUPPORTED_CURRENCIES: readonly string[] = [
  'GHS',
  'USD',
  'EUR',
  'GBP',
  'NGN',
  'KES',
  'XOF',
  'XAF',
  'ZAR',
] as const;

export interface FxCurrencyPair {
  base: string;
  quote: string;
  pair: string;
}

const FX_CORE_CURRENCIES = ['GHS', 'USD', 'EUR', 'GBP', 'NGN', 'KES', 'XOF', 'XAF', 'ZAR'] as const;

export const FX_SUPPORTED_CURRENCY_PAIRS: readonly FxCurrencyPair[] = (() => {
  const pairs: FxCurrencyPair[] = [];
  for (const base of FX_CORE_CURRENCIES) {
    for (const quote of FX_CORE_CURRENCIES) {
      if (base !== quote) {
        pairs.push({ base, quote, pair: `${base}/${quote}` });
      }
    }
  }
  return pairs;
})();

export function getCurrencyCapabilities() {
  return {
    WALLET_SUPPORTED_CURRENCIES: [...WALLET_SUPPORTED_CURRENCIES],
    ACCOUNT_SUPPORTED_CURRENCIES: [...ACCOUNT_SUPPORTED_CURRENCIES],
    TRANSFER_SUPPORTED_CURRENCIES: [...TRANSFER_SUPPORTED_CURRENCIES],
    FX_SUPPORTED_CURRENCY_PAIRS: FX_SUPPORTED_CURRENCY_PAIRS.map((p) => p.pair),
    SETTLEMENT_SUPPORTED_CURRENCIES: [...SETTLEMENT_SUPPORTED_CURRENCIES],
    specifications: Object.values(EXTENDED_CURRENCIES).map((spec) => ({
      code: spec.code,
      name: spec.name,
      symbol: spec.symbol,
      decimals: spec.decimals,
      region: spec.region,
      walletEnabled: (WALLET_SUPPORTED_CURRENCIES as readonly string[]).includes(spec.code),
      transferEnabled: TRANSFER_SUPPORTED_CURRENCIES.includes(spec.code),
      settlementEnabled: SETTLEMENT_SUPPORTED_CURRENCIES.includes(spec.code),
    })),
  };
}

export function getExtendedCurrencySpec(code: string): ExtendedCurrencySpec {
  const upper = code.trim().toUpperCase();
  const spec = EXTENDED_CURRENCIES[upper];
  if (!spec) {
    throw new Error(`Unsupported currency code '${code}'. Silent fallback to USD is prohibited.`);
  }
  return spec;
}

export function isWalletCurrencySupported(code: string): code is CurrencyCode {
  return (WALLET_SUPPORTED_CURRENCIES as readonly string[]).includes(code.trim().toUpperCase());
}

export function assertWalletCurrencySupported(code: string): CurrencyCode {
  const upper = code.trim().toUpperCase();
  if (!isWalletCurrencySupported(upper)) {
    throw new Error(
      `Currency '${code}' is not enabled for wallet holding. Allowed wallet currencies: ${WALLET_SUPPORTED_CURRENCIES.join(', ')}.`
    );
  }
  return upper;
}

export function isTransferCurrencySupported(code: string): boolean {
  return TRANSFER_SUPPORTED_CURRENCIES.includes(code.trim().toUpperCase());
}

export function isFxPairSupported(sourceCurrency: string, destinationCurrency: string): boolean {
  const pair = `${sourceCurrency.trim().toUpperCase()}/${destinationCurrency.trim().toUpperCase()}`;
  return FX_SUPPORTED_CURRENCY_PAIRS.some((p) => p.pair === pair);
}

/**
 * Parses a decimal display amount string into exact BigInt minor units respecting
 * the currency's ISO exponent (0, 2, or 3 decimals) with zero floating-point math.
 */
export function parseExtendedDisplayAmountToMinor(displayString: string, currency: string): bigint {
  const spec = getExtendedCurrencySpec(currency);
  const cleaned = displayString.trim().replace(/,/g, '');
  if (spec.decimals === 0) {
    if (!/^\d+$/.test(cleaned)) {
      throw new Error(`Currency ${spec.code} has 0 decimal places. Provide an integer amount.`);
    }
    return BigInt(cleaned);
  }
  const regex = new RegExp(`^\\d+(\\.\\d{1,${spec.decimals}})?$`);
  if (!regex.test(cleaned)) {
    throw new Error(
      `Invalid monetary input "${displayString}" for ${spec.code}. Expected at most ${spec.decimals} decimal places.`
    );
  }
  const [majorPart, fractionPart = ''] = cleaned.split('.');
  const padded = fractionPart.padEnd(spec.decimals, '0');
  return BigInt(majorPart) * spec.scaleFactor + BigInt(padded);
}

/**
 * Formats a BigInt minor unit amount cleanly for 0, 2, or 3 decimal currencies.
 */
export function formatExtendedMoney(amountMinor: bigint, currency: string, includeSymbol = true): string {
  const spec = getExtendedCurrencySpec(currency);
  const negative = amountMinor < 0n;
  const abs = negative ? -amountMinor : amountMinor;
  const sign = negative ? '-' : '';
  const prefix = includeSymbol ? spec.symbol : '';
  if (spec.decimals === 0) {
    const formatted = abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return `${sign}${prefix}${formatted}`;
  }
  const major = abs / spec.scaleFactor;
  const minor = abs % spec.scaleFactor;
  const majorFormatted = major.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const minorFormatted = minor.toString().padStart(spec.decimals, '0');
  return `${sign}${prefix}${majorFormatted}.${minorFormatted}`;
}
