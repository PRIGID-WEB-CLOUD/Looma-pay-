import { CurrencyCode } from './money';

export type PaymentMethodType = 'BANK_ACCOUNT' | 'TOKENIZED_CARD' | 'MOBILE_MONEY';

export type BankRailKind = 'GHIPSS' | 'US_ACH' | 'UK_FPS' | 'EU_SEPA' | 'CUSTOM_BANK';

export interface PaymentProviderConfig {
  id: string;
  methodType: PaymentMethodType;
  name: string;
  defaultCurrency: CurrencyCode;
  supportedCurrencies: CurrencyCode[];
  bankRail?: BankRailKind;
  dialPrefix?: string;
  phonePlaceholder?: string;
  accountPlaceholder?: string;
  codeLabel?: string;
  codePlaceholder?: string;
  codeRequired?: boolean;
  defaultNickname: string;
  helperText: string;
}

export const PAYMENT_PROVIDERS: PaymentProviderConfig[] = [
  // BANK ACCOUNTS
  {
    id: 'bank_ecobank_gh',
    methodType: 'BANK_ACCOUNT',
    name: 'Ecobank Ghana',
    defaultCurrency: 'GHS',
    supportedCurrencies: ['GHS'],
    bankRail: 'GHIPSS',
    accountPlaceholder: '1441002388210',
    codeLabel: 'Branch Code (optional)',
    codePlaceholder: '130101',
    codeRequired: false,
    defaultNickname: 'Ecobank Operating',
    helperText: 'Instant Ghana bank linking via GHIPSS.',
  },
  {
    id: 'bank_gcb_gh',
    methodType: 'BANK_ACCOUNT',
    name: 'GCB Bank',
    defaultCurrency: 'GHS',
    supportedCurrencies: ['GHS'],
    bankRail: 'GHIPSS',
    accountPlaceholder: '1011130044920',
    codeLabel: 'Branch Code (optional)',
    codePlaceholder: '040101',
    codeRequired: false,
    defaultNickname: 'GCB Checking',
    helperText: 'Instant Ghana bank linking via GHIPSS.',
  },
  {
    id: 'bank_stanbic_gh',
    methodType: 'BANK_ACCOUNT',
    name: 'Stanbic Bank Ghana',
    defaultCurrency: 'GHS',
    supportedCurrencies: ['GHS'],
    bankRail: 'GHIPSS',
    accountPlaceholder: '9040008123456',
    codeLabel: 'Branch Code (optional)',
    codePlaceholder: '190101',
    codeRequired: false,
    defaultNickname: 'Stanbic Everyday',
    helperText: 'Instant Ghana bank linking via GHIPSS.',
  },
  {
    id: 'bank_chase_us',
    methodType: 'BANK_ACCOUNT',
    name: 'Chase Bank (ACH)',
    defaultCurrency: 'USD',
    supportedCurrencies: ['USD'],
    bankRail: 'US_ACH',
    accountPlaceholder: '0004829104421',
    codeLabel: 'Routing Number',
    codePlaceholder: '021000021',
    codeRequired: true,
    defaultNickname: 'Chase Checking',
    helperText: 'Requires 9-digit US ABA routing number and account number.',
  },
  {
    id: 'bank_bofa_us',
    methodType: 'BANK_ACCOUNT',
    name: 'Bank of America (ACH)',
    defaultCurrency: 'USD',
    supportedCurrencies: ['USD'],
    bankRail: 'US_ACH',
    accountPlaceholder: '0038192041190',
    codeLabel: 'Routing Number',
    codePlaceholder: '026009593',
    codeRequired: true,
    defaultNickname: 'BofA Checking',
    helperText: 'Requires 9-digit US ABA routing number and account number.',
  },
  {
    id: 'bank_barclays_uk',
    methodType: 'BANK_ACCOUNT',
    name: 'Barclays UK (FPS)',
    defaultCurrency: 'GBP',
    supportedCurrencies: ['GBP'],
    bankRail: 'UK_FPS',
    accountPlaceholder: '40812944',
    codeLabel: 'UK Sort Code',
    codePlaceholder: '20-45-18',
    codeRequired: true,
    defaultNickname: 'Barclays Current',
    helperText: 'UK Faster Payments requires 6-digit sort code and 8-digit account number.',
  },
  {
    id: 'bank_revolut_eu',
    methodType: 'BANK_ACCOUNT',
    name: 'Revolut EU (SEPA)',
    defaultCurrency: 'EUR',
    supportedCurrencies: ['EUR'],
    bankRail: 'EU_SEPA',
    accountPlaceholder: 'DE89 3704 0044 0532 0130 00',
    codeLabel: 'BIC / SWIFT (optional)',
    codePlaceholder: 'REVOLT21',
    codeRequired: false,
    defaultNickname: 'EUR SEPA Account',
    helperText: 'Enter your European IBAN for SEPA transfers.',
  },
  {
    id: 'bank_custom',
    methodType: 'BANK_ACCOUNT',
    name: 'Other Bank',
    defaultCurrency: 'GHS',
    supportedCurrencies: ['GHS', 'USD', 'EUR', 'GBP'],
    bankRail: 'CUSTOM_BANK',
    accountPlaceholder: 'Account number or IBAN',
    codeLabel: 'Routing / SWIFT (optional)',
    codePlaceholder: 'SWIFT or Routing #',
    codeRequired: false,
    defaultNickname: 'Linked Bank Account',
    helperText: 'Link any domestic or international bank account.',
  },

  // DEBIT / CREDIT CARDS
  {
    id: 'card_visa',
    methodType: 'TOKENIZED_CARD',
    name: 'Visa',
    defaultCurrency: 'USD',
    supportedCurrencies: ['USD', 'GHS', 'EUR', 'GBP'],
    accountPlaceholder: '4242 4242 4242 4242',
    defaultNickname: 'Visa Debit Card',
    helperText: 'Tokenized via 3-D Secure. Full card number and CVV are never stored.',
  },
  {
    id: 'card_mastercard',
    methodType: 'TOKENIZED_CARD',
    name: 'Mastercard',
    defaultCurrency: 'GHS',
    supportedCurrencies: ['GHS', 'USD', 'EUR', 'GBP'],
    accountPlaceholder: '5555 4444 3333 1111',
    defaultNickname: 'Mastercard Everyday',
    helperText: 'Tokenized via 3-D Secure. Full card number and CVV are never stored.',
  },
  {
    id: 'card_amex',
    methodType: 'TOKENIZED_CARD',
    name: 'American Express',
    defaultCurrency: 'USD',
    supportedCurrencies: ['USD', 'EUR', 'GBP'],
    accountPlaceholder: '3782 822463 00005',
    defaultNickname: 'Amex Rewards Card',
    helperText: 'Tokenized via SafeKey. Full card number and security code are never stored.',
  },
  {
    id: 'card_verve',
    methodType: 'TOKENIZED_CARD',
    name: 'Verve',
    defaultCurrency: 'NGN',
    supportedCurrencies: ['NGN', 'GHS'],
    accountPlaceholder: '5060 9900 1234 5678',
    defaultNickname: 'Verve Card',
    helperText: 'Tokenized card linking. Full card number and CVV are never stored.',
  },

  // MOBILE MONEY WALLETS
  {
    id: 'momo_mtn_gh',
    methodType: 'MOBILE_MONEY',
    name: 'MTN Mobile Money',
    defaultCurrency: 'GHS',
    supportedCurrencies: ['GHS'],
    dialPrefix: '+233',
    phonePlaceholder: '024 891 4402',
    defaultNickname: 'MTN MoMo Wallet',
    helperText: 'Enter your registered Ghana MTN Mobile Money number.',
  },
  {
    id: 'momo_telecel_gh',
    methodType: 'MOBILE_MONEY',
    name: 'Telecel Cash',
    defaultCurrency: 'GHS',
    supportedCurrencies: ['GHS'],
    dialPrefix: '+233',
    phonePlaceholder: '020 554 1190',
    defaultNickname: 'Telecel Cash Wallet',
    helperText: 'Enter your registered Ghana Telecel Cash number.',
  },
  {
    id: 'momo_at_gh',
    methodType: 'MOBILE_MONEY',
    name: 'AT Money',
    defaultCurrency: 'GHS',
    supportedCurrencies: ['GHS'],
    dialPrefix: '+233',
    phonePlaceholder: '027 412 8830',
    defaultNickname: 'AT Money Wallet',
    helperText: 'Enter your registered Ghana AT Money number.',
  },
  {
    id: 'momo_mpesa_ke',
    methodType: 'MOBILE_MONEY',
    name: 'M-Pesa Kenya',
    defaultCurrency: 'KES',
    supportedCurrencies: ['KES'],
    dialPrefix: '+254',
    phonePlaceholder: '0712 345 678',
    defaultNickname: 'M-Pesa Wallet',
    helperText: 'Enter your registered Safaricom M-Pesa phone number.',
  },
  {
    id: 'momo_opay_ng',
    methodType: 'MOBILE_MONEY',
    name: 'OPay Nigeria',
    defaultCurrency: 'NGN',
    supportedCurrencies: ['NGN'],
    dialPrefix: '+234',
    phonePlaceholder: '0803 456 7890',
    defaultNickname: 'OPay Wallet',
    helperText: 'Enter your registered OPay mobile wallet number.',
  },
];

export function getProvidersForType(methodType: PaymentMethodType): PaymentProviderConfig[] {
  return PAYMENT_PROVIDERS.filter((p) => p.methodType === methodType);
}

export function findPaymentProvider(
  providerIdOrName?: string,
  methodType?: PaymentMethodType
): PaymentProviderConfig | undefined {
  if (!providerIdOrName) return undefined;
  const q = providerIdOrName.trim().toLowerCase();
  return PAYMENT_PROVIDERS.find(
    (p) =>
      (!methodType || p.methodType === methodType) &&
      (p.id.toLowerCase() === q || p.name.toLowerCase() === q)
  );
}

export function extractLast4Digits(rawValue: string): string {
  const digits = rawValue.replace(/[^0-9]/g, '');
  if (digits.length >= 4) return digits.slice(-4);
  return digits;
}

export function isValidCardExpiry(expiry: string): boolean {
  const cleaned = expiry.replace(/\s+/g, '');
  const match = cleaned.match(/^(0[1-9]|1[0-2])\/(\d{2})$/);
  return Boolean(match);
}

/**
 * Generates an accurate, provider-specific masked identifier so only the last 4 digits
 * and safe metadata (never full PAN, CVV, or full account number) are persisted or shown.
 */
export function formatMaskedPaymentIdentifier(params: {
  methodType: PaymentMethodType;
  provider: string;
  providerId?: string;
  identifierLast4: string;
  currency: CurrencyCode;
  expiry?: string;
  dialPrefix?: string;
  bankRail?: string;
}): string {
  const cleanLast4 = extractLast4Digits(params.identifierLast4) || '0000';
  const matched =
    findPaymentProvider(params.providerId, params.methodType) ||
    findPaymentProvider(params.provider, params.methodType);

  if (params.methodType === 'MOBILE_MONEY') {
    const cleanDial =
      typeof params.dialPrefix === 'string' && /^\+[0-9]{1,4}$/.test(params.dialPrefix.trim())
        ? params.dialPrefix.trim()
        : undefined;
    const prefix =
      cleanDial ||
      matched?.dialPrefix ||
      (params.currency === 'KES' ? '+254' : params.currency === 'NGN' ? '+234' : '+233');
    return `${prefix} ••• ••• ${cleanLast4}`;
  }

  if (params.methodType === 'BANK_ACCOUNT') {
    const rail =
      params.bankRail ||
      matched?.bankRail ||
      (params.currency === 'USD'
        ? 'US_ACH'
        : params.currency === 'GBP'
        ? 'UK_FPS'
        : params.currency === 'EUR'
        ? 'EU_SEPA'
        : 'GHIPSS');

    switch (rail) {
      case 'US_ACH':
        return `ACH •••• ${cleanLast4}`;
      case 'UK_FPS':
        return `FPS •••• ${cleanLast4}`;
      case 'EU_SEPA':
        return `SEPA •••• ${cleanLast4}`;
      case 'GHIPSS':
      case 'GH':
        return `GHIPSS •••• ${cleanLast4}`;
      default:
        return /^[A-Z]{2}$/.test(String(rail))
          ? `${rail} BANK •••• ${cleanLast4}`
          : `BANK •••• ${cleanLast4}`;
    }
  }

  // TOKENIZED_CARD
  const network = matched?.name || params.provider.trim() || 'Card';
  const cleanExpiry = params.expiry?.replace(/\s+/g, '');
  const expirySuffix = cleanExpiry && isValidCardExpiry(cleanExpiry) ? ` · Exp ${cleanExpiry}` : '';
  return `${network} •••• ${cleanLast4}${expirySuffix}`;
}
