import { CurrencyCode, isSupportedCurrency } from '../core/money';
import { CheckoutPaymentRail } from '../types';

export interface ConnectCountrySummary {
  code: string;
  name: string;
  calling_code: string | null;
  currency: string;
  currencies: string[];
  banks_available: boolean;
  bank_count: number;
  mobile_money_available: boolean;
  mobile_money_provider_count: number;
  verified_mobile_money_provider_count: number;
  mobile_money_research_status: 'verified' | 'partial' | 'requires_further_research';
  mobile_money_providers: string[];
}

export interface ConnectBankRecord {
  name: string;
  code: string;
  slug: string;
  short_name: string;
  brand_slug?: string;
  brand_domain?: string | null;
  logo_url?: string | null;
  type: 'commercial' | 'microfinance' | 'development' | 'mortgage' | 'islamic';
  website?: string;
  support_email?: string;
  ussd?: string;
  aliases?: string[];
}

export interface ConnectMobileMoneyProvider {
  id: string;
  name: string;
  brand: string;
  operator: string;
  country: string;
  country_name: string;
  category: string;
  currency: string;
  supported_currencies?: string[];
  msisdn_prefixes?: string[];
  ussd_code?: string | null;
  website: string | null;
  api_documentation_url: string | null;
  integration_status: string;
  supported_operations: string[];
  verification?: {
    confidence?: string;
    source_url?: string | null;
    source_type?: string | null;
    last_verified_at?: string | null;
  };
  notes?: string;
}

export interface ConnectPhoneResolution {
  country: string;
  country_name: string;
  calling_code: string | null;
  normalized_phone: string;
  national_number: string;
  matched_prefix: string | null;
  confidence: 'prefix_match' | 'no_match';
  mobile_number_portability_note: string;
  matches: ConnectMobileMoneyProvider[];
}

export type GlobalBankRegionCode = 'GLOBAL_US' | 'GLOBAL_UK' | 'GLOBAL_EU' | 'GLOBAL_CUSTOM';

export const GLOBAL_BANK_REGION_OPTIONS: ReadonlyArray<{
  id: GlobalBankRegionCode;
  label: string;
  bankRail: 'US_ACH' | 'UK_FPS' | 'EU_SEPA' | 'CUSTOM_BANK';
}> = [
  { id: 'GLOBAL_US', label: 'United States · ACH Bank Rail (USD)', bankRail: 'US_ACH' },
  { id: 'GLOBAL_UK', label: 'United Kingdom · Faster Payments (GBP)', bankRail: 'UK_FPS' },
  { id: 'GLOBAL_EU', label: 'European Union · SEPA Transfer (EUR)', bankRail: 'EU_SEPA' },
  { id: 'GLOBAL_CUSTOM', label: 'Other International Bank (Custom SWIFT/IBAN)', bankRail: 'CUSTOM_BANK' },
];

export function isGlobalBankRegion(region: string): region is GlobalBankRegionCode {
  return (
    region === 'GLOBAL_US' ||
    region === 'GLOBAL_UK' ||
    region === 'GLOBAL_EU' ||
    region === 'GLOBAL_CUSTOM'
  );
}

export function resolveInitialSettlementRegion(countryCode?: string | null): string {
  const clean = typeof countryCode === 'string' ? countryCode.trim().toUpperCase() : '';
  if (clean === 'US') return 'GLOBAL_US';
  if (clean === 'GB' || clean === 'UK') return 'GLOBAL_UK';
  if (clean === 'EU' || clean === 'DE' || clean === 'FR' || clean === 'NL') return 'GLOBAL_EU';
  if (/^[A-Z]{2}$/.test(clean)) return clean;
  return 'GH';
}

export function resolveSettlementCurrencyForDirectoryCountry(
  directoryCurrency?: string | null,
  fallbackCurrency: CurrencyCode = 'USD'
): CurrencyCode {
  const clean = typeof directoryCurrency === 'string' ? directoryCurrency.trim().toUpperCase() : '';
  if (isSupportedCurrency(clean)) {
    return clean;
  }
  if (clean === 'XOF' || clean === 'XAF') {
    return 'EUR';
  }
  return isSupportedCurrency(fallbackCurrency) ? fallbackCurrency : 'USD';
}

export function mapDirectoryProviderToCheckoutRail(
  providerId: string,
  supportedRails: readonly CheckoutPaymentRail[]
): 'MTN_MOMO_GH' | 'TELECEL_CASH_GH' | null {
  const normalized = providerId.trim().toLowerCase();
  if (normalized === 'gh-mtn-momo' && supportedRails.includes('MTN_MOMO_GH')) {
    return 'MTN_MOMO_GH';
  }
  if (normalized === 'gh-telecel-cash' && supportedRails.includes('TELECEL_CASH_GH')) {
    return 'TELECEL_CASH_GH';
  }
  return null;
}

export function resolveInitialPersonalTransferCountry(
  countries: readonly ConnectCountrySummary[],
  channel: 'MOBILE_MONEY' | 'BANK_TRANSFER',
  walletCurrency?: string | null
): string {
  const cleanCurrency = typeof walletCurrency === 'string' ? walletCurrency.trim().toUpperCase() : '';
  const eligible = countries.filter((c) =>
    channel === 'MOBILE_MONEY' ? c.mobile_money_available : c.banks_available
  );

  if (
    channel === 'BANK_TRANSFER' &&
    (cleanCurrency === 'USD' || cleanCurrency === 'EUR' || cleanCurrency === 'GBP')
  ) {
    return 'INTL';
  }

  if (cleanCurrency) {
    const primaryMatch = eligible.find((c) => c.currency.toUpperCase() === cleanCurrency);
    if (primaryMatch) {
      return primaryMatch.code;
    }
    const secondaryMatch = eligible.find((c) =>
      c.currencies.some((cur) => cur.toUpperCase() === cleanCurrency)
    );
    if (secondaryMatch) {
      return secondaryMatch.code;
    }
  }

  return eligible[0]?.code || '';
}

export function buildPersonalBankTransferDetails(input: {
  recipientName: string;
  bankName: string;
  accountNumber: string;
  routingOrSwiftCode?: string;
  countryCode: string;
  countryName?: string | null;
}): {
  recipientLabel: string;
  recipientIdentifier: string;
  defaultDescription: string;
} {
  const recipientName = input.recipientName.trim();
  const bankName = input.bankName.trim();
  const accountNumber = input.accountNumber.trim();
  const code = (input.routingOrSwiftCode || '').trim().toUpperCase();
  const countryLabel =
    input.countryCode === 'INTL'
      ? 'International SWIFT/IBAN'
      : input.countryName?.trim() || input.countryCode;

  const identifierParts = [`Acc: ${accountNumber}`];
  if (code) {
    identifierParts.push(`Code/SWIFT: ${code}`);
  }
  if (countryLabel) {
    identifierParts.push(countryLabel);
  }

  return {
    recipientLabel: `${recipientName} (${bankName})`,
    recipientIdentifier: identifierParts.join(' · '),
    defaultDescription: `Direct bank transfer to ${recipientName} at ${bankName}${
      countryLabel ? ` (${countryLabel})` : ''
    }`,
  };
}

export function buildPersonalMomoTransferDetails(input: {
  recipientName: string;
  phoneNumber: string;
  providerName?: string | null;
  countryName?: string | null;
}): {
  recipientLabel: string;
  recipientIdentifier: string;
  defaultDescription: string;
} {
  const recipientName = input.recipientName.trim();
  const phoneNumber = input.phoneNumber.trim();
  const providerName = input.providerName?.trim() || '';
  const countryName = input.countryName?.trim() || '';

  const networkSummary = [providerName, countryName].filter(Boolean).join(' · ');

  return {
    recipientLabel: providerName ? `${recipientName} (${providerName})` : recipientName,
    recipientIdentifier: networkSummary ? `${phoneNumber} (${networkSummary})` : phoneNumber,
    defaultDescription: `Mobile Money transfer to ${recipientName}${
      providerName ? ` via ${providerName}` : ''
    }`,
  };
}

export function resolveInitialBusinessPayoutCountry(
  countries: readonly ConnectCountrySummary[],
  destType: 'BANK_ACCOUNT' | 'MOBILE_MONEY',
  businessCountryCode?: string | null,
  walletCurrency?: string | null
): string {
  const eligible = countries.filter((c) =>
    destType === 'MOBILE_MONEY' ? c.mobile_money_available : c.banks_available
  );

  const cleanCountry =
    typeof businessCountryCode === 'string' ? businessCountryCode.trim().toUpperCase() : '';
  if (cleanCountry) {
    const countryMatch = eligible.find((c) => c.code.toUpperCase() === cleanCountry);
    if (countryMatch) {
      return countryMatch.code;
    }
  }

  return resolveInitialPersonalTransferCountry(
    countries,
    destType === 'MOBILE_MONEY' ? 'MOBILE_MONEY' : 'BANK_TRANSFER',
    walletCurrency
  );
}

export function buildBusinessPayoutPayloadDetails(input: {
  destinationType: 'BANK_ACCOUNT' | 'MOBILE_MONEY';
  recipientName: string;
  providerName: string;
  accountOrPhone: string;
  bankCodeOrSwift?: string;
  countryCode: string;
  countryName?: string | null;
}): {
  destinationType: 'BANK_ACCOUNT' | 'MOBILE_MONEY';
  destinationName: string;
  destinationProvider: string;
  destinationAccountMasked: string;
} {
  const destinationName = input.recipientName.trim();
  const providerName = input.providerName.trim();
  const accountOrPhone = input.accountOrPhone.trim();
  const code = (input.bankCodeOrSwift || '').trim().toUpperCase();
  const countryLabel =
    input.countryCode === 'INTL'
      ? 'International SWIFT/IBAN'
      : input.countryName?.trim() || input.countryCode;

  if (input.destinationType === 'MOBILE_MONEY') {
    return {
      destinationType: 'MOBILE_MONEY',
      destinationName,
      destinationProvider: countryLabel ? `${providerName} · ${countryLabel}` : providerName,
      destinationAccountMasked: accountOrPhone,
    };
  }

  const providerParts = [providerName];
  if (code) {
    providerParts.push(code);
  }
  if (countryLabel) {
    providerParts.push(countryLabel);
  }

  return {
    destinationType: 'BANK_ACCOUNT',
    destinationName,
    destinationProvider: providerParts.join(' · '),
    destinationAccountMasked: accountOrPhone,
  };
}

export function resolveOnboardingCurrencyForCountry(
  countryCode: string,
  countries: readonly ConnectCountrySummary[],
  currentCurrency: CurrencyCode = 'USD'
): CurrencyCode {
  const clean = countryCode.trim().toUpperCase();
  if (clean === 'US') return 'USD';
  if (clean === 'GB' || clean === 'UK') return 'GBP';
  if (clean === 'EU') return 'EUR';
  const match = countries.find((c) => c.code.toUpperCase() === clean);
  if (!match) return currentCurrency;
  return resolveSettlementCurrencyForDirectoryCountry(match.currency, currentCurrency);
}

export function resolveOnboardingCallingCode(
  countryCode: string,
  countries: readonly ConnectCountrySummary[]
): string | null {
  const clean = countryCode.trim().toUpperCase();
  if (clean === 'US') return '+1';
  if (clean === 'GB' || clean === 'UK') return '+44';
  if (clean === 'EU') return null;
  const match = countries.find((c) => c.code.toUpperCase() === clean);
  return match?.calling_code || null;
}

