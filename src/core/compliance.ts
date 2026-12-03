// LOOMA PAY — Transaction State Machine, Country Registry, RBAC Permissions & Webhook HMAC Engine

import crypto from 'crypto';
import { CurrencyCode } from './money';

// ============================================================================
// 1. TRANSACTION STATE MACHINE (Section 9)
// ============================================================================

export type TransactionType =
  | 'TRANSFER'
  | 'DEPOSIT'
  | 'WITHDRAWAL'
  | 'PAYMENT'
  | 'REFUND'
  | 'PAYOUT'
  | 'CREATOR_EARNING'
  | 'SUBSCRIPTION_PAYMENT'
  | 'FEE'
  | 'FX_CONVERSION'
  | 'REVERSAL';

export type TransactionStatus =
  | 'CREATED'
  | 'PENDING'
  | 'REQUIRES_ACTION'
  | 'AUTHORIZED'
  | 'PROCESSING'
  | 'SUCCEEDED'
  | 'FAILED'
  | 'CANCELLED'
  | 'EXPIRED'
  | 'REVERSED'
  | 'REFUNDED';

const ALLOWED_STATUS_TRANSITIONS: Record<TransactionStatus, TransactionStatus[]> = {
  CREATED: ['PENDING', 'REQUIRES_ACTION', 'AUTHORIZED', 'PROCESSING', 'CANCELLED', 'FAILED'],
  PENDING: ['REQUIRES_ACTION', 'AUTHORIZED', 'PROCESSING', 'SUCCEEDED', 'FAILED', 'CANCELLED', 'EXPIRED'],
  REQUIRES_ACTION: ['AUTHORIZED', 'PROCESSING', 'CANCELLED', 'EXPIRED', 'FAILED'],
  AUTHORIZED: ['PROCESSING', 'SUCCEEDED', 'CANCELLED', 'FAILED'],
  PROCESSING: ['SUCCEEDED', 'FAILED'],
  SUCCEEDED: ['REVERSED', 'REFUNDED'],
  FAILED: [],
  CANCELLED: [],
  EXPIRED: [],
  REVERSED: [],
  REFUNDED: [],
};

export function canTransitionTransactionStatus(
  current: TransactionStatus,
  next: TransactionStatus
): boolean {
  return ALLOWED_STATUS_TRANSITIONS[current]?.includes(next) ?? false;
}

export function assertTransactionTransition(
  current: TransactionStatus,
  next: TransactionStatus
): void {
  if (!canTransitionTransactionStatus(current, next)) {
    throw new Error(`Invalid transaction state transition from ${current} to ${next}`);
  }
}

// ============================================================================
// 2. COUNTRY & CURRENCY REGISTRY (Section 19)
// ============================================================================

export interface CountryMarketConfig {
  countryCode: string;
  countryName: string;
  launchStatus: 'ACTIVE_LAUNCH_MARKET' | 'CORRIDOR_BETA' | 'UNSUPPORTED_DISABLED';
  supportedCurrencies: CurrencyCode[];
  defaultCurrency: CurrencyCode;
  permittedProducts: string[];
  availablePaymentMethods: string[];
  kycRequirements: string[];
  singleTxLimitMinor: bigint;
  dailyLimitMinor: bigint;
  paymentPartners: {
    code: string;
    name: string;
    integrationStatus: 'SIMULATED_SANDBOX' | 'WAITING_PARTNER_CREDENTIALS' | 'WAITING_REGULATORY_APPROVAL';
  }[];
  operatingEntity: string;
  regulatoryConfiguration: string;
  supportedPayoutDestinations: string[];
}

export const COUNTRY_REGISTRY: Record<string, CountryMarketConfig> = {
  GH: {
    countryCode: 'GH',
    countryName: 'Ghana',
    launchStatus: 'ACTIVE_LAUNCH_MARKET',
    supportedCurrencies: ['GHS', 'USD'],
    defaultCurrency: 'GHS',
    permittedProducts: [
      'PERSONAL_WALLET',
      'BUSINESS_COLLECTIONS',
      'LOOMA_CHECKOUT',
      'CREATOR_MONETIZATION',
      'DOMESTIC_TRANSFERS',
    ],
    availablePaymentMethods: ['MTN_MOMO_GH', 'TELECEL_CASH_GH', 'AT_MONEY_GH', 'GHIPSS_BANK', 'CARD_3DS'],
    kycRequirements: ['Ghana Card (NIA)', 'Tax Identification Number (TIN)', 'Proof of Address'],
    singleTxLimitMinor: 5000000n, // GH₵ 50,000.00
    dailyLimitMinor: 20000000n, // GH₵ 200,000.00
    paymentPartners: [
      { code: 'LOOMA_SANDBOX_SIM', name: 'Looma Sandbox Simulator', integrationStatus: 'SIMULATED_SANDBOX' },
      { code: 'PAYSTACK_GH', name: 'Paystack Ghana', integrationStatus: 'WAITING_PARTNER_CREDENTIALS' },
      { code: 'FLUTTERWAVE_GH', name: 'Flutterwave Ghana', integrationStatus: 'WAITING_PARTNER_CREDENTIALS' },
      { code: 'PARTNER_BANK_GH', name: 'Ghana Licensed Settlement Bank', integrationStatus: 'WAITING_REGULATORY_APPROVAL' },
    ],
    operatingEntity: 'Looma Financial Technologies Ghana Ltd (Sandbox Operating Structure)',
    regulatoryConfiguration:
      'Customer funds safeguarded via licensed partner bank settlement accounts; simulated mode enforced until Bank of Ghana DEMI/PSP authorization.',
    supportedPayoutDestinations: ['GH_BANK_Ghipss', 'MTN_MOMO_GH', 'TELECEL_CASH_GH'],
  },
  NG: {
    countryCode: 'NG',
    countryName: 'Nigeria',
    launchStatus: 'UNSUPPORTED_DISABLED',
    supportedCurrencies: ['NGN', 'USD'],
    defaultCurrency: 'NGN',
    permittedProducts: [],
    availablePaymentMethods: ['NIP_BANK_TRANSFER', 'CARD'],
    kycRequirements: ['BVN', 'NIN', 'CAC Registration'],
    singleTxLimitMinor: 0n,
    dailyLimitMinor: 0n,
    paymentPartners: [
      { code: 'PAYSTACK_NG', name: 'Paystack Nigeria', integrationStatus: 'WAITING_REGULATORY_APPROVAL' },
    ],
    operatingEntity: 'Pending Nigeria Operating Entity Incorporation',
    regulatoryConfiguration: 'Market disabled pending CBN licensing & local settlement partnership.',
    supportedPayoutDestinations: [],
  },
  KE: {
    countryCode: 'KE',
    countryName: 'Kenya',
    launchStatus: 'UNSUPPORTED_DISABLED',
    supportedCurrencies: ['KES', 'USD'],
    defaultCurrency: 'KES',
    permittedProducts: [],
    availablePaymentMethods: ['MPESA_KE'],
    kycRequirements: ['National ID', 'KRA PIN'],
    singleTxLimitMinor: 0n,
    dailyLimitMinor: 0n,
    paymentPartners: [
      { code: 'SAF_MPESA_KE', name: 'Safaricom M-Pesa', integrationStatus: 'WAITING_REGULATORY_APPROVAL' },
    ],
    operatingEntity: 'Pending Kenya Entity Incorporation',
    regulatoryConfiguration: 'Market disabled pending CBK PSP authorization.',
    supportedPayoutDestinations: [],
  },
  GB: {
    countryCode: 'GB',
    countryName: 'United Kingdom',
    launchStatus: 'UNSUPPORTED_DISABLED',
    supportedCurrencies: ['GBP', 'EUR', 'USD'],
    defaultCurrency: 'GBP',
    permittedProducts: [],
    availablePaymentMethods: ['FASTER_PAYMENTS', 'OPEN_BANKING'],
    kycRequirements: ['UK Passport / Driving Licence', 'Companies House Registration'],
    singleTxLimitMinor: 0n,
    dailyLimitMinor: 0n,
    paymentPartners: [],
    operatingEntity: 'Pending FCA EMD Agent / EMI Partnership',
    regulatoryConfiguration: 'Market disabled pending FCA regulatory approval.',
    supportedPayoutDestinations: [],
  },
};

export function assertMarketEnabled(countryCode: string): CountryMarketConfig {
  const config = COUNTRY_REGISTRY[countryCode];
  if (!config) {
    throw new Error(`Country code "${countryCode}" is not registered in the Looma Country Engine.`);
  }
  if (config.launchStatus !== 'ACTIVE_LAUNCH_MARKET') {
    throw new Error(
      `Market ${config.countryName} (${countryCode}) is currently ${config.launchStatus}: ${config.regulatoryConfiguration}`
    );
  }
  return config;
}

// ============================================================================
// 3. ROLE-BASED ACCESS CONTROL & SEPARATION OF DUTIES (Section 5E, 6, 18)
// ============================================================================

export type BusinessRole = 'OWNER' | 'ADMIN' | 'FINANCE_STAFF' | 'VIEWER';
export type AdminRole =
  | 'NONE'
  | 'STAFF'
  | 'ADMIN_OPS'
  | 'ADMIN_FINANCE'
  | 'ADMIN_COMPLIANCE'
  | 'SUPER_AUDITOR';

export type PermissionAction =
  | 'business:read'
  | 'business:initiate_payout'
  | 'business:approve_payout'
  | 'business:issue_refund'
  | 'business:manage_team'
  | 'business:change_payout_destination'
  | 'admin:view_ledger'
  | 'admin:reconcile_settlement'
  | 'admin:review_kyc'
  | 'admin:manage_risk_cases'
  | 'admin:edit_posted_balance'; // Strictly forbidden for all roles (Rule #9)

export const BUSINESS_ROLE_PERMISSIONS: Record<BusinessRole, PermissionAction[]> = {
  OWNER: [
    'business:read',
    'business:initiate_payout',
    'business:approve_payout',
    'business:issue_refund',
    'business:manage_team',
    'business:change_payout_destination',
  ],
  ADMIN: [
    'business:read',
    'business:initiate_payout',
    'business:approve_payout',
    'business:issue_refund',
    'business:manage_team',
  ],
  FINANCE_STAFF: ['business:read', 'business:initiate_payout', 'business:issue_refund'],
  VIEWER: ['business:read'],
};

export const ADMIN_ROLE_PERMISSIONS: Record<AdminRole, PermissionAction[]> = {
  NONE: [],
  STAFF: ['admin:view_ledger', 'admin:reconcile_settlement', 'admin:review_kyc', 'admin:manage_risk_cases'],
  ADMIN_OPS: ['admin:view_ledger'],
  ADMIN_FINANCE: ['admin:view_ledger', 'admin:reconcile_settlement'],
  ADMIN_COMPLIANCE: ['admin:view_ledger', 'admin:review_kyc', 'admin:manage_risk_cases'],
  SUPER_AUDITOR: ['admin:view_ledger', 'admin:reconcile_settlement', 'admin:review_kyc', 'admin:manage_risk_cases'],
};

export function formatAdminRoleLabel(role: string): string {
  switch (role) {
    case 'STAFF':
      return 'Staff';
    case 'SUPER_AUDITOR':
      return 'Super Auditor';
    case 'ADMIN_FINANCE':
      return 'Finance Admin';
    case 'ADMIN_COMPLIANCE':
      return 'Compliance Admin';
    case 'ADMIN_OPS':
      return 'Operations Admin';
    case 'NONE':
      return 'None';
    default:
      return role;
  }
}

export function hydrateAccessPolicies(
  rows: { roleCode: string; domain: string; permissions: PermissionAction[] }[]
): void {
  for (const row of rows) {
    const cleanPerms = (Array.isArray(row.permissions) ? row.permissions : []).filter(
      (p) => p !== 'admin:edit_posted_balance'
    );
    if (row.domain === 'BUSINESS' && row.roleCode in BUSINESS_ROLE_PERMISSIONS) {
      BUSINESS_ROLE_PERMISSIONS[row.roleCode as BusinessRole] = cleanPerms;
    } else if (
      (row.domain === 'ADMIN' || row.domain.startsWith('ADMIN_')) &&
      row.roleCode in ADMIN_ROLE_PERMISSIONS
    ) {
      ADMIN_ROLE_PERMISSIONS[row.roleCode as AdminRole] = cleanPerms;
    }
  }
}

export function hasBusinessPermission(role: BusinessRole, action: PermissionAction): boolean {
  if (action === 'admin:edit_posted_balance') return false;
  return BUSINESS_ROLE_PERMISSIONS[role]?.includes(action) ?? false;
}

export function hasAdminPermission(role: AdminRole, action: PermissionAction): boolean {
  // Rule #9: No administrator is ever permitted to directly edit a posted financial balance
  if (action === 'admin:edit_posted_balance') return false;
  return ADMIN_ROLE_PERMISSIONS[role]?.includes(action) ?? false;
}

// ============================================================================
// 4. WEBHOOK HMAC SIGNING & REPLAY PROTECTION (Section 17)
// ============================================================================

const REPLAY_TOLERANCE_SECONDS = 300; // 5 minutes

export function signWebhookPayload(params: {
  payloadJson: string;
  secret: string;
  timestampSeconds: number;
}): string {
  const signedContent = `${params.timestampSeconds}.${params.payloadJson}`;
  const hmac = crypto.createHmac('sha256', params.secret).update(signedContent).digest('hex');
  return `t=${params.timestampSeconds},v1=${hmac}`;
}

export function verifyWebhookSignature(params: {
  payloadJson: string;
  signatureHeader: string;
  secret: string;
  nowSeconds?: number;
  seenEventIds?: Set<string>;
  eventId?: string;
}): { valid: boolean; reason?: string } {
  const now = params.nowSeconds ?? Math.floor(Date.now() / 1000);
  const parts = params.signatureHeader.split(',');
  const tPart = parts.find((p) => p.startsWith('t='));
  const v1Part = parts.find((p) => p.startsWith('v1='));

  if (!tPart || !v1Part) {
    return { valid: false, reason: 'Malformed signature header' };
  }

  const timestamp = Number(tPart.slice(2));
  const providedHmac = v1Part.slice(3);

  if (!Number.isInteger(timestamp) || Math.abs(now - timestamp) > REPLAY_TOLERANCE_SECONDS) {
    return { valid: false, reason: 'Webhook timestamp outside replay tolerance window' };
  }

  if (params.eventId && params.seenEventIds) {
    if (params.seenEventIds.has(params.eventId)) {
      return { valid: false, reason: 'Duplicate webhook event ID detected (replay prevented)' };
    }
  }

  const expectedHeader = signWebhookPayload({
    payloadJson: params.payloadJson,
    secret: params.secret,
    timestampSeconds: timestamp,
  });
  const expectedHmac = expectedHeader.split(',v1=')[1];

  const a = Buffer.from(providedHmac, 'hex');
  const b = Buffer.from(expectedHmac, 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { valid: false, reason: 'HMAC signature verification failed' };
  }

  if (params.eventId && params.seenEventIds) {
    params.seenEventIds.add(params.eventId);
  }

  return { valid: true };
}
