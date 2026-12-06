// LOOMA PAY — Complete Platform Engine & Transactional Outbox Service
// Orchestrates Identity (Looma Auth OIDC Adapter), Financial Accounts, Double-Entry Ledger,
// Transaction Engine, Checkout Intents, Business & Creator Engines, Developer Webhooks, and Admin Compliance.

import crypto from 'crypto';
import {
  CurrencyCode,
  createMoney,
  formatMoney,
  calculateFeeMinor,
  isSupportedCurrency,
} from './money';
import { calculateTransferFeeQuote } from './transferFee';
import { formatMaskedPaymentIdentifier } from './paymentProviders';
import {
  maskDocumentIdentifier,
  validateKybSubmission,
  validateKycSubmission,
  type KybSubmissionInput,
} from '../utils/verification';
import {
  encryptSecret,
  decryptSecret,
  isEncryptedSecret,
  resolveSessionSigningSecret,
  isProductionEnv,
} from './crypto';
import {
  DoubleEntryLedgerEngine,
  JournalEntryRecord,
  AccountBalanceView,
  SerializedLedgerState,
} from './ledger';
import {
  CheckoutMode,
  CheckoutPricingSource,
  CheckoutLineItem,
  CartItemPricingInput,
  calculateCartPricingMinor,
  validateCustomerEnteredAmount,
} from './checkoutPricing';
import {
  TransactionType,
  TransactionStatus,
  COUNTRY_REGISTRY,
  type CountryMarketConfig,
  BusinessRole,
  AdminRole,
  PermissionAction,
  BUSINESS_ROLE_PERMISSIONS,
  ADMIN_ROLE_PERMISSIONS,
  formatAdminRoleLabel,
  hydrateAccessPolicies,
  hasBusinessPermission,
  hasAdminPermission,
  signWebhookPayload,
} from './compliance';
import {
  GatewayPaymentStatus,
  appendReferenceToCallbackUrl,
  assertSafeOutboundWebhookUrl,
  mapIntentStatusToGatewayStatus,
  sanitizeGatewayEmail,
  sanitizeGatewayMetadata,
  sanitizeGatewayReference,
  signRawWebhookBodyHmacSha256,
} from './gateway';
import {
  DEFAULT_CONNECT_SCOPES,
  OAUTH_CONNECT_SCOPES,
  OAuthConnectScope,
  buildOAuthCallbackUrl,
  formatConnectMerchantId,
  hashOpaqueSecret,
  parseAndValidateOAuthScopes,
  sanitizeOAuthRedirectUri,
  verifyOpaqueSecretHash,
  verifyPkceS256,
} from './connect';
import {
  CheckoutAddress,
  CheckoutCustomerFieldCode,
  CheckoutSource,
  CustomerIdentityRecord,
  validateAndNormalizeCheckoutHandoff,
} from './checkoutHandoff';
import {
  BUSINESS_ANNUAL_REVENUE_OPTIONS,
  BUSINESS_EMPLOYEE_COUNT_OPTIONS,
  BUSINESS_INDUSTRY_OPTIONS,
  BUSINESS_SOCIAL_PLATFORMS,
  BusinessAnnualRevenueOption,
  BusinessEmployeeCountOption,
  BusinessIndustryOption,
  BusinessOnboardingInput,
  BusinessSocialLink,
  validateAndNormalizeSocialLinks,
  validateAndNormalizeWebsiteUrl,
  validateBusinessOnboardingInput,
} from './businessOnboarding';

export {
  BUSINESS_ANNUAL_REVENUE_OPTIONS,
  BUSINESS_EMPLOYEE_COUNT_OPTIONS,
  BUSINESS_INDUSTRY_OPTIONS,
  BUSINESS_SOCIAL_PLATFORMS,
};
export type {
  BusinessAnnualRevenueOption,
  BusinessEmployeeCountOption,
  BusinessIndustryOption,
  BusinessSocialLink,
};

export interface OAuthConnectClientRecord {
  id: string;
  clientId: string;
  ownerBusinessId?: string;
  name: string;
  description: string;
  websiteUrl?: string;
  redirectUris: string[];
  allowedScopes: OAuthConnectScope[];
  isPlatformVerified: boolean;
  status: 'ACTIVE' | 'DISABLED' | 'REVOKED';
  createdAt: string;
  updatedAt: string;
}

export interface OAuthConnectConnectionRecord {
  id: string;
  clientId: string;
  clientName: string;
  clientWebsiteUrl?: string;
  businessId: string;
  businessName: string;
  loomaMerchantId: string;
  grantedScopes: OAuthConnectScope[];
  authorizedByUserId: string;
  authorizedByName: string;
  status: 'ACTIVE' | 'REVOKED';
  connectedAt: string;
  lastUsedAt?: string;
  revokedAt?: string;
}

interface StoredOAuthAuthorizationCode {
  codeHash: string;
  clientId: string;
  businessId: string;
  authorizedByUserId: string;
  authorizedByName: string;
  redirectUri: string;
  scopes: OAuthConnectScope[];
  codeChallenge?: string;
  codeChallengeMethod?: 'S256';
  expiresAtMs: number;
  used: boolean;
  connectionId?: string;
}

interface StoredOAuthTokenRecord {
  id: string;
  connectionId: string;
  clientId: string;
  businessId: string;
  loomaMerchantId: string;
  scopes: OAuthConnectScope[];
  accessTokenHash: string;
  refreshTokenHash: string;
  accessTokenExpiresAtMs: number;
  refreshTokenExpiresAtMs: number;
  revoked: boolean;
  createdAt: string;
}

export type AccountCategory = 'PERSONAL' | 'BUSINESS';
export type CheckoutPaymentRail = 'MTN_MOMO_GH' | 'TELECEL_CASH_GH' | 'CARD_3DS' | 'LOOMA_WALLET';
export const ALL_CHECKOUT_PAYMENT_RAILS: readonly CheckoutPaymentRail[] = [
  'MTN_MOMO_GH',
  'TELECEL_CASH_GH',
  'CARD_3DS',
  'LOOMA_WALLET',
];

export type CheckoutCustomerField =
  | 'FULL_NAME'
  | 'EMAIL'
  | 'PHONE'
  | 'DELIVERY_ADDRESS'
  | 'BILLING_ADDRESS'
  | 'COMPANY_TAX_ID'
  | 'ORDER_NOTE';
export const ALL_CHECKOUT_CUSTOMER_FIELDS: readonly CheckoutCustomerField[] = [
  'FULL_NAME',
  'EMAIL',
  'PHONE',
  'DELIVERY_ADDRESS',
  'BILLING_ADDRESS',
  'COMPANY_TAX_ID',
  'ORDER_NOTE',
];
export const DEFAULT_CHECKOUT_CUSTOMER_FIELDS: readonly CheckoutCustomerField[] = ['FULL_NAME', 'EMAIL'];
export type MobileCheckoutLayout = '3in1' | '2in1';

const SAFE_DATA_IMAGE_URL_RE = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;
const MAX_LOGO_DATA_URL_LENGTH = 360_000;

export function sanitizeCustomLogoUrl(raw?: string | null): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('data:')) {
    if (trimmed.length > MAX_LOGO_DATA_URL_LENGTH) {
      throw new Error('Custom logo upload exceeds the 250KB size limit.');
    }
    if (!SAFE_DATA_IMAGE_URL_RE.test(trimmed)) {
      throw new Error('Custom logo uploads must be PNG, JPEG, WebP, or GIF images.');
    }
    return trimmed;
  }
  if (/^\/[A-Za-z0-9._/-]+\.(svg|png|jpe?g|webp|gif)$/i.test(trimmed) && !trimmed.includes('..')) {
    return trimmed;
  }
  if (/[\s\u0000-\u001F]/.test(trimmed) || trimmed.length > 512) {
    throw new Error('Custom logo URL must be a valid https:// URL (max 512 characters).');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Custom logo must be a valid https:// image URL or uploaded PNG/JPEG/WebP image.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('Custom logo URLs must use https://.');
  }
  return parsed.toString();
}

export function sanitizePoweredByLabel(raw?: string | null): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw.trim().slice(0, 60);
  return cleaned || undefined;
}

export function sanitizeContactPhone(raw?: string | null): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw.trim().slice(0, 40);
  if (!cleaned) return undefined;
  if (!/^[+\d][\d\s().-]{5,39}$/.test(cleaned)) {
    throw new Error('Enter a valid support phone or mobile number.');
  }
  return cleaned;
}

export function sanitizeContactEmail(raw?: string | null): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw.trim().toLowerCase().slice(0, 120);
  if (!cleaned) return undefined;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)) {
    throw new Error('Enter a valid support contact email address.');
  }
  return cleaned;
}

export function sanitizeRedirectUrl(raw?: string | null, label = 'Return URL'): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (/[\s\u0000-\u001F]/.test(trimmed) || trimmed.length > 512) {
    throw new Error(`${label} must be a valid https:// URL (max 512 characters).`);
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`${label} must be a valid https:// URL.`);
  }
  const isLocalHttp =
    parsed.protocol === 'http:' && (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
  if (parsed.protocol !== 'https:' && !isLocalHttp) {
    throw new Error(`${label} must use https:// (or http://localhost for local testing).`);
  }
  return parsed.toString();
}

export interface PayUser {
  id: string;
  loomaAuthId: string;
  email: string;
  fullName: string;
  phone: string;
  countryCode: string;
  accountType: AccountCategory;
  mfaEnabled: boolean;
  passkeyRegistered: boolean;
  socialVerifiedBadge: boolean; // Rule: Social verification badge NEVER counts as financial KYC
  adminRole: AdminRole;
  status: 'PENDING' | 'ACTIVE' | 'RESTRICTED' | 'SUSPENDED' | 'CLOSED';
  createdAt: string;
}

export interface FinancialProfile {
  id: string;
  userId: string;
  kycTier: 'TIER_0' | 'TIER_1' | 'TIER_2' | 'TIER_3';
  kycStatus: 'UNVERIFIED' | 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED' | 'EXPIRED';
  riskRating: 'LOW' | 'MEDIUM' | 'HIGH' | 'PROHIBITED';
  pepStatus: boolean;
  sanctionsClear: boolean;
  defaultCurrency: CurrencyCode;
  jurisdiction: string;
  updatedAt: string;
}

export type AccountType = 'PERSONAL' | 'BUSINESS' | 'CREATOR' | 'MERCHANT' | 'PLATFORM' | 'SETTLEMENT';
export type AccountState = 'PENDING' | 'ACTIVE' | 'RESTRICTED' | 'SUSPENDED' | 'CLOSED';

export interface FinancialAccount {
  id: string;
  ownerType: 'USER' | 'BUSINESS' | 'CREATOR' | 'PLATFORM';
  ownerId: string;
  accountType: AccountType;
  currency: CurrencyCode;
  status: AccountState;
  jurisdiction: string;
  complianceStatus: 'PENDING_KYC' | 'COMPLIANT' | 'HOLD_IMPOSED' | 'FROZEN';
  label: string;
  ledgerAccountId: string;
  defaultCheckoutId?: string;
  singleTxLimitMinor: string;
  dailyLimitMinor: string;
  createdAt: string;
}

export interface FinancialAccountWithBalance extends FinancialAccount {
  balance: {
    postedMinor: string;
    pendingHoldsMinor: string;
    reservedMinor: string;
    availableMinor: string;
    formattedAvailable: string;
    formattedPosted: string;
    formattedPending: string;
    formattedReserved: string;
    ledgerCode: string;
  };
}

export interface TransactionRecord {
  id: string;
  reference: string;
  idempotencyKey: string;
  transactionType: TransactionType;
  status: TransactionStatus;
  currency: CurrencyCode;
  amountMinor: string;
  feeMinor: string;
  netAmountMinor: string;
  formattedAmount: string;
  formattedFee: string;
  formattedNet: string;
  sourceAccountId?: string;
  sourceAccountLabel?: string;
  destinationAccountId?: string;
  destinationAccountLabel?: string;
  authorizationStatus: 'AUTHORIZED' | 'REQUIRES_MFA' | 'DECLINED';
  ledgerPostingStatus: 'UNPOSTED' | 'POSTED' | 'REVERSED';
  settlementStatus: 'INTERNAL_N_A' | 'UNSETTLED' | 'SIMULATED_ONLY' | 'SETTLED_PARTNER';
  reconciliationStatus: 'UNRECONCILED' | 'MATCHED' | 'DISCREPANCY';
  journalEntryId?: string;
  journalEntryNumber?: string;
  isSimulated: boolean;
  description: string;
  channel: string;
  checkoutSource?: CheckoutSource;
  customerIdentity?: CustomerIdentityRecord;
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  metadata: Record<string, string>;
  createdBy: string;
  createdAt: string;
  postedAt?: string;
}

export interface BusinessProfile {
  id: string;
  ownerUserId?: string;
  legalEntityName: string;
  registrationNumber: string;
  tin: string;
  displayName: string;
  industry?: BusinessIndustryOption;
  annualRevenue?: BusinessAnnualRevenueOption;
  employeeCount?: BusinessEmployeeCountOption;
  websiteUrl?: string;
  socialLinks?: BusinessSocialLink[];
  checkoutBrandName?: string;
  paymentLinkBrandName?: string;
  checkoutIcon?: string;
  checkoutAccentColor?: string;
  customLogoUrl?: string;
  showPoweredBy?: boolean;
  poweredByLabel?: string;
  contactPhone?: string;
  contactEmail?: string;
  billingAddress?: string;
  defaultSuccessUrl?: string;
  defaultCancelUrl?: string;
  defaultExpiresInMinutes?: number;
  supportedPaymentMethods?: CheckoutPaymentRail[];
  checkoutCustomerFields?: CheckoutCustomerField[];
  mobileCheckoutLayout?: MobileCheckoutLayout;
  defaultCheckoutProductId?: string;
  mcc: string;
  countryCode: string;
  defaultCurrency: CurrencyCode;
  kybStatus: 'UNVERIFIED' | 'PENDING' | 'APPROVED' | 'REJECTED';
  status: AccountState;
  dualApprovalThresholdMinor: string;
  payoutDestinationVerified: boolean;
  payoutDestinationBank: string;
  payoutDestinationAccountMasked: string;
  members: {
    id: string;
    userId: string;
    fullName: string;
    email: string;
    role: BusinessRole;
    status: 'ACTIVE' | 'INVITED';
  }[];
  createdAt: string;
}

export interface MerchantOrderRecord {
  id: string;
  merchantBusinessId: string;
  orderReference: string;
  currency: CurrencyCode;
  subtotalMinor: string;
  taxMinor: string;
  discountMinor: string;
  feeMinor: string;
  totalMinor: string;
  formattedTotal: string;
  lineItems: CheckoutLineItem[];
  description: string;
  customerName?: string;
  customerEmail?: string;
  status: 'OPEN' | 'PAID' | 'CANCELLED';
  createdAt: string;
}

export interface ShoppingCartRecord {
  id: string;
  merchantBusinessId: string;
  label: string;
  currency: CurrencyCode;
  subtotalMinor: string;
  taxMinor: string;
  taxRateBps: number;
  discountMinor: string;
  feeMinor: string;
  totalMinor: string;
  formattedTotal: string;
  lineItems: CheckoutLineItem[];
  customerName?: string;
  customerEmail?: string;
  status: 'ACTIVE' | 'CHECKED_OUT';
  createdAt: string;
}

export interface PaymentIntentRecord {
  id: string;
  ownerType: 'BUSINESS' | 'PERSONAL';
  ownerId: string;
  merchantBusinessId: string;
  merchantName: string;
  merchantAccountId: string;
  accountLabel?: string;
  checkoutMode: CheckoutMode;
  pricingSource: CheckoutPricingSource;
  orderId?: string;
  cartId?: string;
  productId?: string;
  orderReference: string;
  transactionReference: string;
  linkedInvoiceNumber?: string;
  generatedInvoiceNumber?: string;
  currency: CurrencyCode;
  amountMinor: string | null;
  formattedAmount: string;
  minAmountMinor?: string;
  maxAmountMinor?: string;
  subtotalMinor?: string;
  taxMinor?: string;
  discountMinor?: string;
  shippingMinor?: string;
  feeMinor?: string;
  lineItems?: CheckoutLineItem[];
  description: string;
  status:
    | 'CREATED'
    | 'REQUIRES_ACTION'
    | 'PROCESSING'
    | 'AUTHORIZED'
    | 'SUCCEEDED'
    | 'FAILED'
    | 'CANCELLED'
    | 'EXPIRED'
    | 'REVERSED';
  authorizedAt?: string;
  capturedMinor?: string;
  refundedMinor?: string;
  providerId?: string;
  providerTransactionId?: string;
  providerEvidence?: Record<string, unknown>[];
  isAccountDefault: boolean;
  deletable: boolean;
  paymentsCount: number;
  customBrandName?: string;
  brandIcon?: string;
  brandAccentColor?: string;
  customLogoUrl?: string;
  showPoweredBy?: boolean;
  poweredByLabel?: string;
  contactPhone?: string;
  contactEmail?: string;
  customerEmail?: string;
  customerName?: string;
  customerPhone?: string;
  shippingAddress?: CheckoutAddress;
  billingAddress?: CheckoutAddress;
  note?: string;
  companyTaxId?: string;
  checkoutSource?: CheckoutSource;
  skipCustomerForm?: boolean;
  checkoutCustomerFields?: CheckoutCustomerField[];
  customerIdentity?: CustomerIdentityRecord;
  selectedProvider?: string;
  paymentMethod?: string;
  transactionId?: string;
  gatewayReference?: string;
  callbackUrl?: string;
  metadata?: Record<string, unknown>;
  paidAt?: string;
  refundedAt?: string;
  refundTransactionId?: string;
  successUrl?: string;
  cancelUrl?: string;
  isSimulated: boolean;
  expiresAt: string;
  createdAt: string;
}

export interface PaymentLinkRecord {
  id: string;
  ownerType: 'PERSONAL' | 'BUSINESS';
  ownerId: string;
  ownerName: string;
  customBrandName?: string;
  brandIcon?: string;
  brandAccentColor?: string;
  customLogoUrl?: string;
  showPoweredBy?: boolean;
  poweredByLabel?: string;
  contactPhone?: string;
  contactEmail?: string;
  destinationAccountId: string;
  title: string;
  description: string;
  currency: CurrencyCode;
  amountMinor: string;
  formattedAmount: string;
  urlSlug: string;
  active: boolean;
  collectionsCount: number;
  createdAt: string;
}

export interface PayoutRecord {
  id: string;
  businessId?: string;
  creatorId?: string;
  sourceAccountId: string;
  transactionId?: string;
  destinationType: 'BANK_ACCOUNT' | 'MOBILE_MONEY';
  destinationProvider: string;
  destinationAccountMasked: string;
  destinationName: string;
  currency: CurrencyCode;
  amountMinor: string;
  feeMinor: string;
  formattedAmount: string;
  requiresDualApproval: boolean;
  approvalStatus: 'AUTO_APPROVED' | 'AWAITING_SECOND_APPROVER' | 'APPROVED' | 'REJECTED';
  initiatedBy: string;
  approvedBy?: string;
  status: 'PENDING_APPROVAL' | 'PROCESSING' | 'SUCCEEDED' | 'FAILED' | 'CANCELLED';
  isSimulated: boolean;
  createdAt: string;
}

export interface LoomaConnectRecipient {
  accountId: string;
  displayName: string;
  email: string;
  accountLabel: string;
  recipientType: 'PERSONAL' | 'BUSINESS';
  currency: CurrencyCode;
}

export interface CreatorEarningRecord {
  id: string;
  creatorUserId: string;
  sourceType: 'TIP' | 'SUBSCRIPTION' | 'CONTENT_UNLOCK';
  supporterName: string;
  currency: CurrencyCode;
  grossMinor: string;
  platformShareMinor: string;
  netCreatorMinor: string;
  formattedGross: string;
  formattedNet: string;
  transactionId: string;
  message?: string;
  isSimulated: boolean;
  createdAt: string;
}

export interface CreatorSubscriptionTier {
  id: string;
  creatorUserId: string;
  name: string;
  currency: CurrencyCode;
  priceMinor: string;
  formattedPrice: string;
  activeSubscribers: number;
  monthlyRecurringMinor: string;
  formattedMrr: string;
}

export interface DeveloperAppRecord {
  id: string;
  ownerUserId: string;
  businessId: string;
  name: string;
  environment: 'SANDBOX' | 'LIVE_RESTRICTED';
  description: string;
  status: 'ACTIVE' | 'DISABLED';
  createdAt: string;
}

export interface ApiKeyRecord {
  id: string;
  appId: string;
  appName: string;
  businessId?: string;
  label?: string;
  keyPrefix: string;
  maskedKey: string;
  publishableKey: string;
  secretKeyMasked: string;
  encryptedKeyMasked: string;
  scopes: string[];
  environment: 'SANDBOX';
  status: 'ACTIVE' | 'REVOKED';
  createdAt: string;
  rotatedAt?: string;
}

export interface MerchantProductRecord {
  id: string;
  merchantBusinessId: string;
  name: string;
  description: string;
  billingType: 'RECURRING' | 'ONE_TIME';
  billingInterval?: 'WEEKLY' | 'MONTHLY' | 'ANNUAL';
  currency: CurrencyCode;
  unitAmountMinor: string;
  formattedPrice: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface WebhookEndpointRecord {
  id: string;
  appId: string;
  businessId?: string;
  url: string;
  signingSecretMasked: string;
  subscribedEvents: string[];
  status: 'ACTIVE' | 'DISABLED';
  createdAt: string;
}

export interface WebhookDeliveryRecord {
  id: string;
  endpointId: string;
  url: string;
  eventId: string;
  eventType: string;
  payload: Record<string, unknown>;
  hmacSignature: string;
  rawBodyHmacSha256?: string;
  timestampHeader: number;
  httpStatus: number;
  deliveryStatus: 'DELIVERED' | 'RETRY_SCHEDULED' | 'DEAD_LETTER';
  outboundAttempted?: boolean;
  deliveredAt: string;
}

export type WebhookHttpTransport = (params: {
  url: string;
  headers: Record<string, string>;
  body: string;
}) => Promise<{ status: number; ok: boolean }>;

export interface KycCaseRecord {
  id: string;
  userId: string;
  userFullName: string;
  userEmail: string;
  requestedTier: 'TIER_1' | 'TIER_2' | 'TIER_3';
  status: 'SUBMITTED' | 'IN_REVIEW' | 'APPROVED' | 'REJECTED';
  idDocumentType: string;
  idDocumentNumberMasked: string;
  tinNumber?: string;
  socialBadgePresent: boolean;
  reviewerNotes?: string;
  submittedAt: string;
  decidedAt?: string;
}

export interface KybCaseRecord {
  id: string;
  businessId: string;
  userId: string;
  submittedByName: string;
  submittedByEmail: string;
  legalName: string;
  registrationNumber: string;
  taxId: string;
  entityType: string;
  countryCode: string;
  registeredAddress: string;
  beneficialOwnerName: string;
  beneficialOwnerOwnershipPct: number;
  beneficialOwnerIdMasked: string;
  incorporationDocumentRef?: string;
  websiteUrl?: string;
  status: 'IN_REVIEW' | 'APPROVED' | 'REJECTED';
  reviewerNotes?: string;
  submittedAt: string;
  decidedAt?: string;
}

export interface RiskAlertRecord {
  id: string;
  subjectType: 'USER' | 'BUSINESS' | 'TRANSACTION';
  subjectId: string;
  subjectLabel: string;
  ruleCode: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  status: 'OPEN' | 'INVESTIGATING' | 'RESOLVED';
  summary: string;
  createdAt: string;
}

export interface AuditLogRecord {
  id: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  action: string;
  resourceType: string;
  resourceId: string;
  ipAddress: string;
  mfaVerified: boolean;
  details: Record<string, unknown>;
  immutableHash: string;
  createdAt: string;
}

export interface ProviderAdapterStatus {
  code: string;
  displayName: string;
  category: 'SANDBOX_SIMULATOR' | 'MOBILE_MONEY' | 'CARD_PROCESSOR' | 'BANK_GATEWAY' | 'FX_LIQUIDITY';
  countries: string[];
  currencies: CurrencyCode[];
  capabilities: ('COLLECTIONS' | 'PAYOUTS' | 'REFUNDS' | 'WEBHOOKS')[];
  implementationStatus:
    | 'IMPLEMENTED_AND_TESTED_SIMULATED'
    | 'WAITING_REGULATORY_APPROVAL';
  liveMoneyEnabled: false; // Strictly false per Rule #12
  settlementAccountCode: string;
}

export interface PaymentMethodRecord {
  id: string;
  userId: string;
  methodType: 'MOBILE_MONEY' | 'BANK_ACCOUNT' | 'TOKENIZED_CARD';
  provider: string;
  label: string;
  maskedIdentifier: string;
  currency: CurrencyCode;
  isDefault: boolean;
  verified: boolean;
  createdAt: string;
}

export interface SubscriptionRecord {
  id: string;
  userId: string;
  merchantName: string;
  planName: string;
  currency: CurrencyCode;
  amountMinor: string;
  formattedAmount: string;
  interval: 'MONTHLY' | 'ANNUAL';
  status: 'ACTIVE' | 'PAUSED' | 'CANCELLED';
  nextBillingDate: string;
  sourceAccountId: string;
  lastChargedAt?: string;
}

export class AdminAuthError extends Error {
  public readonly statusCode: number;

  constructor(message: string, statusCode: number) {
    super(message);
    this.name = 'AdminAuthError';
    this.statusCode = statusCode;
  }
}

export class LoomaPayPlatformService {
  public readonly ledger = new DoubleEntryLedgerEngine();

  private users = new Map<string, PayUser>();
  private profiles = new Map<string, FinancialProfile>();
  private accounts = new Map<string, FinancialAccount>();
  private transactions = new Map<string, TransactionRecord>();
  private businesses = new Map<string, BusinessProfile>();
  private orders = new Map<string, MerchantOrderRecord>();
  private carts = new Map<string, ShoppingCartRecord>();
  private paymentIntents = new Map<string, PaymentIntentRecord>();
  private paymentLinks = new Map<string, PaymentLinkRecord>();
  private payouts = new Map<string, PayoutRecord>();
  private paymentMethods = new Map<string, PaymentMethodRecord>();
  private subscriptions = new Map<string, SubscriptionRecord>();
  private creatorEarnings: CreatorEarningRecord[] = [];
  private creatorTiers: CreatorSubscriptionTier[] = [];
  private developerApps = new Map<string, DeveloperAppRecord>();
  private apiKeys = new Map<string, ApiKeyRecord>();
  private apiKeySecrets = new Map<
    string,
    { secretKeyHash: string; encryptedKeyCiphertext: string; businessId: string; appId: string }
  >();
  private products = new Map<string, MerchantProductRecord>();
  private webhookEndpoints = new Map<string, WebhookEndpointRecord>();
  private webhookSecrets = new Map<string, string>();
  private webhookDeliveries: WebhookDeliveryRecord[] = [];
  private oauthClients = new Map<string, OAuthConnectClientRecord>(); // keyed by clientId
  private oauthAuthCodes = new Map<string, StoredOAuthAuthorizationCode>(); // codeHash -> record
  private oauthConnections = new Map<string, OAuthConnectConnectionRecord>(); // connectionId -> record
  private oauthTokens = new Map<string, StoredOAuthTokenRecord>(); // tokenId -> record
  private oauthAccessTokenIndex = new Map<string, string>(); // accessTokenHash -> tokenId
  private oauthRefreshTokenIndex = new Map<string, string>(); // refreshTokenHash -> tokenId
  private kycCases = new Map<string, KycCaseRecord>();
  private kybCases = new Map<string, KybCaseRecord>();
  private riskAlerts = new Map<string, RiskAlertRecord>();
  private auditLogs: AuditLogRecord[] = [];
  private idempotencyStore = new Map<string, { status: number; body: unknown }>();
  private systemLedgerAccounts = new Map<string, string>(); // key: ROLE_CURRENCY -> ledgerAccountId
  private passwordHashes = new Map<string, string>(); // userId -> "saltHex:scryptHashHex"
  private sessions = new Map<string, { userId: string; createdAt: number }>();
  private revokedTokens = new Set<string>();
  private processedProviderEvents = new Map<
    string,
    { providerId: string; eventId: string; referenceId?: string; status: string; receivedAt: string }
  >();
  private marketOverrides = new Map<
    string,
    {
      launchStatus?: CountryMarketConfig['launchStatus'];
      singleTxLimitMinor?: string;
      dailyLimitMinor?: string;
    }
  >();
  private getSessionSigningSecret(): string {
    return resolveSessionSigningSecret();
  }

  private resolveWebhookSigningSecret(endpointId: string): string {
    const stored = this.webhookSecrets.get(endpointId);
    if (stored) {
      return isEncryptedSecret(stored) ? decryptSecret(stored, { aad: `webhook:${endpointId}` }).plaintext : stored;
    }
    const envSecret = (process.env.WEBHOOK_SIGNING_SECRET || '').trim();
    if (envSecret) return envSecret;
    if (isProductionEnv()) {
      throw new Error('WEBHOOK_SIGNING_SECRET is required in production when endpoint secret is missing.');
    }
    return 'whsec_looma_sandbox_signing_secret_key';
  }

  private activeUserId: string = '';
  private isSeeding: boolean = false;
  private webhookTransport?: WebhookHttpTransport;

  constructor(options?: { seedDemoData?: boolean }) {
    this.isSeeding = true;
    try {
      this.initSystemChartOfAccounts();
      if (options?.seedDemoData === true) {
        this.seedDemoSandboxData();
      }
    } finally {
      this.isSeeding = false;
    }
  }

  public setWebhookTransport(transport?: WebhookHttpTransport): void {
    this.webhookTransport = transport;
  }

  private hashApiKeyToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  private encryptKeyMaterial(plaintext: string): string {
    return encryptSecret(plaintext, { aad: 'looma:api-key' });
  }

  private maskApiKeyToken(token: string, prefix: string): string {
    return `${prefix}************************${token.slice(-4)}`;
  }

  private hashPassword(password: string): string {
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(password, salt, 64).toString('hex');
    return `${salt}:${derived}`;
  }

  private verifyPassword(password: string, storedHash: string): boolean {
    const [salt, keyHex] = storedHash.split(':');
    if (!salt || !keyHex) return false;
    const derivedBuf = crypto.scryptSync(password, salt, 64);
    const storedBuf = Buffer.from(keyHex, 'hex');
    if (derivedBuf.length !== storedBuf.length) return false;
    return crypto.timingSafeEqual(derivedBuf, storedBuf);
  }

  private getSystemLedgerAccount(role: 'CLEARING_SIM' | 'FEE_REVENUE' | 'SETTLEMENT_PAYABLE' | 'REFUND_RESERVE', currency: CurrencyCode): string {
    const key = `${role}_${currency}`;
    const id = this.systemLedgerAccounts.get(key);
    if (!id) {
      throw new Error(`System ledger account not initialized for ${key}`);
    }
    return id;
  }

  private recordAudit(params: {
    actorId: string;
    actorName: string;
    actorRole: string;
    action: string;
    resourceType: string;
    resourceId: string;
    ipAddress?: string;
    mfaVerified?: boolean;
    details: Record<string, unknown>;
  }): AuditLogRecord {
    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    const immutableHash = crypto
      .createHash('sha256')
      .update(JSON.stringify({ id, ...params, createdAt }))
      .digest('hex');

    const log: AuditLogRecord = {
      id,
      actorId: params.actorId,
      actorName: params.actorName,
      actorRole: params.actorRole,
      action: params.action,
      resourceType: params.resourceType,
      resourceId: params.resourceId,
      ipAddress: params.ipAddress || 'unknown',
      mfaVerified: params.mfaVerified ?? true,
      details: params.details,
      immutableHash,
      createdAt,
    };
    this.auditLogs.unshift(log);
    return log;
  }

  private dispatchOutboundWebhook(params: {
    delivery: WebhookDeliveryRecord;
    payloadJson: string;
    signatureHeader: string;
    rawBodySignature: string;
    timestampHeader: number;
    eventType: string;
  }): void {
    if (this.isSeeding) return;
    let safeUrl: URL;
    try {
      safeUrl = assertSafeOutboundWebhookUrl(params.delivery.url);
    } catch {
      return;
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'User-Agent': 'LoomaPay-Webhooks/1.0',
      'X-Looma-Event': params.eventType,
      'X-Looma-Timestamp': String(params.timestampHeader),
      'X-Looma-Signature': params.signatureHeader,
      'X-Looma-Signature-256': params.rawBodySignature,
      'X-Webhook-Signature': params.rawBodySignature,
    };

    const transport: WebhookHttpTransport =
      this.webhookTransport ||
      (async ({ url, headers: hdrs, body }) => {
        const res = await fetch(url, {
          method: 'POST',
          headers: hdrs,
          body,
          redirect: 'error',
          signal: AbortSignal.timeout(5000),
        });
        return { status: res.status, ok: res.ok };
      });

    // Skip live internet fetch inside unit tests unless a custom transport is injected
    const isTestRuntime =
      process.env.NODE_ENV === 'test' ||
      process.argv.some((arg) => arg.includes('--test'));
    if (!this.webhookTransport && isTestRuntime) {
      return;
    }

    params.delivery.outboundAttempted = true;
    void transport({
      url: safeUrl.toString(),
      headers,
      body: params.payloadJson,
    })
      .then((res) => {
        params.delivery.httpStatus = res.status;
        params.delivery.deliveryStatus = res.ok ? 'DELIVERED' : 'RETRY_SCHEDULED';
      })
      .catch(() => {
        params.delivery.httpStatus = 0;
        params.delivery.deliveryStatus = 'RETRY_SCHEDULED';
      });
  }

  private emitWebhookEvent(eventType: string, data: Record<string, unknown>, businessId?: string): void {
    const eventId = `evt_${crypto.randomBytes(8).toString('hex')}`;
    const timestampHeader = Math.floor(Date.now() / 1000);
    const payload = {
      id: eventId,
      object: 'event',
      api_version: '2026-11-01',
      created: timestampHeader,
      event: eventType,
      type: eventType,
      livemode: false,
      simulated: true,
      data,
    };
    const payloadJson = JSON.stringify(payload);

    for (const ep of this.webhookEndpoints.values()) {
      if (businessId && ep.businessId && ep.businessId !== businessId) continue;
      if (ep.status === 'ACTIVE' && (ep.subscribedEvents.includes('*') || ep.subscribedEvents.includes(eventType))) {
        const secret = this.resolveWebhookSigningSecret(ep.id);
        const signature = signWebhookPayload({
          payloadJson,
          secret,
          timestampSeconds: timestampHeader,
        });
        const rawBodySignature = signRawWebhookBodyHmacSha256(payloadJson, secret);

        const delivery: WebhookDeliveryRecord = {
          id: `whd_${crypto.randomBytes(6).toString('hex')}`,
          endpointId: ep.id,
          url: ep.url,
          eventId,
          eventType,
          payload,
          hmacSignature: signature,
          rawBodyHmacSha256: rawBodySignature,
          timestampHeader,
          httpStatus: 200,
          deliveryStatus: 'DELIVERED',
          deliveredAt: new Date().toISOString(),
        };
        this.webhookDeliveries.unshift(delivery);
        this.dispatchOutboundWebhook({
          delivery,
          payloadJson,
          signatureHeader: signature,
          rawBodySignature,
          timestampHeader,
          eventType,
        });
      }
    }
  }

  private syncCheckoutExpiration(intent: PaymentIntentRecord): void {
    if (intent.isAccountDefault || intent.status !== 'REQUIRES_ACTION' || !intent.expiresAt) {
      return;
    }
    const expMs = Date.parse(intent.expiresAt);
    if (Number.isFinite(expMs) && Date.now() >= expMs) {
      intent.status = 'EXPIRED';
      this.emitWebhookEvent(
        'checkout.expired',
        {
          payment_intent_id: intent.id,
          transaction_reference: intent.transactionReference,
          order_reference: intent.orderReference || undefined,
          currency: intent.currency,
          expires_at: intent.expiresAt,
        },
        intent.merchantBusinessId
      );
    }
  }

  private resolveCheckoutExpiryIso(
    expiresInMinutes?: number,
    expiresAt?: string,
    fallbackMinutes = 60
  ): string {
    if (typeof expiresAt === 'string' && expiresAt.trim()) {
      const parsed = Date.parse(expiresAt.trim());
      if (!Number.isFinite(parsed) || parsed <= Date.now()) {
        throw new Error('Checkout expiration timestamp must be a valid future date.');
      }
      const maxMs = Date.now() + 30 * 24 * 3600 * 1000;
      if (parsed > maxMs) {
        throw new Error('Checkout expiration cannot be more than 30 days in the future.');
      }
      return new Date(parsed).toISOString();
    }
    if (expiresInMinutes !== undefined) {
      if (!Number.isFinite(expiresInMinutes) || expiresInMinutes < 1 || expiresInMinutes > 10080) {
        throw new Error('Checkout expiration window must be between 1 minute and 7 days (10,080 minutes).');
      }
      return new Date(Date.now() + Math.round(expiresInMinutes) * 60 * 1000).toISOString();
    }
    const safeFallback =
      Number.isFinite(fallbackMinutes) && fallbackMinutes >= 1 && fallbackMinutes <= 10080
        ? Math.round(fallbackMinutes)
        : 60;
    return new Date(Date.now() + safeFallback * 60 * 1000).toISOString();
  }

  private initSystemChartOfAccounts(): void {
    // Initialize System Chart of Accounts for GHS, USD, EUR, and GBP
    const currencies: CurrencyCode[] = ['GHS', 'USD', 'EUR', 'GBP'];
    for (const curr of currencies) {
      const clearing = this.ledger.registerLedgerAccount({
        code: `1100-PARTNER-CLEARING-${curr}`,
        name: `Partner Safeguarded Clearing Asset (${curr})`,
        accountClass: 'ASSET',
        currency: curr,
        isSystemAccount: true,
        allowNegativeBalance: true,
      });
      this.systemLedgerAccounts.set(`CLEARING_SIM_${curr}`, clearing.id);

      const settlementPayable = this.ledger.registerLedgerAccount({
        code: `2400-SETTLEMENT-PAYABLE-${curr}`,
        name: `External Payout Settlement Payable (${curr})`,
        accountClass: 'LIABILITY',
        currency: curr,
        isSystemAccount: true,
        allowNegativeBalance: true,
      });
      this.systemLedgerAccounts.set(`SETTLEMENT_PAYABLE_${curr}`, settlementPayable.id);

      const feeRev = this.ledger.registerLedgerAccount({
        code: `4100-PLATFORM-FEE-REV-${curr}`,
        name: `Looma Pay Platform Fee Revenue (${curr})`,
        accountClass: 'REVENUE',
        currency: curr,
        isSystemAccount: true,
      });
      this.systemLedgerAccounts.set(`FEE_REVENUE_${curr}`, feeRev.id);

      const refundRes = this.ledger.registerLedgerAccount({
        code: `2500-REFUND-LIABILITY-${curr}`,
        name: `Merchant Refund Reserve Liability (${curr})`,
        accountClass: 'LIABILITY',
        currency: curr,
        isSystemAccount: true,
        allowNegativeBalance: true,
      });
      this.systemLedgerAccounts.set(`REFUND_RESERVE_${curr}`, refundRes.id);
    }
  }

  private seedDemoSandboxData(): void {
    // 2. Create Primary Looma Auth Mapped User (Kwame Mensah - Owner, Creator & Super Auditor in Sandbox)
    const primaryUserId = 'usr_kwame_mensah_01';
    const secondApproverId = 'usr_ama_osei_02';

    const kwame: PayUser = {
      id: primaryUserId,
      loomaAuthId: 'looma_oidc_sub_99482716',
      email: 'kwame.mensah@looma.com',
      fullName: 'Kwame Mensah',
      phone: '+233 24 891 4402',
      countryCode: 'GH',
      accountType: 'BUSINESS',
      mfaEnabled: true,
      passkeyRegistered: true,
      socialVerifiedBadge: true, // Note: Financial KYC is tracked independently in FinancialProfile
      adminRole: 'SUPER_AUDITOR',
      status: 'ACTIVE',
      createdAt: '2026-10-01T08:30:00.000Z',
    };

    const ama: PayUser = {
      id: secondApproverId,
      loomaAuthId: 'looma_oidc_sub_99482799',
      email: 'ama.osei@looma.com',
      fullName: 'Ama Osei',
      phone: '+233 20 554 1982',
      countryCode: 'GH',
      accountType: 'BUSINESS',
      mfaEnabled: true,
      passkeyRegistered: true,
      socialVerifiedBadge: false,
      adminRole: 'ADMIN_FINANCE',
      status: 'ACTIVE',
      createdAt: '2026-10-02T09:15:00.000Z',
    };

    const kofi: PayUser = {
      id: 'usr_kofi_staff_03',
      loomaAuthId: 'looma_oidc_sub_99482811',
      email: 'kofi.boateng@accraroasters.gh',
      fullName: 'Kofi Boateng',
      phone: '+233 24 332 8810',
      countryCode: 'GH',
      accountType: 'BUSINESS',
      mfaEnabled: true,
      passkeyRegistered: false,
      socialVerifiedBadge: false,
      adminRole: 'NONE',
      status: 'ACTIVE',
      createdAt: '2026-10-04T11:20:00.000Z',
    };

    const abena: PayUser = {
      id: 'usr_abena_viewer_04',
      loomaAuthId: 'looma_oidc_sub_99482855',
      email: 'abena.mensah@accraroasters.gh',
      fullName: 'Abena Mensah',
      phone: '+233 50 119 3340',
      countryCode: 'GH',
      accountType: 'BUSINESS',
      mfaEnabled: true,
      passkeyRegistered: true,
      socialVerifiedBadge: true,
      adminRole: 'NONE',
      status: 'ACTIVE',
      createdAt: '2026-10-06T14:10:00.000Z',
    };

    const esi: PayUser = {
      id: 'usr_esi_personal_05',
      loomaAuthId: 'looma_oidc_sub_99482901',
      email: 'esi.mansa@looma.com',
      fullName: 'Esi Mansa',
      phone: '+233 24 776 0192',
      countryCode: 'GH',
      accountType: 'PERSONAL',
      mfaEnabled: true,
      passkeyRegistered: true,
      socialVerifiedBadge: true,
      adminRole: 'NONE',
      status: 'ACTIVE',
      createdAt: '2026-10-08T10:00:00.000Z',
    };

    this.users.set(kwame.id, kwame);
    this.users.set(ama.id, ama);
    this.users.set(kofi.id, kofi);
    this.users.set(abena.id, abena);
    this.users.set(esi.id, esi);
    this.activeUserId = kwame.id;

    // Seed scrypt-hashed sandbox demo passwords (verified strictly server-side)
    const demoSeedPassword = process.env.LOOMA_DEMO_PASSWORD || 'LoomaDemo2026!';
    for (const u of [kwame, ama, kofi, abena, esi]) {
      this.passwordHashes.set(u.id, this.hashPassword(demoSeedPassword));
      this.profiles.set(u.id, {
        id: `fp_${u.id}`,
        userId: u.id,
        kycTier: u.id === esi.id ? 'TIER_1' : 'TIER_2',
        kycStatus: 'APPROVED',
        riskRating: 'LOW',
        pepStatus: false,
        sanctionsClear: true,
        defaultCurrency: 'GHS',
        jurisdiction: 'GH',
        updatedAt: '2026-11-15T14:00:00.000Z',
      });
    }

    // 3. Create Business Profile (Accra Artisan Roasters & Commerce Ltd)
    const bizId = 'biz_accra_roasters_01';
    const business: BusinessProfile = {
      id: bizId,
      legalEntityName: 'Accra Artisan Roasters & Commerce Ltd',
      registrationNumber: 'CS194820426',
      tin: 'C0049281742',
      displayName: 'Accra Artisan Roasters',
      showPoweredBy: true,
      poweredByLabel: 'Looma Pay',
      contactPhone: '+233 30 294 8100',
      contactEmail: 'support@accraroasters.gh',
      defaultSuccessUrl: 'https://accraroasters.com/orders/thank-you',
      defaultCancelUrl: 'https://accraroasters.com/cart',
      defaultExpiresInMinutes: 60,
      supportedPaymentMethods: [...ALL_CHECKOUT_PAYMENT_RAILS],
      checkoutCustomerFields: [...DEFAULT_CHECKOUT_CUSTOMER_FIELDS],
      mobileCheckoutLayout: '3in1',
      mcc: '5499',
      countryCode: 'GH',
      defaultCurrency: 'GHS',
      kybStatus: 'APPROVED',
      status: 'ACTIVE',
      dualApprovalThresholdMinor: '500000', // GH₵ 5,000.00
      payoutDestinationVerified: true,
      payoutDestinationBank: 'Ecobank Ghana (GHIPSS Instant)',
      payoutDestinationAccountMasked: 'GH44 ECOB **** **** 8821',
      members: [
        {
          id: 'mem_01',
          userId: kwame.id,
          fullName: kwame.fullName,
          email: kwame.email,
          role: 'OWNER',
          status: 'ACTIVE',
        },
        {
          id: 'mem_02',
          userId: ama.id,
          fullName: ama.fullName,
          email: ama.email,
          role: 'ADMIN',
          status: 'ACTIVE',
        },
        {
          id: 'mem_03',
          userId: kofi.id,
          fullName: kofi.fullName,
          email: kofi.email,
          role: 'FINANCE_STAFF',
          status: 'ACTIVE',
        },
        {
          id: 'mem_04',
          userId: abena.id,
          fullName: abena.fullName,
          email: abena.email,
          role: 'VIEWER',
          status: 'ACTIVE',
        },
      ],
      createdAt: '2026-10-05T11:00:00.000Z',
    };
    this.businesses.set(bizId, business);

    // 4. Create Financial Accounts (Personal GHS, Personal USD, Business Merchant GHS, Business USD, Creator GHS)
    const personalGhs = this.createFinancialAccountInternal({
      id: 'acc_personal_ghs_01',
      ownerType: 'USER',
      ownerId: kwame.id,
      accountType: 'PERSONAL',
      currency: 'GHS',
      label: 'Personal Primary Wallet (GHS)',
      ledgerCode: '2100-PERSONAL-KWAME-GHS',
      singleTxLimitMinor: 2500000n,
      dailyLimitMinor: 10000000n,
    });

    const personalUsd = this.createFinancialAccountInternal({
      id: 'acc_personal_usd_01',
      ownerType: 'USER',
      ownerId: kwame.id,
      accountType: 'PERSONAL',
      currency: 'USD',
      label: 'Personal International Wallet (USD)',
      ledgerCode: '2100-PERSONAL-KWAME-USD',
      singleTxLimitMinor: 500000n,
      dailyLimitMinor: 2000000n,
    });

    // Also create Personal GHS wallets for Ama, Kofi, Abena, and Esi so every Looma Auth identity has an independent personal wallet
    const amaGhs = this.createFinancialAccountInternal({
      id: 'acc_personal_ama_ghs',
      ownerType: 'USER',
      ownerId: ama.id,
      accountType: 'PERSONAL',
      currency: 'GHS',
      label: 'Ama Osei Personal Wallet (GHS)',
      ledgerCode: '2100-PERSONAL-AMA-GHS',
      singleTxLimitMinor: 2500000n,
      dailyLimitMinor: 10000000n,
    });
    const kofiGhs = this.createFinancialAccountInternal({
      id: 'acc_personal_kofi_ghs',
      ownerType: 'USER',
      ownerId: kofi.id,
      accountType: 'PERSONAL',
      currency: 'GHS',
      label: 'Kofi Boateng Personal Wallet (GHS)',
      ledgerCode: '2100-PERSONAL-KOFI-GHS',
      singleTxLimitMinor: 2500000n,
      dailyLimitMinor: 10000000n,
    });
    const abenaGhs = this.createFinancialAccountInternal({
      id: 'acc_personal_abena_ghs',
      ownerType: 'USER',
      ownerId: abena.id,
      accountType: 'PERSONAL',
      currency: 'GHS',
      label: 'Abena Mensah Personal Wallet (GHS)',
      ledgerCode: '2100-PERSONAL-ABENA-GHS',
      singleTxLimitMinor: 2500000n,
      dailyLimitMinor: 10000000n,
    });
    const esiGhs = this.createFinancialAccountInternal({
      id: 'acc_personal_esi_ghs',
      ownerType: 'USER',
      ownerId: esi.id,
      accountType: 'PERSONAL',
      currency: 'GHS',
      label: 'Esi Mansa Personal Wallet (GHS)',
      ledgerCode: '2100-PERSONAL-ESI-GHS',
      singleTxLimitMinor: 1000000n,
      dailyLimitMinor: 5000000n,
    });
    const esiUsd = this.createFinancialAccountInternal({
      id: 'acc_personal_esi_usd',
      ownerType: 'USER',
      ownerId: esi.id,
      accountType: 'PERSONAL',
      currency: 'USD',
      label: 'Esi Mansa USD Wallet',
      ledgerCode: '2100-PERSONAL-ESI-USD',
      singleTxLimitMinor: 250000n,
      dailyLimitMinor: 1000000n,
    });

    const businessGhs = this.createFinancialAccountInternal({
      id: 'acc_business_ghs_01',
      ownerType: 'BUSINESS',
      ownerId: bizId,
      accountType: 'MERCHANT',
      currency: 'GHS',
      label: 'Accra Roasters Merchant Settlement (GHS)',
      ledgerCode: '2200-MERCHANT-ROASTERS-GHS',
      singleTxLimitMinor: 10000000n,
      dailyLimitMinor: 50000000n,
    });

    const businessUsd = this.createFinancialAccountInternal({
      id: 'acc_business_usd_01',
      ownerType: 'BUSINESS',
      ownerId: bizId,
      accountType: 'BUSINESS',
      currency: 'USD',
      label: 'Accra Roasters Export Treasury (USD)',
      ledgerCode: '2200-BUSINESS-ROASTERS-USD',
      singleTxLimitMinor: 2500000n,
      dailyLimitMinor: 10000000n,
    });

    const creatorGhs = this.createFinancialAccountInternal({
      id: 'acc_creator_ghs_01',
      ownerType: 'CREATOR',
      ownerId: kwame.id,
      accountType: 'CREATOR',
      currency: 'GHS',
      label: 'Looma Creator Monetization Vault (GHS)',
      ledgerCode: '2300-CREATOR-KWAME-GHS',
      singleTxLimitMinor: 2500000n,
      dailyLimitMinor: 10000000n,
    });

    // Place a realistic pending hold and reserve on Merchant account so Available / Pending / Reserved balances are demonstrated
    // First post real balanced journal transactions to fund all accounts
    this.postDepositInternal({
      accountId: personalGhs.id,
      amountMinor: 1845000n, // GH₵ 18,450.00
      currency: 'GHS',
      channel: 'MTN_MOMO_GH',
      description: 'Simulated Mobile Money Top-Up (MTN MoMo +233 24 *** 4402)',
      idempotencyKey: 'seed-idem-deposit-personal-ghs',
    });

    this.postDepositInternal({
      accountId: personalUsd.id,
      amountMinor: 325000n, // $3,250.00
      currency: 'USD',
      channel: 'SANDBOX_USD_WIRE',
      description: 'Simulated USD Sandbox Treasury Funding',
      idempotencyKey: 'seed-idem-deposit-personal-usd',
    });

    this.postDepositInternal({
      accountId: amaGhs.id,
      amountMinor: 920000n, // GH₵ 9,200.00
      currency: 'GHS',
      channel: 'TELECEL_CASH_GH',
      description: 'Simulated Mobile Money Top-Up (Ama Osei Personal)',
      idempotencyKey: 'seed-idem-deposit-ama-ghs',
    });

    this.postDepositInternal({
      accountId: kofiGhs.id,
      amountMinor: 410000n, // GH₵ 4,100.00
      currency: 'GHS',
      channel: 'MTN_MOMO_GH',
      description: 'Simulated Salary & Personal Wallet Deposit (Kofi Boateng)',
      idempotencyKey: 'seed-idem-deposit-kofi-ghs',
    });

    this.postDepositInternal({
      accountId: abenaGhs.id,
      amountMinor: 675000n, // GH₵ 6,750.00
      currency: 'GHS',
      channel: 'GHIPSS_BANK',
      description: 'Simulated Bank Deposit (Abena Mensah Personal)',
      idempotencyKey: 'seed-idem-deposit-abena-ghs',
    });

    this.postDepositInternal({
      accountId: esiGhs.id,
      amountMinor: 285000n, // GH₵ 2,850.00
      currency: 'GHS',
      channel: 'MTN_MOMO_GH',
      description: 'Wallet Top-Up (Esi Mansa)',
      idempotencyKey: 'seed-idem-deposit-esi-ghs',
    });

    this.postDepositInternal({
      accountId: esiUsd.id,
      amountMinor: 124000n, // $1,240.00
      currency: 'USD',
      channel: 'CARD_DEPOSIT',
      description: 'USD Wallet Funding (Esi Mansa)',
      idempotencyKey: 'seed-idem-deposit-esi-usd',
    });

    this.postDepositInternal({
      accountId: businessGhs.id,
      amountMinor: 6420000n, // GH₵ 64,200.00
      currency: 'GHS',
      channel: 'LOOMA_CHECKOUT_BATCH',
      description: 'Merchant Checkout Settlement Batch #GH-2026-11',
      idempotencyKey: 'seed-idem-deposit-biz-ghs',
    });

    this.postDepositInternal({
      accountId: businessUsd.id,
      amountMinor: 1280000n, // $12,800.00
      currency: 'USD',
      channel: 'LOOMA_B2B_INVOICE',
      description: 'B2B Specialty Coffee Wholesale Invoice #INV-908',
      idempotencyKey: 'seed-idem-deposit-biz-usd',
    });

    // Place a rolling reserve of GH₵ 2,500.00 and pending hold of GH₵ 800.00 on Merchant GHS account
    this.ledger.setReserve(businessGhs.ledgerAccountId, 250000n);
    this.ledger.placeHold(businessGhs.ledgerAccountId, 80000n);

    // Place a pending hold of GH₵ 150.00 on Personal GHS account
    this.ledger.placeHold(personalGhs.ledgerAccountId, 15000n);

    // Seed an internal transfer from Personal GHS to Business GHS
    this.executeTransfer({
      senderAccountId: personalGhs.id,
      recipientAccountId: businessGhs.id,
      transferChannel: 'INTERNAL_LEDGER',
      recipientLabel: 'Accra Artisan Roasters',
      recipientIdentifier: 'acc_business_ghs_01',
      currency: 'GHS',
      amountMinor: 125000n, // GH₵ 1,250.00
      description: 'Artisan Coffee Equipment Co-Investment Transfer',
      idempotencyKey: 'seed-idem-transfer-001',
    });

    // Seed Creator Earnings (Tips + Paid Subscriptions with 10% platform revenue share)
    this.recordCreatorEarning({
      sourceType: 'TIP',
      supporterName: 'Esi Mansa (@esimansa)',
      currency: 'GHS',
      grossMinor: 45000n, // GH₵ 450.00
      message: 'Thank you for the FinTech architecture deep-dive series on Looma Social!',
      idempotencyKey: 'seed-idem-creator-tip-01',
    });

    this.recordCreatorEarning({
      sourceType: 'SUBSCRIPTION',
      supporterName: 'Nana Yaw & 42 Pro Subscribers',
      currency: 'GHS',
      grossMinor: 380000n, // GH₵ 3,800.00
      message: 'Monthly Looma Creator Pro Tier Renewal Batch',
      idempotencyKey: 'seed-idem-creator-sub-02',
    });

    this.creatorTiers = [
      {
        id: 'tier_supporter_01',
        creatorUserId: kwame.id,
        name: 'Community Supporter Circle',
        currency: 'GHS',
        priceMinor: '5000',
        formattedPrice: 'GH₵50.00 / mo',
        activeSubscribers: 64,
        monthlyRecurringMinor: '320000',
        formattedMrr: 'GH₵3,200.00',
      },
      {
        id: 'tier_architect_02',
        creatorUserId: kwame.id,
        name: 'Fintech Builders & Code Access',
        currency: 'GHS',
        priceMinor: '15000',
        formattedPrice: 'GH₵150.00 / mo',
        activeSubscribers: 29,
        monthlyRecurringMinor: '435000',
        formattedMrr: 'GH₵4,350.00',
      },
    ];

    // Seed Developer Portal Apps, API Keys, and Webhook Endpoints
    const appId = 'app_looma_commerce_gh_01';
    this.developerApps.set(appId, {
      id: appId,
      ownerUserId: kwame.id,
      businessId: bizId,
      name: 'Looma Commerce Storefront Integration',
      environment: 'SANDBOX',
      description: 'Authenticated checkout & webhook bridge for Accra Artisan Roasters storefront.',
      status: 'ACTIVE',
      createdAt: '2026-10-12T10:00:00.000Z',
    });

    const seedPub = 'lp_pub_test_gh_4f92a8c1e7b03d14';
    const seedSecRaw = `lp_sec_test_gh_${crypto.randomBytes(18).toString('hex')}`;
    const seedEncRaw = `lp_enc_test_gh_${crypto.randomBytes(18).toString('hex')}`;
    this.apiKeys.set('key_sandbox_01', {
      id: 'key_sandbox_01',
      appId,
      appName: 'Looma Commerce Storefront Integration',
      businessId: bizId,
      label: 'Primary Storefront Key Set',
      keyPrefix: 'lp_sec_test_gh_',
      maskedKey: 'lp_sec_test_gh_************************9a4f',
      publishableKey: seedPub,
      secretKeyMasked: 'lp_sec_test_gh_************************9a4f',
      encryptedKeyMasked: 'lp_enc_test_gh_************************c3e8',
      scopes: ['payment_intents:write', 'payment_intents:read', 'products:read', 'refunds:write', 'webhooks:read'],
      environment: 'SANDBOX',
      status: 'ACTIVE',
      createdAt: '2026-10-12T10:05:00.000Z',
    });
    this.apiKeySecrets.set('key_sandbox_01', {
      secretKeyHash: this.hashApiKeyToken(seedSecRaw),
      encryptedKeyCiphertext: this.encryptKeyMaterial(seedEncRaw),
      businessId: bizId,
      appId,
    });

    // Seed Products & Subscription Plans usable by merchant dashboard & third-party developers
    this.products.set('prod_espresso_sub_01', {
      id: 'prod_espresso_sub_01',
      merchantBusinessId: bizId,
      name: 'Aburi Single-Origin Coffee Club',
      description: 'Monthly delivery of 2kg freshly roasted Aburi Arabica beans with priority dispatch.',
      billingType: 'RECURRING',
      billingInterval: 'MONTHLY',
      currency: 'GHS',
      unitAmountMinor: '48000',
      formattedPrice: formatMoney(createMoney(48000n, 'GHS')),
      active: true,
      createdAt: '2026-10-15T09:00:00.000Z',
      updatedAt: '2026-10-15T09:00:00.000Z',
    });
    this.products.set('prod_wholesale_roast_02', {
      id: 'prod_wholesale_roast_02',
      merchantBusinessId: bizId,
      name: 'Hospitality Espresso Supply Pack',
      description: 'Monthly B2B specialty roast allocation for partner cafes and hospitality venues.',
      billingType: 'RECURRING',
      billingInterval: 'MONTHLY',
      currency: 'USD',
      unitAmountMinor: '22000',
      formattedPrice: formatMoney(createMoney(22000n, 'USD')),
      active: true,
      createdAt: '2026-10-18T11:30:00.000Z',
      updatedAt: '2026-10-18T11:30:00.000Z',
    });

    const whId = 'wh_ep_01';
    const initialWebhookUrl =
      'https://looma-commerce-api.prigidcollection.workers.dev/api/payments/webhook/looma-pay';
    const initialWebhookSecret =
      process.env.WEBHOOK_SIGNING_SECRET?.trim() || 'whsec_looma_sandbox_signing_secret_key_8821';
    this.webhookEndpoints.set(whId, {
      id: whId,
      appId,
      businessId: bizId,
      url: initialWebhookUrl,
      signingSecretMasked: `${initialWebhookSecret.slice(0, 12)}****************${initialWebhookSecret.slice(-4)}`,
      subscribedEvents: [
        'payment.created',
        'payment.succeeded',
        'payment.failed',
        'payment.refunded',
        'checkout.expired',
        'refund.completed',
      ],
      status: 'ACTIVE',
      createdAt: '2026-10-12T10:10:00.000Z',
    });
    this.webhookSecrets.set(whId, initialWebhookSecret);

    // Seed verified Looma Commerce OAuth 2.0 Connect Client & active merchant connection
    // Uses the business's default API Secret Key + Connect ID (lp_acct_...) — no separate OAuth secret
    const loomaConnectClientId = 'ca_looma_commerce_live';
    const runtimeAppUrl = (process.env.APP_URL || process.env.PUBLIC_APP_URL || '').trim().replace(/\/+$/, '');
    const seededRedirectUris = [
      'https://looma-commerce.app/api/oauth/looma-pay/callback',
      'https://looma-commerce-api.prigidcollection.workers.dev/api/oauth/callback',
      'http://localhost:3000/business/api-keys?oauth_test=1',
    ];
    if (runtimeAppUrl && runtimeAppUrl.startsWith('https://')) {
      seededRedirectUris.push(`${runtimeAppUrl}/business/api-keys?oauth_test=1`);
    }
    this.oauthClients.set(loomaConnectClientId, {
      id: 'oac_looma_commerce',
      clientId: loomaConnectClientId,
      ownerBusinessId: bizId,
      name: 'Looma Commerce',
      description: 'Official Looma Group storefront & marketplace checkout connector.',
      websiteUrl: 'https://looma-commerce.app',
      redirectUris: Array.from(new Set(seededRedirectUris)),
      allowedScopes: [
        'account:read',
        'payments:write',
        'payments:read',
        'refunds:write',
        'payouts:read',
        'webhooks:write',
      ],
      isPlatformVerified: true,
      status: 'ACTIVE',
      createdAt: '2026-10-12T10:15:00.000Z',
      updatedAt: '2026-10-12T10:15:00.000Z',
    });

    const seededConnectionId = 'oconn_looma_commerce_01';
    this.oauthConnections.set(seededConnectionId, {
      id: seededConnectionId,
      clientId: loomaConnectClientId,
      clientName: 'Looma Commerce',
      clientWebsiteUrl: 'https://looma-commerce.app',
      businessId: bizId,
      businessName: 'Accra Artisan Roasters',
      loomaMerchantId: formatConnectMerchantId(bizId),
      grantedScopes: ['account:read', 'payments:write', 'payments:read', 'refunds:write'],
      authorizedByUserId: kwame.id,
      authorizedByName: kwame.fullName,
      status: 'ACTIVE',
      connectedAt: '2026-10-15T09:30:00.000Z',
      lastUsedAt: '2026-11-28T16:40:00.000Z',
    });

    // Seed Payment Links & Checkout Payment Intents
    this.paymentLinks.set('plink_roasters_box', {
      id: 'plink_roasters_box',
      ownerType: 'BUSINESS',
      ownerId: bizId,
      ownerName: 'Accra Artisan Roasters',
      destinationAccountId: businessGhs.id,
      title: 'Aburi Single-Origin Espresso Subscription Box',
      description: '1kg freshly roasted whole bean specialty coffee + ceramic pour-over dripper.',
      currency: 'GHS',
      amountMinor: '48000',
      formattedAmount: 'GH₵480.00',
      urlSlug: '/pay/aburi-espresso-box',
      active: true,
      collectionsCount: 19,
      createdAt: '2026-11-01T12:00:00.000Z',
    });

    this.paymentLinks.set('plink_personal_split', {
      id: 'plink_personal_split',
      ownerType: 'PERSONAL',
      ownerId: kwame.id,
      ownerName: 'Kwame Mensah',
      destinationAccountId: personalGhs.id,
      title: 'Weekend Padle Tennis Court Split',
      description: 'Accra Sports Club court reservation contribution.',
      currency: 'GHS',
      amountMinor: '25000',
      formattedAmount: 'GH₵250.00',
      urlSlug: '/pay/kwame-court-split',
      active: true,
      collectionsCount: 3,
      createdAt: '2026-11-10T16:00:00.000Z',
    });

    this.paymentLinks.set('plink_esi_personal_01', {
      id: 'plink_esi_personal_01',
      ownerType: 'PERSONAL',
      ownerId: esi.id,
      ownerName: esi.fullName,
      destinationAccountId: esiGhs.id,
      title: 'Weekend Dinner Split',
      description: 'Shared bill for Saturday dinner at Osu Kitchen.',
      currency: 'GHS',
      amountMinor: '18000',
      formattedAmount: 'GH₵180.00',
      urlSlug: '/pay/esi-dinner-split',
      active: true,
      collectionsCount: 2,
      createdAt: '2026-11-18T18:30:00.000Z',
    });

    // Seed sample Merchant Orders (GHS & USD) and Shopping Carts for order/cart checkout resolution
    const order1Pricing = calculateCartPricingMinor({
      currency: 'GHS',
      items: [
        { id: 'sku_boiler_01', name: 'Commercial Espresso Boiler', quantity: 1, unitPriceMinor: 240000n, sku: 'EQ-BLR-01' },
        { id: 'sku_tamper_02', name: 'Calibrated Barista Tamper', quantity: 2, unitPriceMinor: 15000n, sku: 'AC-TMP-02' },
      ],
      taxMinor: 12000n,
      discountMinor: 0n,
      feeMinor: 0n,
    });
    this.orders.set('ord_gh_espresso_8901', {
      id: 'ord_gh_espresso_8901',
      merchantBusinessId: bizId,
      orderReference: 'ORD-GH-8901',
      currency: 'GHS',
      subtotalMinor: order1Pricing.subtotalMinor.toString(),
      taxMinor: order1Pricing.taxMinor.toString(),
      discountMinor: order1Pricing.discountMinor.toString(),
      feeMinor: order1Pricing.feeMinor.toString(),
      totalMinor: order1Pricing.totalMinor.toString(),
      formattedTotal: order1Pricing.formattedTotal,
      lineItems: order1Pricing.items,
      description: 'Commercial Espresso Hardware Order',
      customerName: 'Akua Mensah',
      customerEmail: 'akua.mensah@example.gh',
      status: 'OPEN',
      createdAt: '2026-11-26T10:15:00.000Z',
    });

    const order2Pricing = calculateCartPricingMinor({
      currency: 'USD',
      items: [
        { id: 'sku_aburi_25kg', name: '25kg Single-Origin Aburi Arabica Lot', quantity: 4, unitPriceMinor: 18000n, sku: 'EXP-ABU-25' },
      ],
      taxMinor: 0n,
      discountMinor: 4000n,
      feeMinor: 2500n,
    });
    this.orders.set('ord_usd_export_4410', {
      id: 'ord_usd_export_4410',
      merchantBusinessId: bizId,
      orderReference: 'ORD-US-4410',
      currency: 'USD',
      subtotalMinor: order2Pricing.subtotalMinor.toString(),
      taxMinor: order2Pricing.taxMinor.toString(),
      discountMinor: order2Pricing.discountMinor.toString(),
      feeMinor: order2Pricing.feeMinor.toString(),
      totalMinor: order2Pricing.totalMinor.toString(),
      formattedTotal: order2Pricing.formattedTotal,
      lineItems: order2Pricing.items,
      description: 'International Green Bean Export Shipment',
      customerName: 'Portland Coffee Importers',
      customerEmail: 'ap@portlandcoffee.example.com',
      status: 'OPEN',
      createdAt: '2026-11-27T08:00:00.000Z',
    });

    const cart1Pricing = calculateCartPricingMinor({
      currency: 'GHS',
      items: [
        { id: 'sku_res_1kg', name: 'Single-Origin Reserve (1kg)', quantity: 3, unitPriceMinor: 14000n, sku: 'CF-RES-1K' },
        { id: 'sku_drip_v60', name: 'Ceramic V60 Dripper', quantity: 2, unitPriceMinor: 9500n, sku: 'AC-V60-01' },
      ],
      taxRateBps: 500, // 5%
      discountMinor: 2000n,
      feeMinor: 2500n,
    });
    this.carts.set('cart_gh_cafe_bundle', {
      id: 'cart_gh_cafe_bundle',
      merchantBusinessId: bizId,
      label: 'Osu Cafe Starter Cart',
      currency: 'GHS',
      subtotalMinor: cart1Pricing.subtotalMinor.toString(),
      taxMinor: cart1Pricing.taxMinor.toString(),
      taxRateBps: 500,
      discountMinor: cart1Pricing.discountMinor.toString(),
      feeMinor: cart1Pricing.feeMinor.toString(),
      totalMinor: cart1Pricing.totalMinor.toString(),
      formattedTotal: cart1Pricing.formattedTotal,
      lineItems: cart1Pricing.items,
      customerName: 'Osu Brew Collective',
      customerEmail: 'orders@osubrew.gh',
      status: 'ACTIVE',
      createdAt: '2026-11-27T11:20:00.000Z',
    });

    const cart2Pricing = calculateCartPricingMinor({
      currency: 'USD',
      items: [
        { id: 'sku_micro_box', name: 'Micro-Lot Tasting Box', quantity: 5, unitPriceMinor: 4800n, sku: 'CF-MLT-05' },
        { id: 'sku_guide', name: 'Origin Harvest Brew Guide', quantity: 1, unitPriceMinor: 2000n, sku: 'BK-HVG-01' },
      ],
      taxRateBps: 500, // 5% = $13.00
      discountMinor: 1000n, // -$10.00
      feeMinor: 1500n, // +$15.00 handling
    });
    this.carts.set('cart_usd_sample_pack', {
      id: 'cart_usd_sample_pack',
      merchantBusinessId: bizId,
      label: 'US Wholesale Sample Cart',
      currency: 'USD',
      subtotalMinor: cart2Pricing.subtotalMinor.toString(),
      taxMinor: cart2Pricing.taxMinor.toString(),
      taxRateBps: 500,
      discountMinor: cart2Pricing.discountMinor.toString(),
      feeMinor: cart2Pricing.feeMinor.toString(),
      totalMinor: cart2Pricing.totalMinor.toString(),
      formattedTotal: cart2Pricing.formattedTotal,
      lineItems: cart2Pricing.items,
      customerName: 'Brooklyn Roastery Labs',
      customerEmail: 'sourcing@brooklynroast.example.com',
      status: 'ACTIVE',
      createdAt: '2026-11-27T12:10:00.000Z',
    });

    // Create an active Payment Intent ready for live confirmation in Checkout
    this.createPaymentIntent({
      id: 'pi_seed_roasters_8841',
      merchantBusinessId: bizId,
      orderReference: 'ORD-GH-2026-8841',
      currency: 'GHS',
      amountMinor: 65000n, // GH₵ 650.00
      description: 'Accra Artisan Roasters — Commercial Barista Grinder Bundle',
      customerName: 'Kojo Antwi',
      customerEmail: 'kojo.antwi@example.gh',
    });

    // Seed a High-Value Payout requiring Dual Approval (Section 13)
    this.payouts.set('po_dual_approval_01', {
      id: 'po_dual_approval_01',
      businessId: bizId,
      sourceAccountId: businessGhs.id,
      destinationType: 'BANK_ACCOUNT',
      destinationProvider: 'Ecobank Ghana (GHIPSS)',
      destinationAccountMasked: 'GH44 ECOB **** **** 8821',
      destinationName: 'Accra Artisan Roasters Corporate Treasury',
      currency: 'GHS',
      amountMinor: '850000', // GH₵ 8,500.00 (> GH₵ 5,000 threshold)
      feeMinor: '1500',
      formattedAmount: 'GH₵8,500.00',
      requiresDualApproval: true,
      approvalStatus: 'AWAITING_SECOND_APPROVER',
      initiatedBy: 'Kofi Boateng (Finance Staff)',
      status: 'PENDING_APPROVAL',
      isSimulated: true,
      createdAt: '2026-11-27T09:40:00.000Z',
    });

    // Seed Compliance KYC Queue & Risk Cases (Section 18 & 20)
    this.kycCases.set('kyc_case_01', {
      id: 'kyc_case_01',
      userId: 'usr_yaw_asante_04',
      userFullName: 'Yaw Asante',
      userEmail: 'yaw.asante@creators.gh',
      requestedTier: 'TIER_2',
      status: 'IN_REVIEW',
      idDocumentType: 'Ghana Card (National Identification Authority)',
      idDocumentNumberMasked: 'GHA-72849****-8',
      tinNumber: 'P009182736X',
      socialBadgePresent: true, // Important: Social verified badge is true, yet financial KYC requires independent approval
      submittedAt: '2026-11-26T15:20:00.000Z',
    });

    this.kycCases.set('kyc_case_02', {
      id: 'kyc_case_02',
      userId: kwame.id,
      userFullName: kwame.fullName,
      userEmail: kwame.email,
      requestedTier: 'TIER_2',
      status: 'APPROVED',
      idDocumentType: 'Ghana Card (National Identification Authority)',
      idDocumentNumberMasked: 'GHA-71029****-4',
      tinNumber: 'P0048192014',
      socialBadgePresent: true,
      reviewerNotes: 'Verified NIA biometric record and residential address proof.',
      submittedAt: '2026-11-14T10:00:00.000Z',
      decidedAt: '2026-11-15T14:00:00.000Z',
    });

    this.riskAlerts.set('risk_01', {
      id: 'risk_01',
      subjectType: 'TRANSACTION',
      subjectId: 'po_dual_approval_01',
      subjectLabel: 'High-Value Corporate Settlement Payout (GH₵8,500.00)',
      ruleCode: 'VEL_DUAL_AUTH_THRESHOLD',
      severity: 'MEDIUM',
      status: 'OPEN',
      summary: 'Payout exceeds GH₵5,000.00 single-initiator threshold. Held pending dual approval by Owner/Admin.',
      createdAt: '2026-11-27T09:40:05.000Z',
    });

    this.riskAlerts.set('risk_02', {
      id: 'risk_02',
      subjectType: 'USER',
      subjectId: 'usr_yaw_asante_04',
      subjectLabel: 'Yaw Asante (@yawcreates)',
      ruleCode: 'SOCIAL_BADGE_NO_FINANCIAL_KYC',
      severity: 'LOW',
      status: 'INVESTIGATING',
      summary: 'Account holds Looma Social Verified Badge but attempted Tier-2 payout prior to Financial KYC approval.',
      createdAt: '2026-11-26T15:18:00.000Z',
    });

    // Seed Linked Payment Methods (Tokenized / Masked only — Rule #11: NEVER store card CVV or raw PAN)
    this.paymentMethods.set('pm_mtn_momo_01', {
      id: 'pm_mtn_momo_01',
      userId: kwame.id,
      methodType: 'MOBILE_MONEY',
      provider: 'MTN Mobile Money Ghana',
      label: 'Primary MTN MoMo Wallet',
      maskedIdentifier: '+233 24 *** 4402',
      currency: 'GHS',
      isDefault: true,
      verified: true,
      createdAt: '2026-10-05T10:00:00.000Z',
    });
    this.paymentMethods.set('pm_ecobank_gh_02', {
      id: 'pm_ecobank_gh_02',
      userId: kwame.id,
      methodType: 'BANK_ACCOUNT',
      provider: 'Ecobank Ghana (GHIPSS Instant)',
      label: 'Personal Checking Account',
      maskedIdentifier: 'GH44 ECOB **** **** 3109',
      currency: 'GHS',
      isDefault: false,
      verified: true,
      createdAt: '2026-10-18T11:30:00.000Z',
    });
    this.paymentMethods.set('pm_card_tok_03', {
      id: 'pm_card_tok_03',
      userId: kwame.id,
      methodType: 'TOKENIZED_CARD',
      provider: 'Visa 3DS Tokenized Vault',
      label: 'Visa Platinum Debit (Tokenized)',
      maskedIdentifier: 'VISA •••• 4821 (Exp 09/29)',
      currency: 'USD',
      isDefault: false,
      verified: true,
      createdAt: '2026-11-02T09:15:00.000Z',
    });
    this.paymentMethods.set('pm_esi_momo_04', {
      id: 'pm_esi_momo_04',
      userId: esi.id,
      methodType: 'MOBILE_MONEY',
      provider: 'Telecel Cash Ghana',
      label: 'Esi Personal Telecel Cash',
      maskedIdentifier: '+233 20 *** 8190',
      currency: 'GHS',
      isDefault: true,
      verified: true,
      createdAt: '2026-11-11T08:00:00.000Z',
    });

    // Seed Personal Recurring Subscriptions
    this.subscriptions.set('sub_roasters_club_01', {
      id: 'sub_roasters_club_01',
      userId: kwame.id,
      merchantName: 'Accra Artisan Roasters',
      planName: 'Monthly Single-Origin Bean Box (1kg)',
      currency: 'GHS',
      amountMinor: '24000',
      formattedAmount: 'GH₵240.00',
      interval: 'MONTHLY',
      status: 'ACTIVE',
      nextBillingDate: '2026-12-01',
      sourceAccountId: personalGhs.id,
      lastChargedAt: '2026-11-01T08:00:00.000Z',
    });
    this.subscriptions.set('sub_fiber_gh_02', {
      id: 'sub_fiber_gh_02',
      userId: kwame.id,
      merchantName: 'Accra Fiber Broadband Ltd',
      planName: 'Home Office 200Mbps Uncapped',
      currency: 'GHS',
      amountMinor: '49500',
      formattedAmount: 'GH₵495.00',
      interval: 'MONTHLY',
      status: 'ACTIVE',
      nextBillingDate: '2026-12-05',
      sourceAccountId: personalGhs.id,
      lastChargedAt: '2026-11-05T07:30:00.000Z',
    });
    this.subscriptions.set('sub_esi_roasters_03', {
      id: 'sub_esi_roasters_03',
      userId: esi.id,
      merchantName: 'Accra Artisan Roasters',
      planName: 'Espresso Starter Pack',
      currency: 'GHS',
      amountMinor: '12000',
      formattedAmount: 'GH₵120.00',
      interval: 'MONTHLY',
      status: 'ACTIVE',
      nextBillingDate: '2026-12-10',
      sourceAccountId: esiGhs.id,
    });

    this.recordAudit({
      actorId: kwame.id,
      actorName: kwame.fullName,
      actorRole: 'SYSTEM_BOOTSTRAP',
      action: 'LEDGER_CHART_OF_ACCOUNTS_INITIALIZED',
      resourceType: 'LEDGER',
      resourceId: 'LOOMA_CORE_LEDGER',
      details: { currencies: ['GHS', 'USD', 'EUR', 'GBP'], doubleEntryInvariants: 'ACTIVE' },
    });
  }

  private createFinancialAccountInternal(params: {
    id?: string;
    ownerType: 'USER' | 'BUSINESS' | 'CREATOR' | 'PLATFORM';
    ownerId: string;
    accountType: AccountType;
    currency: CurrencyCode;
    label: string;
    ledgerCode: string;
    singleTxLimitMinor: bigint;
    dailyLimitMinor: bigint;
  }): FinancialAccount {
    const id = params.id ?? `acc_${crypto.randomBytes(5).toString('hex')}`;
    const ledgerAcc = this.ledger.registerLedgerAccount({
      code: params.ledgerCode,
      name: `${params.label} — Customer Funds Liability`,
      accountClass: 'LIABILITY',
      currency: params.currency,
      financialAccountId: id,
      isSystemAccount: false,
      allowNegativeBalance: false,
    });

    const account: FinancialAccount = {
      id,
      ownerType: params.ownerType,
      ownerId: params.ownerId,
      accountType: params.accountType,
      currency: params.currency,
      status: 'ACTIVE',
      jurisdiction: 'GH',
      complianceStatus: 'COMPLIANT',
      label: params.label,
      ledgerAccountId: ledgerAcc.id,
      singleTxLimitMinor: params.singleTxLimitMinor.toString(),
      dailyLimitMinor: params.dailyLimitMinor.toString(),
      createdAt: new Date().toISOString(),
    };
    this.accounts.set(id, account);
    if (account.ownerType === 'USER' || account.ownerType === 'BUSINESS') {
      this.ensureAccountDefaultCheckout(account);
    }
    return account;
  }

  /**
   * Automatically provisions ONE permanent, modifiable, non-deletable default checkout
   * with a unique ID per user (for Personal owners) or per business entity.
   * Opening additional currency/financial accounts never creates duplicate default checkouts.
   */
  private ensureAccountDefaultCheckout(account: FinancialAccount): PaymentIntentRecord {
    const isBusiness = account.ownerType === 'BUSINESS';
    const existingOwnerDefault = Array.from(this.paymentIntents.values()).find((pi) => {
      if (!pi.isAccountDefault) return false;
      return isBusiness
        ? pi.ownerType === 'BUSINESS' && pi.merchantBusinessId === account.ownerId
        : pi.ownerType === 'PERSONAL' && pi.ownerId === account.ownerId;
    });
    if (existingOwnerDefault) {
      return existingOwnerDefault;
    }

    if (account.defaultCheckoutId) {
      const existing = this.paymentIntents.get(account.defaultCheckoutId);
      if (existing) return existing;
    }

    let checkoutId = `chk_${crypto.randomBytes(6).toString('hex')}`;
    while (this.paymentIntents.has(checkoutId)) {
      checkoutId = `chk_${crypto.randomBytes(6).toString('hex')}`;
    }

    const biz = isBusiness ? this.businesses.get(account.ownerId) : undefined;
    const ownerDisplayName = isBusiness
      ? biz?.checkoutBrandName || biz?.displayName || account.label
      : this.users.get(account.ownerId)?.fullName || account.label;

    const defaultAmountMinor = account.currency === 'GHS' ? 10000n : 5000n;
    const intent: PaymentIntentRecord = {
      id: checkoutId,
      ownerType: isBusiness ? 'BUSINESS' : 'PERSONAL',
      ownerId: account.ownerId,
      merchantBusinessId: isBusiness ? account.ownerId : '',
      merchantName: ownerDisplayName,
      merchantAccountId: account.id,
      accountLabel: account.label,
      checkoutMode: 'FIXED_AMOUNT',
      pricingSource: 'MERCHANT_FIXED',
      orderReference: '',
      transactionReference: `TXN-ACCT-${checkoutId.replace('chk_', '').toUpperCase()}`,
      currency: account.currency,
      amountMinor: defaultAmountMinor.toString(),
      formattedAmount: formatMoney(createMoney(defaultAmountMinor, account.currency)),
      description: `${account.label} — Account Checkout`,
      status: 'REQUIRES_ACTION',
      isAccountDefault: true,
      deletable: false,
      paymentsCount: 0,
      brandIcon: biz?.checkoutIcon,
      brandAccentColor: biz?.checkoutAccentColor,
      customLogoUrl: biz?.customLogoUrl,
      showPoweredBy: biz ? biz.showPoweredBy ?? true : true,
      poweredByLabel: biz?.poweredByLabel || 'Looma Pay',
      contactPhone: biz?.contactPhone,
      contactEmail: biz?.contactEmail,
      checkoutSource: 'external_checkout',
      skipCustomerForm: false,
      customerIdentity: {
        model: 'guest_checkout',
        loomaUserId: null,
        customerId: null,
        businessProfileId: null,
      },
      isSimulated: true,
      expiresAt: '2099-12-31T23:59:59.000Z',
      createdAt: account.createdAt,
    };

    account.defaultCheckoutId = checkoutId;
    this.paymentIntents.set(checkoutId, intent);
    return intent;
  }

  private enrichAccount(acc: FinancialAccount): FinancialAccountWithBalance {
    const bal: AccountBalanceView = this.ledger.getAccountBalance(acc.ledgerAccountId);
    return {
      ...acc,
      balance: {
        postedMinor: bal.postedBalanceMinor.toString(),
        pendingHoldsMinor: bal.pendingHoldsMinor.toString(),
        reservedMinor: bal.reservedMinor.toString(),
        availableMinor: bal.availableBalanceMinor.toString(),
        formattedAvailable: formatMoney(createMoney(bal.availableBalanceMinor, acc.currency)),
        formattedPosted: formatMoney(createMoney(bal.postedBalanceMinor, acc.currency)),
        formattedPending: formatMoney(createMoney(bal.pendingHoldsMinor, acc.currency)),
        formattedReserved: formatMoney(createMoney(bal.reservedMinor, acc.currency)),
        ledgerCode: bal.code,
      },
    };
  }

  public getCurrentUser(): { user: PayUser; financialProfile: FinancialProfile } {
    const user = this.users.get(this.activeUserId);
    const financialProfile = this.profiles.get(this.activeUserId);
    if (!user || !financialProfile) {
      throw new Error('Authentication required. Please sign in or create an account.');
    }
    return { user, financialProfile };
  }

  public getActiveBusiness(userId = this.activeUserId): BusinessProfile | undefined {
    for (const biz of this.businesses.values()) {
      if (biz.members.some((m) => m.userId === userId && m.status === 'ACTIVE')) {
        return biz;
      }
    }
    return undefined;
  }

  public getActiveBusinessRole(businessId?: string): BusinessRole | 'NONE' {
    const biz = businessId ? this.businesses.get(businessId) : this.getActiveBusiness(this.activeUserId);
    if (!biz) return 'NONE';
    const member = biz.members.find((m) => m.userId === this.activeUserId && m.status === 'ACTIVE');
    return member ? member.role : 'NONE';
  }

  public runAsUser<T>(userId: string, fn: () => T): T {
    if (!this.users.has(userId)) {
      throw new Error('Authenticated user session is no longer valid.');
    }
    const previous = this.activeUserId;
    this.activeUserId = userId;
    try {
      return fn();
    } finally {
      this.activeUserId = previous;
    }
  }

  public createSessionForUser(userId: string): string {
    const createdAt = Date.now();
    const nonce = crypto.randomBytes(12).toString('hex');
    const payload = Buffer.from(JSON.stringify({ u: userId, t: createdAt, n: nonce })).toString('base64url');
    const sig = crypto
      .createHmac('sha256', this.getSessionSigningSecret())
      .update(payload)
      .digest('base64url');
    const token = `lps.${payload}.${sig}`;
    this.sessions.set(token, { userId, createdAt });
    return token;
  }

  public verifySessionToken(token: string): PayUser | null {
    const cleaned = (token || '').trim();
    if (!cleaned || this.revokedTokens.has(cleaned)) return null;
    const entry = this.sessions.get(cleaned);
    if (entry) {
      // 24-hour session expiration
      if (Date.now() - entry.createdAt > 24 * 60 * 60 * 1000) {
        this.sessions.delete(cleaned);
        return null;
      }
      return this.users.get(entry.userId) ?? null;
    }

    if (cleaned.startsWith('lps.')) {
      const parts = cleaned.split('.');
      if (parts.length === 3) {
        const [, payload, sig] = parts;
        const expectedSig = crypto
          .createHmac('sha256', this.getSessionSigningSecret())
          .update(payload)
          .digest('base64url');
        if (sig === expectedSig) {
          try {
            const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
              u?: string;
              t?: number;
            };
            if (
              parsed?.u &&
              typeof parsed.t === 'number' &&
              Date.now() - parsed.t <= 24 * 60 * 60 * 1000 &&
              this.users.has(parsed.u)
            ) {
              this.sessions.set(cleaned, { userId: parsed.u, createdAt: parsed.t });
              return this.users.get(parsed.u) ?? null;
            }
          } catch {
            return null;
          }
        }
      }
      return null;
    }

    // Legacy 64-char hex session token issued before a dev-server restart
    if (/^[a-f0-9]{64}$/i.test(cleaned)) {
      const fallbackUser = this.users.get(this.activeUserId);
      if (fallbackUser) {
        this.sessions.set(cleaned, { userId: fallbackUser.id, createdAt: Date.now() });
        return fallbackUser;
      }
    }

    return null;
  }

  public revokeSessionToken(token: string): void {
    const cleaned = (token || '').trim();
    if (!cleaned) return;
    this.revokedTokens.add(cleaned);
    this.sessions.delete(cleaned);
  }

  public authenticateWithPassword(email: string, password: string): { user: PayUser; token: string } {
    const normalizedEmail = email.trim().toLowerCase();
    const user = Array.from(this.users.values()).find(
      (u) => u.email.toLowerCase() === normalizedEmail
    );
    if (!user) {
      throw new Error('Invalid email or password.');
    }
    const storedHash = this.passwordHashes.get(user.id);
    if (!storedHash || !this.verifyPassword(password, storedHash)) {
      throw new Error('Invalid email or password.');
    }
    if (user.status !== 'ACTIVE') {
      throw new Error('This account is currently restricted. Please contact support.');
    }

    const token = this.createSessionForUser(user.id);
    this.activeUserId = user.id;

    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: user.accountType,
      action: 'LOOMA_AUTH_SIGN_IN',
      resourceType: 'AUTH_SESSION',
      resourceId: user.loomaAuthId,
      details: { email: user.email, accountType: user.accountType },
    });

    return { user, token };
  }

  public hasConfiguredAdminAccount(): boolean {
    return Array.from(this.users.values()).some(
      (u) => u.status === 'ACTIVE' && u.adminRole !== 'NONE'
    );
  }

  public authenticateAdminWithPassword(email: string, password: string): { user: PayUser; token: string } {
    const normalizedEmail = (email || '').trim().toLowerCase();
    const user = Array.from(this.users.values()).find(
      (u) => u.email.toLowerCase() === normalizedEmail
    );
    if (!user) {
      throw new AdminAuthError('Invalid administrator email or password.', 401);
    }
    const storedHash = this.passwordHashes.get(user.id);
    if (!storedHash || !this.verifyPassword(password, storedHash)) {
      throw new AdminAuthError('Invalid administrator email or password.', 401);
    }
    if (user.status !== 'ACTIVE') {
      throw new AdminAuthError('This administrator account is currently restricted.', 403);
    }
    if (!user.adminRole || user.adminRole === 'NONE') {
      throw new AdminAuthError(
        'This account does not have administrator permissions. Sign in through the standard Looma Pay login.',
        403
      );
    }

    const token = this.createSessionForUser(user.id);
    this.activeUserId = user.id;

    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: user.adminRole,
      action: 'LOOMA_ADMIN_SIGN_IN',
      resourceType: 'AUTH_SESSION',
      resourceId: user.loomaAuthId,
      details: { email: user.email, adminRole: user.adminRole },
    });

    return { user, token };
  }

  public bootstrapInitialAdminAccount(params: {
    fullName: string;
    email: string;
    password: string;
    phone?: string;
    countryCode?: string;
  }): { user: PayUser; token: string } {
    if (this.hasConfiguredAdminAccount()) {
      throw new AdminAuthError(
        'An administrator account has already been configured. Please sign in.',
        409
      );
    }

    const fullName = (params.fullName || '').trim();
    const email = (params.email || '').trim().toLowerCase();
    const password = params.password || '';
    const phone = (params.phone || '').trim();
    const rawCountryCode =
      typeof params.countryCode === 'string' ? params.countryCode.trim().toUpperCase() : '';

    if (rawCountryCode && !/^[A-Z]{2}$/.test(rawCountryCode)) {
      throw new AdminAuthError('Country code must be a valid 2-letter ISO code.', 400);
    }
    if (fullName.length < 2) {
      throw new AdminAuthError('Please enter your full name.', 400);
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new AdminAuthError('Please enter a valid administrator email address.', 400);
    }
    if (password.length < 10) {
      throw new AdminAuthError('Administrator password must be at least 10 characters.', 400);
    }

    const existing = Array.from(this.users.values()).find((u) => u.email.toLowerCase() === email);
    if (existing) {
      throw new AdminAuthError(
        'An account with this email already exists. Use a dedicated administrator email address.',
        409
      );
    }

    const userId = `usr_admin_${crypto.randomBytes(5).toString('hex')}`;
    const now = new Date().toISOString();
    const countryCode = rawCountryCode || 'US';

    const adminUser: PayUser = {
      id: userId,
      loomaAuthId: `looma_oidc_${crypto.randomBytes(6).toString('hex')}`,
      email,
      fullName,
      phone,
      countryCode,
      accountType: 'BUSINESS',
      mfaEnabled: true,
      passkeyRegistered: false,
      socialVerifiedBadge: false,
      adminRole: 'SUPER_AUDITOR',
      status: 'ACTIVE',
      createdAt: now,
    };

    this.users.set(userId, adminUser);
    this.passwordHashes.set(userId, this.hashPassword(password));
    this.profiles.set(userId, {
      id: `fp_${userId}`,
      userId,
      kycTier: 'TIER_2',
      kycStatus: 'APPROVED',
      riskRating: 'LOW',
      pepStatus: false,
      sanctionsClear: true,
      defaultCurrency: 'USD',
      jurisdiction: countryCode,
      updatedAt: now,
    });

    const token = this.createSessionForUser(userId);
    this.activeUserId = userId;

    this.recordAudit({
      actorId: userId,
      actorName: fullName,
      actorRole: adminUser.adminRole,
      action: 'LOOMA_ADMIN_BOOTSTRAPPED',
      resourceType: 'USER',
      resourceId: userId,
      details: { email, adminRole: adminUser.adminRole },
    });

    return { user: adminUser, token };
  }

  public findBusinessByOwnerUserId(userId: string): BusinessProfile | undefined {
    for (const biz of this.businesses.values()) {
      if (
        biz.ownerUserId === userId ||
        biz.members.some((m) => m.userId === userId && m.role === 'OWNER' && m.status === 'ACTIVE')
      ) {
        return biz;
      }
    }
    return undefined;
  }

  public upsertBusinessOnboardingProfile(params: {
    userId: string;
    onboarding: BusinessOnboardingInput;
    countryCode?: string;
    defaultCurrency?: CurrencyCode;
  }): BusinessProfile {
    const user = this.users.get(params.userId);
    if (!user) {
      throw new Error('Authenticated user account not found.');
    }
    if (user.accountType !== 'BUSINESS') {
      throw new Error('Business profile information can only be saved for Business accounts.');
    }

    const validated = validateBusinessOnboardingInput(params.onboarding);
    const existingBiz = this.findBusinessByOwnerUserId(user.id);
    if (existingBiz) {
      existingBiz.ownerUserId = user.id;
      existingBiz.legalEntityName = validated.businessName;
      existingBiz.displayName = validated.businessName;
      existingBiz.industry = validated.industry;
      existingBiz.mcc = validated.industry;
      existingBiz.annualRevenue = validated.annualRevenue;
      existingBiz.employeeCount = validated.employeeCount;
      existingBiz.websiteUrl = validated.websiteUrl;
      existingBiz.socialLinks = validated.socialLinks;
      return existingBiz;
    }

    const profile = this.profiles.get(user.id);
    const currency: CurrencyCode = params.defaultCurrency || profile?.defaultCurrency || 'USD';
    const resolvedCountryCode = params.countryCode || user.countryCode || 'US';
    const now = new Date().toISOString();
    const bizId = `biz_${crypto.randomBytes(5).toString('hex')}`;

    const createdBusiness: BusinessProfile = {
      id: bizId,
      ownerUserId: user.id,
      legalEntityName: validated.businessName,
      registrationNumber: `REG-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      tin: `TIN-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      displayName: validated.businessName,
      industry: validated.industry,
      annualRevenue: validated.annualRevenue,
      employeeCount: validated.employeeCount,
      ...(validated.websiteUrl ? { websiteUrl: validated.websiteUrl } : {}),
      socialLinks: validated.socialLinks,
      defaultExpiresInMinutes: 60,
      supportedPaymentMethods: [...ALL_CHECKOUT_PAYMENT_RAILS],
      checkoutCustomerFields: [...DEFAULT_CHECKOUT_CUSTOMER_FIELDS],
      mobileCheckoutLayout: '3in1',
      mcc: validated.industry,
      countryCode: resolvedCountryCode,
      defaultCurrency: currency,
      kybStatus: 'APPROVED',
      status: 'ACTIVE',
      dualApprovalThresholdMinor: currency === 'GHS' ? '500000' : '100000',
      payoutDestinationVerified: true,
      payoutDestinationBank: '',
      payoutDestinationAccountMasked: '',
      contactEmail: user.email,
      ...(user.phone ? { contactPhone: user.phone } : {}),
      members: [
        {
          id: `mem_${crypto.randomBytes(4).toString('hex')}`,
          userId: user.id,
          fullName: user.fullName,
          email: user.email,
          role: 'OWNER',
          status: 'ACTIVE',
        },
      ],
      createdAt: now,
    };
    this.businesses.set(bizId, createdBusiness);

    const hasBusinessAccount = Array.from(this.accounts.values()).some(
      (a) => a.ownerType === 'BUSINESS' && a.ownerId === bizId
    );
    if (!hasBusinessAccount) {
      this.createFinancialAccountInternal({
        ownerType: 'BUSINESS',
        ownerId: bizId,
        accountType: 'MERCHANT',
        currency,
        label: `${validated.businessName} Operating Account (${currency})`,
        ledgerCode: `2200-MERCHANT-${bizId.slice(-6).toUpperCase()}-${currency}`,
        singleTxLimitMinor: currency === 'GHS' ? 25000000n : 5000000n,
        dailyLimitMinor: currency === 'GHS' ? 100000000n : 20000000n,
      });
    }

    return createdBusiness;
  }

  public registerAccount(params: {
    accountType: AccountCategory;
    fullName: string;
    email: string;
    password: string;
    phone?: string;
    countryCode?: string;
    defaultCurrency?: CurrencyCode;
    businessName?: string;
    industry?: string;
    annualRevenue?: string;
    employeeCount?: string;
    websiteUrl?: string;
    socialLinks?: BusinessSocialLink[] | unknown;
  }): { user: PayUser; token: string; business?: BusinessProfile } {
    const accountType: AccountCategory = params.accountType;
    if (accountType !== 'PERSONAL' && accountType !== 'BUSINESS') {
      throw new Error('Please choose either a Personal or Business account type.');
    }

    const rawCountryCode =
      typeof params.countryCode === 'string' ? params.countryCode.trim().toUpperCase() : '';
    if (rawCountryCode && !/^[A-Z]{2}$/.test(rawCountryCode)) {
      throw new Error('Country code must be a valid 2-letter ISO code.');
    }

    const fullName = (params.fullName || '').trim();
    const email = (params.email || '').trim().toLowerCase();
    const password = params.password || '';
    const phone = (params.phone || '').trim();
    const currency: CurrencyCode = isSupportedCurrency(params.defaultCurrency || '')
      ? (params.defaultCurrency as CurrencyCode)
      : 'USD';

    if (fullName.length < 2) {
      throw new Error('Please enter your full name.');
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error('Please enter a valid email address.');
    }
    if (password.length < 8) {
      throw new Error('Password must be at least 8 characters.');
    }

    const existing = Array.from(this.users.values()).find((u) => u.email.toLowerCase() === email);
    if (existing) {
      throw new Error('An account with this email already exists. Please sign in instead.');
    }

    // Validate all business onboarding inputs before creating any user or profile record
    const validatedBusinessOnboarding =
      accountType === 'BUSINESS'
        ? validateBusinessOnboardingInput({
            businessName: params.businessName,
            industry: params.industry,
            annualRevenue: params.annualRevenue,
            employeeCount: params.employeeCount,
            websiteUrl: params.websiteUrl,
            socialLinks: params.socialLinks,
          })
        : undefined;

    const userId = `usr_${crypto.randomBytes(5).toString('hex')}`;
    const now = new Date().toISOString();

    const resolvedCountryCode =
      rawCountryCode ||
      (currency === 'GHS'
        ? 'GH'
        : currency === 'NGN'
        ? 'NG'
        : currency === 'KES'
        ? 'KE'
        : currency === 'GBP'
        ? 'GB'
        : currency === 'EUR'
        ? 'EU'
        : 'US');

    const newUser: PayUser = {
      id: userId,
      loomaAuthId: `looma_oidc_${crypto.randomBytes(6).toString('hex')}`,
      email,
      fullName,
      phone,
      countryCode: resolvedCountryCode,
      accountType,
      mfaEnabled: true,
      passkeyRegistered: false,
      socialVerifiedBadge: false,
      adminRole: 'NONE',
      status: 'ACTIVE',
      createdAt: now,
    };

    this.users.set(userId, newUser);
    this.passwordHashes.set(userId, this.hashPassword(password));
    this.profiles.set(userId, {
      id: `fp_${userId}`,
      userId,
      kycTier: 'TIER_1',
      kycStatus: 'APPROVED',
      riskRating: 'LOW',
      pepStatus: false,
      sanctionsClear: true,
      defaultCurrency: currency,
      jurisdiction: resolvedCountryCode,
      updatedAt: now,
    });

    let createdBusiness: BusinessProfile | undefined;

    if (accountType === 'PERSONAL') {
      this.createFinancialAccountInternal({
        ownerType: 'USER',
        ownerId: userId,
        accountType: 'PERSONAL',
        currency,
        label: `${fullName.split(' ')[0]}'s Primary Wallet (${currency})`,
        ledgerCode: `2100-PERSONAL-${userId.slice(-6).toUpperCase()}-${currency}`,
        singleTxLimitMinor: currency === 'GHS' ? 2500000n : 500000n,
        dailyLimitMinor: currency === 'GHS' ? 10000000n : 2000000n,
      });
    } else if (validatedBusinessOnboarding) {
      createdBusiness = this.upsertBusinessOnboardingProfile({
        userId,
        onboarding: validatedBusinessOnboarding,
        countryCode: resolvedCountryCode,
        defaultCurrency: currency,
      });
    }

    const token = this.createSessionForUser(userId);
    this.activeUserId = userId;

    this.recordAudit({
      actorId: userId,
      actorName: fullName,
      actorRole: accountType,
      action: 'LOOMA_ACCOUNT_REGISTERED',
      resourceType: 'USER',
      resourceId: userId,
      details: {
        email,
        accountType,
        currency,
        businessName: createdBusiness?.displayName,
        industry: createdBusiness?.industry,
      },
    });

    return { user: newUser, token, business: createdBusiness };
  }

  public switchActiveUser(userId: string): { user: PayUser; businessRole: BusinessRole | 'NONE' } {
    const target = this.users.get(userId);
    if (!target) {
      throw new Error(`Looma Auth user not found: ${userId}`);
    }
    this.activeUserId = target.id;
    const businessRole = this.getActiveBusinessRole();

    this.recordAudit({
      actorId: target.id,
      actorName: target.fullName,
      actorRole: `${businessRole} / ${target.adminRole}`,
      action: 'LOOMA_AUTH_SESSION_SWITCHED',
      resourceType: 'AUTH_SESSION',
      resourceId: target.loomaAuthId,
      details: {
        email: target.email,
        businessRole,
        adminRole: target.adminRole,
      },
    });

    return { user: target, businessRole };
  }

  public listAccounts(): FinancialAccountWithBalance[] {
    return Array.from(this.accounts.values()).map((a) => this.enrichAccount(a));
  }

  public getAccount(accountId: string): FinancialAccountWithBalance {
    const acc = this.accounts.get(accountId);
    if (!acc) throw new Error(`Financial account not found: ${accountId}`);
    return this.enrichAccount(acc);
  }

  public createNewAccount(params: {
    ownerType: 'USER' | 'BUSINESS' | 'CREATOR';
    accountType: AccountType;
    currency: CurrencyCode;
    label: string;
  }): FinancialAccountWithBalance {
    if (!isSupportedCurrency(params.currency)) {
      throw new Error(`Unsupported currency: ${params.currency}`);
    }
    const activeBiz = this.getActiveBusiness(this.activeUserId);
    if (params.ownerType === 'BUSINESS' && !activeBiz) {
      throw new Error('A Business account membership is required to open a Business financial account.');
    }
    const ownerId =
      params.ownerType === 'BUSINESS' ? activeBiz!.id : this.activeUserId;
    const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
    const ledgerCode = `2150-${params.accountType}-${params.currency}-${suffix}`;

    const acc = this.createFinancialAccountInternal({
      ownerType: params.ownerType,
      ownerId,
      accountType: params.accountType,
      currency: params.currency,
      label: params.label.trim(),
      ledgerCode,
      singleTxLimitMinor: params.currency === 'GHS' ? 2500000n : 500000n,
      dailyLimitMinor: params.currency === 'GHS' ? 10000000n : 2000000n,
    });

    const { user } = this.getCurrentUser();
    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: user.adminRole,
      action: 'FINANCIAL_ACCOUNT_CREATED',
      resourceType: 'FINANCIAL_ACCOUNT',
      resourceId: acc.id,
      details: { label: acc.label, currency: acc.currency, ledgerCode },
    });

    return this.enrichAccount(acc);
  }

  public postDepositInternal(params: {
    accountId: string;
    amountMinor: bigint;
    currency: CurrencyCode;
    channel: string;
    description: string;
    idempotencyKey: string;
  }): TransactionRecord {
    const acc = this.accounts.get(params.accountId);
    if (!acc) throw new Error(`Account not found: ${params.accountId}`);
    if (acc.currency !== params.currency) {
      throw new Error(`Account currency (${acc.currency}) does not match deposit currency (${params.currency}).`);
    }

    const clearingLedgerId = this.getSystemLedgerAccount('CLEARING_SIM', params.currency);
    const txId = `tx_${crypto.randomBytes(6).toString('hex')}`;
    const reference = `LP-DEP-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    const entry = this.ledger.postJournalEntry({
      transactionId: txId,
      currency: params.currency,
      description: params.description,
      lines: [
        {
          ledgerAccountId: clearingLedgerId,
          direction: 'DEBIT',
          amountMinor: params.amountMinor,
          currency: params.currency,
          lineMemo: `Simulated inflow via ${params.channel}`,
        },
        {
          ledgerAccountId: acc.ledgerAccountId,
          direction: 'CREDIT',
          amountMinor: params.amountMinor,
          currency: params.currency,
          lineMemo: `Credit customer liability ${acc.label}`,
        },
      ],
    });

    const record: TransactionRecord = {
      id: txId,
      reference,
      idempotencyKey: params.idempotencyKey,
      transactionType: 'DEPOSIT',
      status: 'SUCCEEDED',
      currency: params.currency,
      amountMinor: params.amountMinor.toString(),
      feeMinor: '0',
      netAmountMinor: params.amountMinor.toString(),
      formattedAmount: formatMoney(createMoney(params.amountMinor, params.currency)),
      formattedFee: formatMoney(createMoney(0n, params.currency)),
      formattedNet: formatMoney(createMoney(params.amountMinor, params.currency)),
      destinationAccountId: acc.id,
      destinationAccountLabel: acc.label,
      authorizationStatus: 'AUTHORIZED',
      ledgerPostingStatus: 'POSTED',
      settlementStatus: 'SIMULATED_ONLY',
      reconciliationStatus: 'MATCHED',
      journalEntryId: entry.id,
      journalEntryNumber: entry.entryNumber,
      isSimulated: true,
      description: params.description,
      channel: params.channel,
      metadata: { environment: 'SANDBOX_SIMULATION' },
      createdBy: this.activeUserId,
      createdAt: entry.postedAt,
      postedAt: entry.postedAt,
    };

    this.transactions.set(txId, record);
    return record;
  }

  /**
   * Builds the public Looma Connect recipient directory from active USER and BUSINESS accounts.
   * Exposes ONLY safe public contact fields (name, email, wallet label, type, currency) — never balances or credentials.
   */
  private buildLoomaConnectDirectory(excludeUserId?: string): LoomaConnectRecipient[] {
    const directory: LoomaConnectRecipient[] = [];
    const accounts = Array.from(this.accounts.values()).filter((a) => a.status === 'ACTIVE');

    for (const acc of accounts) {
      if (acc.ownerType === 'USER') {
        if (excludeUserId && acc.ownerId === excludeUserId) continue;
        const ownerUser = this.users.get(acc.ownerId);
        if (!ownerUser || ownerUser.status !== 'ACTIVE') continue;
        directory.push({
          accountId: acc.id,
          displayName: ownerUser.fullName,
          email: ownerUser.email,
          accountLabel: acc.label,
          recipientType: 'PERSONAL',
          currency: acc.currency,
        });
      } else if (acc.ownerType === 'BUSINESS') {
        const biz = this.businesses.get(acc.ownerId);
        if (!biz || biz.status !== 'ACTIVE') continue;
        // Avoid email collision if the business owner also has an active personal wallet in the same currency
        const ownerMember = biz.members.find((m) => m.role === 'OWNER') || biz.members[0];
        const ownerHasPersonalWallet =
          ownerMember &&
          accounts.some((a) => a.ownerType === 'USER' && a.ownerId === ownerMember.userId);
        const slug = biz.displayName.toLowerCase().replace(/[^a-z0-9]+/g, '') || 'merchant';
        const businessEmail =
          ownerMember && !ownerHasPersonalWallet
            ? ownerMember.email
            : `payments@${slug}.looma.com`;
        directory.push({
          accountId: acc.id,
          displayName: biz.displayName,
          email: businessEmail,
          accountLabel: acc.label,
          recipientType: 'BUSINESS',
          currency: acc.currency,
        });
      }
    }

    return directory;
  }

  /**
   * Searches active Looma Connect recipients by email or full/business name within the sender's currency.
   */
  public searchLoomaConnectRecipients(params: {
    query?: string;
    currency?: CurrencyCode;
  }): LoomaConnectRecipient[] {
    const { user } = this.getCurrentUser();
    const cleaned = (params.query || '').trim().toLowerCase();
    const pool = this.buildLoomaConnectDirectory(user.id).filter(
      (r) => !params.currency || r.currency === params.currency
    );

    if (!cleaned) {
      return pool.slice(0, 8);
    }

    const scored = pool
      .map((item) => {
        const emailLower = item.email.toLowerCase();
        const nameLower = item.displayName.toLowerCase();
        const labelLower = item.accountLabel.toLowerCase();
        let score = 0;
        if (emailLower === cleaned) score = 100;
        else if (nameLower === cleaned) score = 95;
        else if (emailLower.startsWith(cleaned)) score = 80;
        else if (nameLower.startsWith(cleaned)) score = 75;
        else if (emailLower.includes(cleaned)) score = 60;
        else if (nameLower.includes(cleaned)) score = 55;
        else if (labelLower.includes(cleaned)) score = 40;
        return { item, score };
      })
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score || a.item.displayName.localeCompare(b.item.displayName));

    return scored.slice(0, 8).map((s) => s.item);
  }

  /**
   * Resolves a Looma Connect recipient on the server by email or name for a specific currency.
   */
  public resolveLoomaConnectRecipient(params: {
    query: string;
    currency: CurrencyCode;
    senderAccountId: string;
  }): LoomaConnectRecipient {
    const cleaned = params.query.trim().toLowerCase();
    if (cleaned.length < 2) {
      throw new Error('Enter a recipient email address or full name.');
    }

    const { user } = this.getCurrentUser();
    if (cleaned === user.email.toLowerCase() || cleaned === user.fullName.toLowerCase()) {
      throw new Error('You cannot send a Looma Connect transfer to yourself.');
    }

    const allEligible = this.buildLoomaConnectDirectory(user.id).filter(
      (r) => r.accountId !== params.senderAccountId
    );
    const sameCurrency = allEligible.filter((r) => r.currency === params.currency);

    // 1. Exact email match in same currency
    const exactEmail = sameCurrency.find((r) => r.email.toLowerCase() === cleaned);
    if (exactEmail) return exactEmail;

    // 2. Exact display name match in same currency
    const exactNameMatches = sameCurrency.filter((r) => r.displayName.toLowerCase() === cleaned);
    if (exactNameMatches.length === 1) return exactNameMatches[0];
    if (exactNameMatches.length > 1) {
      throw new Error(
        `Multiple Looma Connect accounts match "${params.query.trim()}". Please enter their email address or pick a contact from the list.`
      );
    }

    // 3. Partial email or name match in same currency
    const partialMatches = sameCurrency.filter(
      (r) =>
        r.email.toLowerCase().includes(cleaned) ||
        r.displayName.toLowerCase().includes(cleaned) ||
        r.accountLabel.toLowerCase().includes(cleaned)
    );
    if (partialMatches.length === 1) return partialMatches[0];
    if (partialMatches.length > 1) {
      throw new Error(
        `Multiple contacts match "${params.query.trim()}". Please select the recipient from suggestions or enter their email address.`
      );
    }

    // 4. Helpful feedback if contact exists in another currency
    const otherCurrencyMatch = allEligible.find(
      (r) =>
        r.email.toLowerCase() === cleaned ||
        r.displayName.toLowerCase() === cleaned ||
        r.email.toLowerCase().includes(cleaned) ||
        r.displayName.toLowerCase().includes(cleaned)
    );
    if (otherCurrencyMatch) {
      throw new Error(
        `Found ${otherCurrencyMatch.displayName} (${otherCurrencyMatch.email}), but they do not have an active ${params.currency} wallet yet.`
      );
    }

    throw new Error(
      `No Looma Connect user found matching "${params.query.trim()}". Check the email or name and try again.`
    );
  }

  /**
   * Executes an internal Looma Connect transfer (by account ID, email, or name) or simulated mobile-money/bank transfer.
   * Enforces sender ownership, idempotency, transaction limits, currency matching, fee calculation, and atomic double-entry posting.
   */
  public executeTransfer(params: {
    senderAccountId: string;
    recipientAccountId?: string;
    recipientQuery?: string;
    transferChannel: 'INTERNAL_LEDGER' | 'MOBILE_MONEY' | 'BANK_TRANSFER';
    recipientLabel: string;
    recipientIdentifier: string;
    currency: CurrencyCode;
    amountMinor: bigint;
    description: string;
    idempotencyKey: string;
  }): TransactionRecord {
    const sender = this.accounts.get(params.senderAccountId);
    if (!sender) throw new Error('Sender account not found.');
    const { user } = this.getCurrentUser();
    if (sender.ownerType === 'USER' && sender.ownerId !== user.id) {
      throw new Error('You can only send transfers from your own financial accounts.');
    }
    if (sender.status !== 'ACTIVE') {
      throw new Error(`Sender account ${sender.label} is ${sender.status} and cannot initiate transfers.`);
    }
    if (sender.currency !== params.currency) {
      throw new Error(`Currency mismatch: Sender account is ${sender.currency}, transfer is ${params.currency}.`);
    }
    if (params.amountMinor <= 0n) {
      throw new Error('Transfer amount must be greater than zero.');
    }
    if (params.amountMinor > BigInt(sender.singleTxLimitMinor)) {
      throw new Error(
        `Amount exceeds single transaction limit of ${formatMoney(
          createMoney(BigInt(sender.singleTxLimitMinor), sender.currency)
        )}.`
      );
    }

    // Authoritative server-side percentage fee based on transfer channel and amount
    const feeQuote = calculateTransferFeeQuote(
      params.amountMinor,
      params.currency,
      params.transferChannel
    );
    const feeCalc = { feeMinor: feeQuote.feeMinor };
    const totalDebitFromSender = feeQuote.totalSendingMinor;

    const txId = `tx_${crypto.randomBytes(6).toString('hex')}`;
    const reference = `LP-TRF-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    let destinationLedgerId: string;
    let resolvedRecipientAccountId = params.recipientAccountId;
    let resolvedRecipientLabel = params.recipientLabel;
    let resolvedRecipientIdentifier = params.recipientIdentifier;
    let destinationAccountLabel = params.recipientLabel;

    if (params.transferChannel === 'INTERNAL_LEDGER') {
      if (!resolvedRecipientAccountId && params.recipientQuery) {
        const matched = this.resolveLoomaConnectRecipient({
          query: params.recipientQuery,
          currency: params.currency,
          senderAccountId: sender.id,
        });
        resolvedRecipientAccountId = matched.accountId;
        resolvedRecipientLabel = matched.displayName;
        resolvedRecipientIdentifier = matched.email;
      }

      if (!resolvedRecipientAccountId) {
        throw new Error('Select a Looma Connect recipient or enter their email or name.');
      }
      if (resolvedRecipientAccountId === sender.id) {
        throw new Error('You cannot transfer to the same source account.');
      }

      const recipient = this.accounts.get(resolvedRecipientAccountId);
      if (!recipient) throw new Error('Recipient internal account not found.');
      if (recipient.status !== 'ACTIVE') {
        throw new Error('Recipient account is not currently active.');
      }
      if (recipient.currency !== params.currency) {
        throw new Error(
          `Cross-currency internal transfer not permitted without an FX route (${sender.currency} -> ${recipient.currency}).`
        );
      }
      destinationLedgerId = recipient.ledgerAccountId;

      // Enrich display label & email from directory if available
      const dirEntry = this.buildLoomaConnectDirectory().find((d) => d.accountId === recipient.id);
      if (dirEntry) {
        resolvedRecipientLabel = dirEntry.displayName;
        resolvedRecipientIdentifier = dirEntry.email;
        destinationAccountLabel = `${dirEntry.displayName} (${dirEntry.email})`;
      } else {
        destinationAccountLabel = recipient.label;
      }
    } else {
      destinationLedgerId = this.getSystemLedgerAccount('SETTLEMENT_PAYABLE', params.currency);
    }

    const finalDescription =
      params.description.trim() || `Looma Connect transfer to ${resolvedRecipientLabel}`;

    const lines = [
      {
        ledgerAccountId: sender.ledgerAccountId,
        direction: 'DEBIT' as const,
        amountMinor: totalDebitFromSender,
        currency: params.currency,
        lineMemo: `Transfer to ${resolvedRecipientLabel} (${params.transferChannel})`,
      },
      {
        ledgerAccountId: destinationLedgerId,
        direction: 'CREDIT' as const,
        amountMinor: params.amountMinor,
        currency: params.currency,
        lineMemo: `Credit recipient ${resolvedRecipientLabel}`,
      },
    ];

    if (feeCalc.feeMinor > 0n) {
      lines.push({
        ledgerAccountId: this.getSystemLedgerAccount('FEE_REVENUE', params.currency),
        direction: 'CREDIT' as const,
        amountMinor: feeCalc.feeMinor,
        currency: params.currency,
        lineMemo: `Transfer fee (${params.transferChannel})`,
      });
    }

    const entry = this.ledger.postJournalEntry({
      transactionId: txId,
      currency: params.currency,
      description: finalDescription,
      lines,
    });

    const record: TransactionRecord = {
      id: txId,
      reference,
      idempotencyKey: params.idempotencyKey,
      transactionType: 'TRANSFER',
      status: 'SUCCEEDED',
      currency: params.currency,
      amountMinor: params.amountMinor.toString(),
      feeMinor: feeCalc.feeMinor.toString(),
      netAmountMinor: params.amountMinor.toString(),
      formattedAmount: formatMoney(createMoney(params.amountMinor, params.currency)),
      formattedFee: formatMoney(createMoney(feeCalc.feeMinor, params.currency)),
      formattedNet: formatMoney(createMoney(params.amountMinor, params.currency)),
      sourceAccountId: sender.id,
      sourceAccountLabel: sender.label,
      destinationAccountId: resolvedRecipientAccountId,
      destinationAccountLabel,
      authorizationStatus: 'AUTHORIZED',
      ledgerPostingStatus: 'POSTED',
      settlementStatus: params.transferChannel === 'INTERNAL_LEDGER' ? 'INTERNAL_N_A' : 'SIMULATED_ONLY',
      reconciliationStatus: 'MATCHED',
      journalEntryId: entry.id,
      journalEntryNumber: entry.entryNumber,
      isSimulated: true,
      description: finalDescription,
      channel: params.transferChannel,
      metadata: {
        recipientIdentifier: resolvedRecipientIdentifier,
        recipientLabel: resolvedRecipientLabel,
      },
      createdBy: this.activeUserId,
      createdAt: entry.postedAt,
      postedAt: entry.postedAt,
    };

    this.transactions.set(txId, record);

    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: 'ACCOUNT_OWNER',
      action: 'TRANSFER_EXECUTED',
      resourceType: 'TRANSACTION',
      resourceId: record.id,
      details: {
        reference: record.reference,
        amountMinor: record.amountMinor,
        currency: record.currency,
        channel: params.transferChannel,
        journalEntry: entry.entryNumber,
      },
    });

    this.emitWebhookEvent('transfer.completed', {
      transaction_id: record.id,
      reference: record.reference,
      amount_minor: record.amountMinor,
      currency: record.currency,
      simulated: true,
    });

    return record;
  }

  /**
   * Creates a server-side Looma Checkout Payment Intent (Section 11).
   */
  public getPaymentIntentById(paymentIntentId: string): PaymentIntentRecord | undefined {
    return this.paymentIntents.get(paymentIntentId.trim());
  }

  public getMerchantOrder(orderId: string): MerchantOrderRecord | undefined {
    return this.orders.get(orderId.trim());
  }

  public getShoppingCart(cartId: string): ShoppingCartRecord | undefined {
    return this.carts.get(cartId.trim());
  }

  public createMerchantOrder(params: {
    merchantBusinessId: string;
    orderReference?: string;
    currency?: CurrencyCode;
    items: CartItemPricingInput[];
    taxMinor?: bigint;
    taxRateBps?: number;
    discountMinor?: bigint;
    feeMinor?: bigint;
    description: string;
    customerName?: string;
    customerEmail?: string;
  }): MerchantOrderRecord {
    const biz = this.businesses.get(params.merchantBusinessId);
    if (!biz) throw new Error('Merchant business not found.');
    const role = this.getActiveBusinessRole(biz.id);
    if (role === 'NONE' || role === 'VIEWER') {
      throw new Error('You do not have permission to create orders for this business.');
    }

    const resolvedCurrency: CurrencyCode = params.currency && isSupportedCurrency(params.currency)
      ? params.currency
      : biz.defaultCurrency;

    const merchantAcc = Array.from(this.accounts.values()).find(
      (a) => a.ownerType === 'BUSINESS' && a.ownerId === biz.id && a.currency === resolvedCurrency && a.status === 'ACTIVE'
    );
    if (!merchantAcc) {
      throw new Error(`Merchant has no active ${resolvedCurrency} settlement account.`);
    }

    const pricing = calculateCartPricingMinor({
      currency: resolvedCurrency,
      items: params.items,
      taxMinor: params.taxMinor,
      taxRateBps: params.taxRateBps,
      discountMinor: params.discountMinor,
      feeMinor: params.feeMinor,
    });

    const id = `ord_${crypto.randomBytes(6).toString('hex')}`;
    const orderReference =
      (params.orderReference || '').trim().slice(0, 48) ||
      `ORD-${resolvedCurrency}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const order: MerchantOrderRecord = {
      id,
      merchantBusinessId: biz.id,
      orderReference,
      currency: resolvedCurrency,
      subtotalMinor: pricing.subtotalMinor.toString(),
      taxMinor: pricing.taxMinor.toString(),
      discountMinor: pricing.discountMinor.toString(),
      feeMinor: pricing.feeMinor.toString(),
      totalMinor: pricing.totalMinor.toString(),
      formattedTotal: pricing.formattedTotal,
      lineItems: pricing.items,
      description: params.description.trim().slice(0, 140) || `Order ${orderReference}`,
      customerName: params.customerName?.trim().slice(0, 80) || undefined,
      customerEmail: params.customerEmail?.trim().slice(0, 120) || undefined,
      status: 'OPEN',
      createdAt: new Date().toISOString(),
    };
    this.orders.set(id, order);
    return order;
  }

  public createShoppingCart(params: {
    merchantBusinessId: string;
    label: string;
    currency?: CurrencyCode;
    items: CartItemPricingInput[];
    taxMinor?: bigint;
    taxRateBps?: number;
    discountMinor?: bigint;
    feeMinor?: bigint;
    customerName?: string;
    customerEmail?: string;
  }): ShoppingCartRecord {
    const biz = this.businesses.get(params.merchantBusinessId);
    if (!biz) throw new Error('Merchant business not found.');
    const role = this.getActiveBusinessRole(biz.id);
    if (role === 'NONE' || role === 'VIEWER') {
      throw new Error('You do not have permission to create shopping carts for this business.');
    }

    const resolvedCurrency: CurrencyCode = params.currency && isSupportedCurrency(params.currency)
      ? params.currency
      : biz.defaultCurrency;

    const merchantAcc = Array.from(this.accounts.values()).find(
      (a) => a.ownerType === 'BUSINESS' && a.ownerId === biz.id && a.currency === resolvedCurrency && a.status === 'ACTIVE'
    );
    if (!merchantAcc) {
      throw new Error(`Merchant has no active ${resolvedCurrency} settlement account.`);
    }

    const pricing = calculateCartPricingMinor({
      currency: resolvedCurrency,
      items: params.items,
      taxMinor: params.taxMinor,
      taxRateBps: params.taxRateBps,
      discountMinor: params.discountMinor,
      feeMinor: params.feeMinor,
    });

    const id = `cart_${crypto.randomBytes(6).toString('hex')}`;
    const cart: ShoppingCartRecord = {
      id,
      merchantBusinessId: biz.id,
      label: params.label.trim().slice(0, 120) || 'Shopping Cart',
      currency: resolvedCurrency,
      subtotalMinor: pricing.subtotalMinor.toString(),
      taxMinor: pricing.taxMinor.toString(),
      taxRateBps: params.taxRateBps ?? 0,
      discountMinor: pricing.discountMinor.toString(),
      feeMinor: pricing.feeMinor.toString(),
      totalMinor: pricing.totalMinor.toString(),
      formattedTotal: pricing.formattedTotal,
      lineItems: pricing.items,
      customerName: params.customerName?.trim().slice(0, 80) || undefined,
      customerEmail: params.customerEmail?.trim().slice(0, 120) || undefined,
      status: 'ACTIVE',
      createdAt: new Date().toISOString(),
    };
    this.carts.set(id, cart);
    return cart;
  }

  /**
   * Creates a server-side Looma Checkout Session (Section 11).
   * - Supports FIXED_AMOUNT (merchant-defined, order-linked, or backend-calculated cart)
   *   and CUSTOMER_ENTERS_AMOUNT (open customer-entered payment requests).
   * - Amount is NOT universally mandatory (derived from order/cart or entered by customer).
   * - Invoice number is strictly optional; unique session ID & transaction reference are always generated.
   * - Never trusts frontend-supplied amounts when an order or cart determines the price.
   */
  public createPaymentIntent(params: {
    id?: string;
    merchantBusinessId: string;
    checkoutMode?: CheckoutMode;
    pricingSource?: CheckoutPricingSource;
    orderId?: string;
    cartId?: string;
    productId?: string;
    cartItems?: CartItemPricingInput[];
    taxMinor?: bigint;
    taxRateBps?: number;
    discountMinor?: bigint;
    feeMinor?: bigint;
    orderReference?: string;
    linkedInvoiceNumber?: string;
    currency?: CurrencyCode;
    amountMinor?: bigint;
    minAmountMinor?: bigint;
    maxAmountMinor?: bigint;
    description?: string;
    customBrandName?: string;
    brandIcon?: string;
    brandAccentColor?: string;
    customerName?: string;
    customerEmail?: string;
    customerPhone?: string;
    shippingAddress?: CheckoutAddress;
    billingAddress?: CheckoutAddress;
    note?: string;
    lineItems?: CheckoutLineItem[];
    shippingMinor?: bigint;
    checkoutSource?: CheckoutSource;
    skipCustomerForm?: boolean;
    checkoutCustomerFields?: CheckoutCustomerField[];
    customerIdentity?: CustomerIdentityRecord;
    gatewayReference?: string;
    callbackUrl?: string;
    metadata?: Record<string, unknown>;
    successUrl?: string;
    cancelUrl?: string;
    expiresInMinutes?: number;
    expiresAt?: string;
    systemBusinessAuth?: boolean;
  }): PaymentIntentRecord {
    const biz = this.businesses.get(params.merchantBusinessId);
    if (!biz) throw new Error('Merchant business not found.');

    if (!params.systemBusinessAuth) {
      const activeUser = this.users.get(this.activeUserId);
      if (!activeUser || activeUser.accountType !== 'BUSINESS') {
        throw new Error('Business account membership is required to create checkout sessions.');
      }
      const memberRole = this.getActiveBusinessRole(biz.id);
      if (memberRole === 'NONE' || memberRole === 'VIEWER') {
        throw new Error('You do not have permission to create checkout sessions for this business.');
      }
    }

    if (params.orderId && (params.cartId || (params.cartItems && params.cartItems.length > 0))) {
      throw new Error('A checkout session cannot reference both an order and a shopping cart.');
    }

    let resolvedMode: CheckoutMode = params.checkoutMode || 'FIXED_AMOUNT';
    let resolvedPricingSource: CheckoutPricingSource = 'MERCHANT_FIXED';
    let resolvedCurrency: CurrencyCode = params.currency || biz.defaultCurrency;
    let resolvedAmountMinor: bigint | null = null;
    let resolvedSubtotalMinor: string | undefined;
    let resolvedTaxMinor: string | undefined;
    let resolvedDiscountMinor: string | undefined;
    let resolvedFeeMinor: string | undefined;
    let resolvedLineItems: CheckoutLineItem[] | undefined;
    let resolvedOrderId: string | undefined;
    let resolvedCartId: string | undefined;
    let resolvedProductId: string | undefined;
    let resolvedOrderRef = '';
    let resolvedDescription = (params.description || '').trim();
    let resolvedCustomerName = params.customerName?.trim().slice(0, 80) || undefined;
    let resolvedCustomerEmail = params.customerEmail?.trim().slice(0, 120) || undefined;
    const resolvedCustomerPhone = params.customerPhone?.trim().slice(0, 40) || undefined;

    if (params.productId) {
      const product = this.products.get(params.productId.trim());
      if (!product) {
        throw new Error('Selected product or subscription plan not found.');
      }
      if (product.merchantBusinessId !== biz.id) {
        throw new Error('Product does not belong to the active merchant business.');
      }
      if (!product.active) {
        throw new Error(`Product "${product.name}" is currently paused and cannot accept new checkouts.`);
      }
      if (params.checkoutMode === 'CUSTOMER_ENTERS_AMOUNT') {
        throw new Error('Product-linked checkouts must use FIXED_AMOUNT pricing.');
      }
      if (params.currency && params.currency !== product.currency) {
        throw new Error(`Currency mismatch: Product "${product.name}" is priced in ${product.currency}.`);
      }

      resolvedMode = 'FIXED_AMOUNT';
      resolvedPricingSource = 'MERCHANT_FIXED';
      resolvedCurrency = product.currency;
      resolvedAmountMinor = BigInt(product.unitAmountMinor);
      resolvedSubtotalMinor = product.unitAmountMinor;
      resolvedTaxMinor = '0';
      resolvedDiscountMinor = '0';
      resolvedFeeMinor = '0';
      resolvedProductId = product.id;
      resolvedLineItems = [
        {
          id: product.id,
          name:
            product.billingType === 'RECURRING' && product.billingInterval
              ? `${product.name} (${product.billingInterval.toLowerCase()})`
              : product.name,
          quantity: 1,
          unitPriceMinor: product.unitAmountMinor,
          lineTotalMinor: product.unitAmountMinor,
          sku: product.id,
        },
      ];
      if (!resolvedDescription) resolvedDescription = product.name;
    } else if (params.orderId) {
      const order = this.orders.get(params.orderId.trim());
      if (!order) {
        throw new Error('Linked order not found.');
      }
      if (order.merchantBusinessId !== biz.id) {
        throw new Error('Order does not belong to the active merchant business.');
      }
      if (order.status !== 'OPEN') {
        throw new Error(`Order ${order.orderReference} is ${order.status.toLowerCase()} and cannot accept a new checkout.`);
      }
      if (params.checkoutMode === 'CUSTOMER_ENTERS_AMOUNT') {
        throw new Error('Order-linked checkouts must use FIXED_AMOUNT mode.');
      }
      if (params.currency && params.currency !== order.currency) {
        throw new Error(`Currency mismatch: Order ${order.orderReference} is denominated in ${order.currency}.`);
      }

      // Always inherit amount, currency, breakdown, and references from the backend order record.
      resolvedMode = 'FIXED_AMOUNT';
      resolvedPricingSource = 'ORDER';
      resolvedCurrency = order.currency;
      resolvedAmountMinor = BigInt(order.totalMinor);
      resolvedSubtotalMinor = order.subtotalMinor;
      resolvedTaxMinor = order.taxMinor;
      resolvedDiscountMinor = order.discountMinor;
      resolvedFeeMinor = order.feeMinor;
      resolvedLineItems = order.lineItems.map((li) => ({ ...li }));
      resolvedOrderId = order.id;
      resolvedOrderRef = order.orderReference;
      if (!resolvedDescription) resolvedDescription = order.description;
      if (!resolvedCustomerName) resolvedCustomerName = order.customerName;
      if (!resolvedCustomerEmail) resolvedCustomerEmail = order.customerEmail;
    } else if (params.cartId) {
      const cart = this.carts.get(params.cartId.trim());
      if (!cart) {
        throw new Error('Linked shopping cart not found.');
      }
      if (cart.merchantBusinessId !== biz.id) {
        throw new Error('Shopping cart does not belong to the active merchant business.');
      }
      if (cart.status !== 'ACTIVE') {
        throw new Error('Shopping cart has already been checked out.');
      }
      if (params.checkoutMode === 'CUSTOMER_ENTERS_AMOUNT') {
        throw new Error('Cart-linked checkouts must use FIXED_AMOUNT mode.');
      }
      if (params.currency && params.currency !== cart.currency) {
        throw new Error(`Currency mismatch: Shopping cart is denominated in ${cart.currency}.`);
      }

      // Recompute backend total from line items, quantities, tax, discount, and fees.
      const recomputed = calculateCartPricingMinor({
        currency: cart.currency,
        items: cart.lineItems.map((li) => ({
          id: li.id,
          name: li.name,
          quantity: li.quantity,
          unitPriceMinor: BigInt(li.unitPriceMinor),
          sku: li.sku,
        })),
        taxMinor: BigInt(cart.taxMinor),
        discountMinor: BigInt(cart.discountMinor),
        feeMinor: BigInt(cart.feeMinor),
      });

      resolvedMode = 'FIXED_AMOUNT';
      resolvedPricingSource = 'CART';
      resolvedCurrency = cart.currency;
      resolvedAmountMinor = recomputed.totalMinor;
      resolvedSubtotalMinor = recomputed.subtotalMinor.toString();
      resolvedTaxMinor = recomputed.taxMinor.toString();
      resolvedDiscountMinor = recomputed.discountMinor.toString();
      resolvedFeeMinor = recomputed.feeMinor.toString();
      resolvedLineItems = recomputed.items;
      resolvedCartId = cart.id;
      if (!resolvedDescription) resolvedDescription = cart.label;
      if (!resolvedCustomerName) resolvedCustomerName = cart.customerName;
      if (!resolvedCustomerEmail) resolvedCustomerEmail = cart.customerEmail;
    } else if (Array.isArray(params.cartItems) && params.cartItems.length > 0) {
      if (params.checkoutMode === 'CUSTOMER_ENTERS_AMOUNT') {
        throw new Error('Cart-calculated checkouts must use FIXED_AMOUNT mode.');
      }
      if (!isSupportedCurrency(resolvedCurrency)) {
        throw new Error(`Unsupported checkout currency: ${resolvedCurrency}`);
      }
      const computed = calculateCartPricingMinor({
        currency: resolvedCurrency,
        items: params.cartItems,
        taxMinor: params.taxMinor,
        taxRateBps: params.taxRateBps,
        discountMinor: params.discountMinor,
        feeMinor: params.feeMinor,
      });

      resolvedMode = 'FIXED_AMOUNT';
      resolvedPricingSource = 'CART';
      resolvedAmountMinor = computed.totalMinor;
      resolvedSubtotalMinor = computed.subtotalMinor.toString();
      resolvedTaxMinor = computed.taxMinor.toString();
      resolvedDiscountMinor = computed.discountMinor.toString();
      resolvedFeeMinor = computed.feeMinor.toString();
      resolvedLineItems = computed.items;
      if (!resolvedDescription) {
        resolvedDescription =
          computed.items.length === 1
            ? `${computed.items[0].name} (x${computed.items[0].quantity})`
            : `Shopping Cart (${computed.items.length} items)`;
      }
    } else if (resolvedMode === 'CUSTOMER_ENTERS_AMOUNT') {
      if (!isSupportedCurrency(resolvedCurrency)) {
        throw new Error(`Unsupported checkout currency: ${resolvedCurrency}`);
      }
      if (params.minAmountMinor !== undefined && params.minAmountMinor <= 0n) {
        throw new Error('Minimum amount must be greater than zero.');
      }
      if (
        params.minAmountMinor !== undefined &&
        params.maxAmountMinor !== undefined &&
        params.maxAmountMinor < params.minAmountMinor
      ) {
        throw new Error('Maximum amount must be greater than or equal to minimum amount.');
      }
      resolvedPricingSource = 'CUSTOMER_ENTERED';
      resolvedAmountMinor = null;
      if (!resolvedDescription) resolvedDescription = 'Open Payment Request';
    } else {
      if (!isSupportedCurrency(resolvedCurrency)) {
        throw new Error(`Unsupported checkout currency: ${resolvedCurrency}`);
      }
      if (typeof params.amountMinor !== 'bigint' || params.amountMinor <= 0n) {
        throw new Error(
          'Provide a positive amount, link an existing order or shopping cart, or enable Customer Enters Amount mode.'
        );
      }
      resolvedMode = 'FIXED_AMOUNT';
      resolvedPricingSource = 'MERCHANT_FIXED';
      resolvedAmountMinor = params.amountMinor;
      if (Array.isArray(params.lineItems) && params.lineItems.length > 0) {
        resolvedLineItems = params.lineItems.map((li) => ({
          ...li,
          unitAmountMinor: li.unitAmountMinor ?? li.unitPriceMinor,
          totalAmountMinor: li.totalAmountMinor ?? li.lineTotalMinor,
        }));
        const itemsSubtotal = resolvedLineItems.reduce(
          (sum, li) => sum + BigInt(li.totalAmountMinor ?? li.lineTotalMinor),
          0n
        );
        resolvedSubtotalMinor = itemsSubtotal.toString();
      } else {
        resolvedSubtotalMinor = params.amountMinor.toString();
      }
      resolvedTaxMinor = params.taxMinor !== undefined ? params.taxMinor.toString() : '0';
      resolvedDiscountMinor = params.discountMinor !== undefined ? params.discountMinor.toString() : '0';
      resolvedFeeMinor = params.feeMinor !== undefined ? params.feeMinor.toString() : '0';
      if (!resolvedDescription) resolvedDescription = 'Looma Checkout Order';
    }

    const merchantAcc = Array.from(this.accounts.values()).find(
      (a) =>
        a.ownerType === 'BUSINESS' &&
        a.ownerId === biz.id &&
        a.currency === resolvedCurrency &&
        a.status === 'ACTIVE'
    );
    if (!merchantAcc) {
      throw new Error(`Merchant has no active ${resolvedCurrency} settlement account.`);
    }

    const id =
      params.id && !this.paymentIntents.has(params.id)
        ? params.id
        : `pi_${crypto.randomBytes(6).toString('hex')}`;
    const transactionReference = `TXN-${new Date().getFullYear()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const cleanedInvoice = (params.linkedInvoiceNumber || '').trim().slice(0, 48) || undefined;
    const cleanedOrderRef = resolvedOrderRef || (params.orderReference || cleanedInvoice || '').trim().slice(0, 48);
    const cleanedBrand = (params.customBrandName || '').trim().slice(0, 80) || undefined;
    const resolvedCheckoutSource: CheckoutSource = params.checkoutSource || 'external_checkout';
    const resolvedSkipCustomerForm =
      resolvedCheckoutSource === 'looma_commerce' ? true : Boolean(params.skipCustomerForm);
    const resolvedCheckoutCustomerFields: CheckoutCustomerField[] | undefined = resolvedSkipCustomerForm
      ? []
      : params.checkoutCustomerFields !== undefined
      ? [...params.checkoutCustomerFields]
      : undefined;
    const resolvedCustomerIdentity: CustomerIdentityRecord = params.customerIdentity
      ? {
          model: params.customerIdentity.model,
          loomaUserId: params.customerIdentity.loomaUserId ?? null,
          customerId: params.customerIdentity.customerId ?? null,
          businessProfileId: params.customerIdentity.businessProfileId ?? null,
        }
      : {
          model: 'guest_checkout',
          loomaUserId: null,
          customerId: null,
          businessProfileId: null,
        };

    const intent: PaymentIntentRecord = {
      id,
      ownerType: 'BUSINESS',
      ownerId: biz.id,
      merchantBusinessId: biz.id,
      merchantName: cleanedBrand || biz.checkoutBrandName || biz.displayName,
      merchantAccountId: merchantAcc.id,
      accountLabel: merchantAcc.label,
      checkoutMode: resolvedMode,
      pricingSource: resolvedPricingSource,
      orderId: resolvedOrderId,
      cartId: resolvedCartId,
      productId: resolvedProductId,
      orderReference: cleanedOrderRef,
      transactionReference,
      linkedInvoiceNumber: cleanedInvoice,
      currency: resolvedCurrency,
      amountMinor: resolvedAmountMinor !== null ? resolvedAmountMinor.toString() : null,
      formattedAmount:
        resolvedAmountMinor !== null
          ? formatMoney(createMoney(resolvedAmountMinor, resolvedCurrency))
          : `Customer enters (${resolvedCurrency})`,
      minAmountMinor: params.minAmountMinor !== undefined ? params.minAmountMinor.toString() : undefined,
      maxAmountMinor: params.maxAmountMinor !== undefined ? params.maxAmountMinor.toString() : undefined,
      subtotalMinor: resolvedSubtotalMinor,
      taxMinor: resolvedTaxMinor,
      discountMinor: resolvedDiscountMinor,
      shippingMinor: params.shippingMinor !== undefined ? params.shippingMinor.toString() : undefined,
      feeMinor: resolvedFeeMinor,
      lineItems: resolvedLineItems,
      description: resolvedDescription.slice(0, 140),
      status: 'REQUIRES_ACTION',
      isAccountDefault: false,
      deletable: true,
      paymentsCount: 0,
      customBrandName: cleanedBrand,
      brandIcon: params.brandIcon || biz.checkoutIcon,
      brandAccentColor: params.brandAccentColor || biz.checkoutAccentColor,
      customLogoUrl: biz.customLogoUrl,
      showPoweredBy: biz.showPoweredBy ?? true,
      poweredByLabel: biz.poweredByLabel || 'Looma Pay',
      contactPhone: biz.contactPhone,
      contactEmail: biz.contactEmail,
      customerName: resolvedCustomerName,
      customerEmail: resolvedCustomerEmail,
      customerPhone: resolvedCustomerPhone,
      shippingAddress: params.shippingAddress,
      billingAddress: params.billingAddress,
      note: params.note?.trim().slice(0, 500) || undefined,
      checkoutSource: resolvedCheckoutSource,
      skipCustomerForm: resolvedSkipCustomerForm,
      checkoutCustomerFields: resolvedCheckoutCustomerFields,
      customerIdentity: resolvedCustomerIdentity,
      gatewayReference: params.gatewayReference,
      callbackUrl:
        params.callbackUrl !== undefined
          ? sanitizeRedirectUrl(params.callbackUrl, 'Callback URL')
          : undefined,
      metadata: params.metadata,
      successUrl:
        params.successUrl !== undefined
          ? sanitizeRedirectUrl(params.successUrl, 'Success return URL')
          : params.callbackUrl !== undefined
          ? appendReferenceToCallbackUrl(
              params.callbackUrl,
              params.gatewayReference || cleanedOrderRef || id
            )
          : biz.defaultSuccessUrl,
      cancelUrl:
        params.cancelUrl !== undefined
          ? sanitizeRedirectUrl(params.cancelUrl, 'Cancel return URL')
          : biz.defaultCancelUrl,
      isSimulated: true,
      expiresAt: this.resolveCheckoutExpiryIso(
        params.expiresInMinutes,
        params.expiresAt,
        biz.defaultExpiresInMinutes ?? 60
      ),
      createdAt: new Date().toISOString(),
    };

    this.paymentIntents.set(id, intent);
    this.emitWebhookEvent(
      'payment.created',
      {
        payment_intent_id: intent.id,
        transaction_reference: intent.transactionReference,
        checkout_mode: intent.checkoutMode,
        pricing_source: intent.pricingSource,
        order_id: intent.orderId,
        cart_id: intent.cartId,
        product_id: intent.productId,
        order_reference: intent.orderReference || undefined,
        linked_invoice_number: intent.linkedInvoiceNumber,
        amount_minor: intent.amountMinor,
        currency: intent.currency,
        expires_at: intent.expiresAt,
      },
      biz.id
    );
    return intent;
  }

  /**
   * Server-side confirmation of a Checkout Session through the Sandbox Payment Orchestrator.
   * - FIXED_AMOUNT: prevents customers from modifying fixed/order/cart amounts.
   * - CUSTOMER_ENTERS_AMOUNT: validates positive customer-entered amount against checkout currency & bounds.
   * - Re-verifies order/cart totals and merchant account currency on the backend before double-entry posting.
   */
  public confirmPaymentIntent(params: {
    paymentIntentId: string;
    paymentMethod: 'MTN_MOMO_GH' | 'TELECEL_CASH_GH' | 'CARD_3DS' | 'LOOMA_WALLET';
    payerIdentifier: string;
    customerAmountMinor?: bigint;
    customerName?: string;
    customerEmail?: string;
    customerPhone?: string;
    shippingAddress?: CheckoutAddress;
    billingAddress?: CheckoutAddress;
    note?: string;
    companyTaxId?: string;
    simulateOutcome?: 'SUCCEED' | 'FAIL';
    useExternalClearing?: boolean;
  }): { intent: PaymentIntentRecord; transaction?: TransactionRecord } {
    const intent = this.findPaymentIntentByIdOrReference(params.paymentIntentId);
    if (!intent) throw new Error(`Payment intent not found: ${params.paymentIntentId}`);
    this.syncCheckoutExpiration(intent);
    if (intent.status === 'SUCCEEDED') {
      throw new Error(`Payment intent ${intent.id} is already confirmed and succeeded.`);
    }
    if (intent.status === 'EXPIRED') {
      throw new Error(`Checkout session ${intent.id} has expired and can no longer accept payment.`);
    }
    if (intent.status === 'CANCELLED') {
      throw new Error(`Payment intent ${intent.id} was cancelled.`);
    }

    const intentSource: CheckoutSource = intent.checkoutSource || 'external_checkout';
    const isSkipCustomerForm = intentSource === 'looma_commerce' || intent.skipCustomerForm === true;
    let intentIdentity: CustomerIdentityRecord = intent.customerIdentity || {
      model: 'guest_checkout',
      loomaUserId: null,
      customerId: null,
      businessProfileId: null,
    };

    if (isSkipCustomerForm) {
      const missing: string[] = [];
      if (!intent.customerName?.trim()) missing.push('customerName');
      if (!intent.customerEmail?.trim()) missing.push('customerEmail');
      if (missing.length > 0) {
        throw new Error(
          `Missing required customer field${missing.length > 1 ? 's' : ''} (${missing.join(', ')}) on ${
            intentSource === 'looma_commerce' ? 'looma_commerce' : 'skipCustomerForm'
          } checkout session.`
        );
      }
    } else {
      // External checkout: capture & persist merchant-scoped customer fields without requiring a Looma account
      if (params.customerName && params.customerName.trim()) {
        intent.customerName = params.customerName.trim().slice(0, 120);
      }
      if (params.customerEmail && params.customerEmail.trim()) {
        intent.customerEmail = sanitizeGatewayEmail(params.customerEmail);
      }
      if (params.customerPhone && params.customerPhone.trim()) {
        intent.customerPhone = params.customerPhone.trim().slice(0, 40);
      }
      if (params.shippingAddress) {
        intent.shippingAddress = params.shippingAddress;
      }
      if (params.billingAddress) {
        intent.billingAddress = params.billingAddress;
      }
      if (params.note && params.note.trim()) {
        intent.note = params.note.trim().slice(0, 500);
      }
      if (params.companyTaxId && params.companyTaxId.trim()) {
        intent.companyTaxId = params.companyTaxId.trim().slice(0, 120);
      }
      intent.checkoutSource = intentSource;
      intent.customerIdentity = intentIdentity;
    }

    const merchantAcc = this.accounts.get(intent.merchantAccountId);
    if (!merchantAcc || merchantAcc.status !== 'ACTIVE') {
      throw new Error('Destination financial account for this checkout is no longer active.');
    }
    if (merchantAcc.currency !== intent.currency) {
      throw new Error('Checkout currency mismatch with settlement account.');
    }

    if (intent.ownerType === 'BUSINESS') {
      const biz = this.businesses.get(intent.merchantBusinessId);
      const enabledRails =
        biz?.supportedPaymentMethods && biz.supportedPaymentMethods.length > 0
          ? biz.supportedPaymentMethods
          : ALL_CHECKOUT_PAYMENT_RAILS;
      if (!enabledRails.includes(params.paymentMethod)) {
        throw new Error(
          `Payment method ${params.paymentMethod} is not enabled for ${biz?.displayName || intent.merchantName} checkout.`
        );
      }
    }

    let grossMinor: bigint;
    if (intent.checkoutMode === 'CUSTOMER_ENTERS_AMOUNT') {
      if (typeof params.customerAmountMinor !== 'bigint') {
        throw new Error(`Please enter a valid payment amount in ${intent.currency}.`);
      }
      validateCustomerEnteredAmount({
        amountMinor: params.customerAmountMinor,
        currency: intent.currency,
        minAmountMinor: intent.minAmountMinor ? BigInt(intent.minAmountMinor) : undefined,
        maxAmountMinor: intent.maxAmountMinor ? BigInt(intent.maxAmountMinor) : undefined,
      });
      grossMinor = params.customerAmountMinor;
    } else {
      if (
        params.customerAmountMinor !== undefined &&
        (intent.amountMinor === null || params.customerAmountMinor !== BigInt(intent.amountMinor))
      ) {
        throw new Error('Fixed checkout amounts cannot be modified by the customer.');
      }
      if (intent.pricingSource === 'ORDER' && intent.orderId) {
        const linkedOrder = this.orders.get(intent.orderId);
        if (!linkedOrder || linkedOrder.status !== 'OPEN') {
          throw new Error('Linked merchant order is no longer payable.');
        }
        if (linkedOrder.currency !== intent.currency || linkedOrder.totalMinor !== intent.amountMinor) {
          throw new Error('Order pricing verification failed on the server.');
        }
      }
      if (intent.pricingSource === 'CART' && intent.cartId) {
        const linkedCart = this.carts.get(intent.cartId);
        if (!linkedCart || linkedCart.status !== 'ACTIVE') {
          throw new Error('Linked shopping cart is no longer active.');
        }
        if (linkedCart.currency !== intent.currency || linkedCart.totalMinor !== intent.amountMinor) {
          throw new Error('Cart pricing verification failed on the server.');
        }
      }
      if (!intent.amountMinor || BigInt(intent.amountMinor) <= 0n) {
        throw new Error('Checkout fixed amount is invalid.');
      }
      grossMinor = BigInt(intent.amountMinor);
    }

    intent.paymentMethod = params.paymentMethod;
    intent.selectedProvider = 'LOOMA_SANDBOX_SIM';

    if (params.simulateOutcome === 'FAIL') {
      if (!intent.isAccountDefault) {
        intent.status = 'FAILED';
      }
      const failedRef = intent.gatewayReference || intent.orderReference || intent.id;
      this.emitWebhookEvent(
        'payment.failed',
        {
          reference: failedRef,
          status: 'failed',
          amount: Number(grossMinor.toString()),
          amountMinor: grossMinor.toString(),
          currency: intent.currency,
          customerName: intent.customerName || null,
          customerEmail: intent.customerEmail || null,
          customerPhone: intent.customerPhone || null,
          checkoutSource: intentSource,
          customerIdentity: intentIdentity,
          metadata: intent.metadata || {},
          payment_intent_id: intent.id,
          transaction_reference: intent.transactionReference,
          reason: 'Simulated issuer decline in sandbox testing',
        },
        intent.merchantBusinessId
      );
      return { intent };
    }

    const isPersonalCheckout = intent.ownerType === 'PERSONAL';
    const feeCalc = isPersonalCheckout
      ? { feeMinor: 0n, netMinor: grossMinor }
      : calculateFeeMinor(createMoney(grossMinor, intent.currency), {
          feeType: 'MERCHANT_CHECKOUT_COLLECTION',
          rateBps: 150, // 1.50%
          fixedMinor: 0n,
        });

    const clearingLedgerId = this.getSystemLedgerAccount('CLEARING_SIM', intent.currency);
    const feeRevenueLedgerId = this.getSystemLedgerAccount('FEE_REVENUE', intent.currency);

    // If paid with LOOMA_WALLET, require a valid Looma Pay user account, authenticated session, matching currency wallet, and sufficient balance
    let debitLedgerId = clearingLedgerId;
    let sourceAccountId: string | undefined;
    let sourceAccountLabel = `Sandbox Provider Clearing (${params.paymentMethod})`;

    if (params.paymentMethod === 'LOOMA_WALLET') {
      const ident = (params.payerIdentifier || '').trim();
      const identLower = ident.toLowerCase();
      const identDigits = ident.replace(/[^0-9]/g, '');
      const identTail = identDigits.replace(/^0+/, '');

      const matchedUser = Array.from(this.users.values()).find((u) => {
        if (u.email.trim().toLowerCase() === identLower) {
          return true;
        }
        if (identTail.length >= 7) {
          const userDigits = (u.phone || '').replace(/[^0-9]/g, '');
          const userTail = userDigits.replace(/^0+/, '');
          return (
            userDigits === identDigits ||
            (userTail.length >= 7 &&
              (userTail === identTail || userDigits.endsWith(identTail) || identDigits.endsWith(userTail)))
          );
        }
        return false;
      });

      if (!matchedUser) {
        throw new Error(
          `No Looma Pay account found for "${ident}". Transaction rejected — create a Looma account or choose Mobile Money or Card.`
        );
      }

      if (params.useExternalClearing || matchedUser.id !== this.activeUserId) {
        throw new Error(
          'Sign in to your Looma Pay account to pay with Looma Wallet, or choose Mobile Money or Card.'
        );
      }

      const personalAcc = Array.from(this.accounts.values()).find(
        (a) =>
          a.ownerType === 'USER' &&
          a.ownerId === matchedUser.id &&
          a.currency === intent.currency &&
          a.id !== merchantAcc.id &&
          a.status === 'ACTIVE'
      );
      if (!personalAcc) {
        throw new Error(
          `No active ${intent.currency} Looma Wallet found on your account. Transaction rejected.`
        );
      }

      const walletBalance = this.ledger.getAccountBalance(personalAcc.ledgerAccountId);
      if (walletBalance.availableBalanceMinor < grossMinor) {
        throw new Error(
          `Insufficient available balance in your ${personalAcc.label} (${formatMoney(
            createMoney(walletBalance.availableBalanceMinor, intent.currency)
          )}) for this payment.`
        );
      }

      debitLedgerId = personalAcc.ledgerAccountId;
      sourceAccountId = personalAcc.id;
      sourceAccountLabel = personalAcc.label;
      intentIdentity = {
        ...intentIdentity,
        model: 'looma_account',
        loomaUserId: matchedUser.id,
      };
      intent.customerIdentity = intentIdentity;
    }

    const txId = `tx_${crypto.randomBytes(6).toString('hex')}`;
    const reference = intent.isAccountDefault
      ? `LP-CHK-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`
      : intent.transactionReference || `LP-CHK-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const generatedInvoiceNumber =
      intent.linkedInvoiceNumber ||
      `INV-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const settlementRefLabel = intent.orderReference || intent.transactionReference || generatedInvoiceNumber;

    const journalLines: {
      ledgerAccountId: string;
      direction: 'DEBIT' | 'CREDIT';
      amountMinor: bigint;
      currency: CurrencyCode;
      lineMemo: string;
    }[] = [
      {
        ledgerAccountId: debitLedgerId,
        direction: 'DEBIT',
        amountMinor: grossMinor,
        currency: intent.currency,
        lineMemo: `Checkout collection (${params.paymentMethod} ${params.payerIdentifier})`,
      },
      {
        ledgerAccountId: merchantAcc.ledgerAccountId,
        direction: 'CREDIT',
        amountMinor: feeCalc.netMinor,
        currency: intent.currency,
        lineMemo: `Net settlement for ${settlementRefLabel}`,
      },
    ];

    if (feeCalc.feeMinor > 0n) {
      journalLines.push({
        ledgerAccountId: feeRevenueLedgerId,
        direction: 'CREDIT',
        amountMinor: feeCalc.feeMinor,
        currency: intent.currency,
        lineMemo: `1.50% Merchant Checkout Fee (${settlementRefLabel})`,
      });
    }

    const entry = this.ledger.postJournalEntry({
      transactionId: txId,
      currency: intent.currency,
      description: `Checkout Payment ${settlementRefLabel} — ${intent.description}`,
      lines: journalLines,
    });

    const nextPaymentIndex = (intent.paymentsCount || 0) + 1;
    const txRecord: TransactionRecord = {
      id: txId,
      reference,
      idempotencyKey: intent.isAccountDefault
        ? `chk-confirm-${intent.id}-${nextPaymentIndex}`
        : `chk-confirm-${intent.id}`,
      transactionType: 'PAYMENT',
      status: 'SUCCEEDED',
      currency: intent.currency,
      amountMinor: grossMinor.toString(),
      feeMinor: feeCalc.feeMinor.toString(),
      netAmountMinor: feeCalc.netMinor.toString(),
      formattedAmount: formatMoney(createMoney(grossMinor, intent.currency)),
      formattedFee: formatMoney(createMoney(feeCalc.feeMinor, intent.currency)),
      formattedNet: formatMoney(createMoney(feeCalc.netMinor, intent.currency)),
      sourceAccountId,
      sourceAccountLabel,
      destinationAccountId: merchantAcc.id,
      destinationAccountLabel: merchantAcc.label,
      authorizationStatus: 'AUTHORIZED',
      ledgerPostingStatus: 'POSTED',
      settlementStatus: 'SIMULATED_ONLY',
      reconciliationStatus: 'MATCHED',
      journalEntryId: entry.id,
      journalEntryNumber: entry.entryNumber,
      isSimulated: true,
      description: `${intent.merchantName}: ${intent.description} (${settlementRefLabel})`,
      channel: params.paymentMethod,
      checkoutSource: intentSource,
      customerIdentity: intentIdentity,
      customerName: intent.customerName,
      customerEmail: intent.customerEmail,
      customerPhone: intent.customerPhone,
      metadata: {
        paymentIntentId: intent.id,
        transactionReference: intent.transactionReference,
        checkoutMode: intent.checkoutMode,
        pricingSource: intent.pricingSource,
        checkoutSource: intentSource,
        customerIdentityModel: intentIdentity.model,
        ...(intentIdentity.loomaUserId ? { loomaUserId: intentIdentity.loomaUserId } : {}),
        ...(intentIdentity.customerId ? { customerId: intentIdentity.customerId } : {}),
        ...(intentIdentity.businessProfileId ? { businessProfileId: intentIdentity.businessProfileId } : {}),
        orderReference: settlementRefLabel,
        invoiceNumber: generatedInvoiceNumber,
        payerIdentifier: params.payerIdentifier,
      },
      createdBy: this.activeUserId,
      createdAt: entry.postedAt,
      postedAt: entry.postedAt,
    };

    this.transactions.set(txId, txRecord);
    intent.paymentsCount = nextPaymentIndex;
    intent.transactionId = txId;
    intent.paymentMethod = params.paymentMethod;
    intent.paidAt = entry.postedAt;
    intent.generatedInvoiceNumber = generatedInvoiceNumber;
    if (!intent.isAccountDefault) {
      if (intent.checkoutMode === 'CUSTOMER_ENTERS_AMOUNT') {
        intent.amountMinor = grossMinor.toString();
        intent.formattedAmount = formatMoney(createMoney(grossMinor, intent.currency));
      }
      if (!intent.orderReference) {
        intent.orderReference = generatedInvoiceNumber;
      }
      if (intent.orderId) {
        const order = this.orders.get(intent.orderId);
        if (order) order.status = 'PAID';
      }
      if (intent.cartId) {
        const cart = this.carts.get(intent.cartId);
        if (cart) cart.status = 'CHECKED_OUT';
      }
      intent.status = 'SUCCEEDED';
    }

    const gatewayReference = intent.gatewayReference || intent.orderReference || intent.id;

    this.emitWebhookEvent(
      'payment.succeeded',
      {
        reference: gatewayReference,
        status: 'paid',
        amount: Number(txRecord.amountMinor),
        amountMinor: txRecord.amountMinor,
        currency: txRecord.currency,
        email: intent.customerEmail || undefined,
        customerName: intent.customerName || null,
        customerEmail: intent.customerEmail || null,
        customerPhone: intent.customerPhone || null,
        checkoutSource: intentSource,
        customerIdentity: intentIdentity,
        transactionId: txId,
        paymentIntentId: intent.id,
        paymentMethod: params.paymentMethod,
        metadata: intent.metadata || {},
        paidAt: entry.postedAt,
        payment_intent_id: intent.id,
        transaction_id: txId,
        transaction_reference: intent.transactionReference,
        checkout_mode: intent.checkoutMode,
        pricing_source: intent.pricingSource,
        order_reference: settlementRefLabel,
        invoice_number: generatedInvoiceNumber,
        amount_minor: txRecord.amountMinor,
        fee_minor: txRecord.feeMinor,
        net_minor: txRecord.netAmountMinor,
        simulated: true,
      },
      intent.merchantBusinessId
    );

    return { intent, transaction: txRecord };
  }

  /**
   * Executes a full or partial refund or ledger reversal for a succeeded transaction (Sections 8, 9, 13).
   */
  public refundOrReverseTransaction(params: {
    transactionId: string;
    reason: string;
  }): TransactionRecord {
    const { user } = this.getCurrentUser();
    const businessRole = this.getActiveBusinessRole();
    const canBusinessRefund = businessRole !== 'NONE' && hasBusinessPermission(businessRole, 'business:issue_refund');
    const canAdminRefund =
      user.adminRole === 'STAFF' ||
      user.adminRole === 'ADMIN_FINANCE' ||
      user.adminRole === 'SUPER_AUDITOR';
    if (!canBusinessRefund && !canAdminRefund) {
      throw new Error(
        `RBAC Policy Denial: Active identity ${user.fullName} (Business Role: ${businessRole}, Admin Role: ${user.adminRole}) lacks 'business:issue_refund' permission.`
      );
    }

    const original = this.transactions.get(params.transactionId);
    if (!original) throw new Error(`Transaction not found: ${params.transactionId}`);
    if (original.status !== 'SUCCEEDED') {
      throw new Error(`Only SUCCEEDED transactions can be refunded or reversed (current: ${original.status}).`);
    }
    if (!original.journalEntryId) {
      throw new Error('Transaction has no linked journal entry to reverse.');
    }

    const revTxId = `tx_${crypto.randomBytes(6).toString('hex')}`;
    const reference = `LP-REF-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    const reversalEntry = this.ledger.reverseJournalEntry({
      originalEntryId: original.journalEntryId,
      reversalTransactionId: revTxId,
      reason: params.reason,
    });

    original.status = original.transactionType === 'PAYMENT' ? 'REFUNDED' : 'REVERSED';
    original.ledgerPostingStatus = 'REVERSED';

    const amt = BigInt(original.amountMinor);
    const refundRecord: TransactionRecord = {
      id: revTxId,
      reference,
      idempotencyKey: `refund-${original.id}`,
      transactionType: original.transactionType === 'PAYMENT' ? 'REFUND' : 'REVERSAL',
      status: 'SUCCEEDED',
      currency: original.currency,
      amountMinor: original.amountMinor,
      feeMinor: '0',
      netAmountMinor: original.amountMinor,
      formattedAmount: formatMoney(createMoney(amt, original.currency)),
      formattedFee: formatMoney(createMoney(0n, original.currency)),
      formattedNet: formatMoney(createMoney(amt, original.currency)),
      sourceAccountId: original.destinationAccountId,
      sourceAccountLabel: original.destinationAccountLabel,
      destinationAccountId: original.sourceAccountId,
      destinationAccountLabel: original.sourceAccountLabel,
      authorizationStatus: 'AUTHORIZED',
      ledgerPostingStatus: 'POSTED',
      settlementStatus: 'SIMULATED_ONLY',
      reconciliationStatus: 'MATCHED',
      journalEntryId: reversalEntry.id,
      journalEntryNumber: reversalEntry.entryNumber,
      isSimulated: true,
      description: `Refund / Contra-Reversal of ${original.reference}: ${params.reason}`,
      channel: original.channel,
      metadata: {
        originalTransactionId: original.id,
        originalReference: original.reference,
        reason: params.reason,
      },
      createdBy: this.activeUserId,
      createdAt: reversalEntry.postedAt,
      postedAt: reversalEntry.postedAt,
    };

    this.transactions.set(revTxId, refundRecord);

    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: `${businessRole} / ${user.adminRole}`,
      action: 'TRANSACTION_REFUND_CONTRA_POSTED',
      resourceType: 'TRANSACTION',
      resourceId: original.id,
      details: {
        originalReference: original.reference,
        reversalEntryNumber: reversalEntry.entryNumber,
        reason: params.reason,
      },
    });

    this.emitWebhookEvent('refund.completed', {
      original_transaction_id: original.id,
      refund_transaction_id: revTxId,
      amount_minor: refundRecord.amountMinor,
      currency: refundRecord.currency,
      reason: params.reason,
    });

    return refundRecord;
  }

  /**
   * Initiates a Business or Creator Payout with Dual Approval enforcement for high-risk amounts (Section 13).
   */
  public initiatePayout(params: {
    sourceAccountId: string;
    destinationType: 'BANK_ACCOUNT' | 'MOBILE_MONEY';
    destinationProvider: string;
    destinationAccountMasked: string;
    destinationName: string;
    amountMinor: bigint;
  }): PayoutRecord {
    const sourceAcc = this.accounts.get(params.sourceAccountId);
    if (!sourceAcc) throw new Error('Source account not found.');

    const { user } = this.getCurrentUser();
    const businessRole = this.getActiveBusinessRole();

    if (sourceAcc.ownerType === 'BUSINESS') {
      if (businessRole === 'NONE' || !hasBusinessPermission(businessRole, 'business:initiate_payout')) {
        throw new Error(
          `RBAC Policy Denial: Active identity ${user.fullName} (Business Role: ${businessRole}) lacks 'business:initiate_payout' permission.`
        );
      }
    }

    const bal = this.ledger.getAccountBalance(sourceAcc.ledgerAccountId);
    if (bal.availableBalanceMinor < params.amountMinor) {
      throw new Error(
        `Insufficient available balance (${formatMoney(
          createMoney(bal.availableBalanceMinor, sourceAcc.currency)
        )}) for payout.`
      );
    }

    const biz =
      this.businesses.get(sourceAcc.ownerId) ||
      this.getActiveBusiness(this.activeUserId);
    if (!biz) {
      throw new Error('Business entity not found for payout.');
    }
    const threshold = BigInt(biz.dualApprovalThresholdMinor);
    const requiresDualApproval =
      sourceAcc.ownerType === 'BUSINESS' && params.amountMinor >= threshold;

    const id = `po_${crypto.randomBytes(6).toString('hex')}`;

    if (requiresDualApproval) {
      // Place hold on ledger account until second approver confirms
      this.ledger.placeHold(sourceAcc.ledgerAccountId, params.amountMinor);
      const pendingPayout: PayoutRecord = {
        id,
        businessId: biz.id,
        sourceAccountId: sourceAcc.id,
        destinationType: params.destinationType,
        destinationProvider: params.destinationProvider,
        destinationAccountMasked: params.destinationAccountMasked,
        destinationName: params.destinationName,
        currency: sourceAcc.currency,
        amountMinor: params.amountMinor.toString(),
        feeMinor: '1500',
        formattedAmount: formatMoney(createMoney(params.amountMinor, sourceAcc.currency)),
        requiresDualApproval: true,
        approvalStatus: 'AWAITING_SECOND_APPROVER',
        initiatedBy: user.fullName,
        status: 'PENDING_APPROVAL',
        isSimulated: true,
        createdAt: new Date().toISOString(),
      };
      this.payouts.set(id, pendingPayout);

      this.recordAudit({
        actorId: user.id,
        actorName: user.fullName,
        actorRole: businessRole,
        action: 'HIGH_VALUE_PAYOUT_QUEUED_FOR_DUAL_APPROVAL',
        resourceType: 'PAYOUT',
        resourceId: id,
        details: { amountMinor: pendingPayout.amountMinor, currency: pendingPayout.currency },
      });

      return pendingPayout;
    }

    // Auto-approved below threshold: post directly to ledger
    const payoutRecord: PayoutRecord = {
      id,
      businessId: sourceAcc.ownerType === 'BUSINESS' ? biz.id : undefined,
      creatorId: sourceAcc.ownerType === 'CREATOR' ? user.id : undefined,
      sourceAccountId: sourceAcc.id,
      destinationType: params.destinationType,
      destinationProvider: params.destinationProvider,
      destinationAccountMasked: params.destinationAccountMasked,
      destinationName: params.destinationName,
      currency: sourceAcc.currency,
      amountMinor: params.amountMinor.toString(),
      feeMinor: '1000',
      formattedAmount: formatMoney(createMoney(params.amountMinor, sourceAcc.currency)),
      requiresDualApproval: false,
      approvalStatus: 'AUTO_APPROVED',
      initiatedBy: user.fullName,
      approvedBy: 'System Policy (< Threshold)',
      status: 'PROCESSING',
      isSimulated: true,
      createdAt: new Date().toISOString(),
    };

    this.payouts.set(id, payoutRecord);
    return this.settleApprovedPayoutInternal(payoutRecord, false);
  }

  public approveDualControlPayout(payoutId: string): PayoutRecord {
    const { user } = this.getCurrentUser();
    const businessRole = this.getActiveBusinessRole();

    if (businessRole === 'NONE' || !hasBusinessPermission(businessRole, 'business:approve_payout')) {
      throw new Error(
        `RBAC Policy Denial: Active identity ${user.fullName} (Business Role: ${businessRole}) lacks 'business:approve_payout' dual-control approval authority (requires OWNER or ADMIN).`
      );
    }

    const payout = this.payouts.get(payoutId);
    if (!payout) throw new Error(`Payout not found: ${payoutId}`);
    if (payout.status !== 'PENDING_APPROVAL') {
      throw new Error(`Payout is already in status ${payout.status}`);
    }

    const sourceAcc = this.accounts.get(payout.sourceAccountId)!;
    const amountMinor = BigInt(payout.amountMinor);

    // Release hold if one was placed, then post journal entry
    this.ledger.releaseHold(sourceAcc.ledgerAccountId, amountMinor);
    payout.approvalStatus = 'APPROVED';
    payout.approvedBy = `${user.fullName} (Dual-Control Approver — MFA Verified)`;

    return this.settleApprovedPayoutInternal(payout, true);
  }

  private settleApprovedPayoutInternal(payout: PayoutRecord, wasDualApproved: boolean): PayoutRecord {
    const sourceAcc = this.accounts.get(payout.sourceAccountId)!;
    const amountMinor = BigInt(payout.amountMinor);
    const txId = `tx_${crypto.randomBytes(6).toString('hex')}`;
    const reference = `LP-PAY-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    const entry = this.ledger.postJournalEntry({
      transactionId: txId,
      currency: payout.currency,
      description: `Payout to ${payout.destinationName} (${payout.destinationProvider})`,
      lines: [
        {
          ledgerAccountId: sourceAcc.ledgerAccountId,
          direction: 'DEBIT',
          amountMinor,
          currency: payout.currency,
          lineMemo: `Payout disbursement to ${payout.destinationAccountMasked}`,
        },
        {
          ledgerAccountId: this.getSystemLedgerAccount('SETTLEMENT_PAYABLE', payout.currency),
          direction: 'CREDIT',
          amountMinor,
          currency: payout.currency,
          lineMemo: `Settlement liability queued for ${payout.destinationProvider}`,
        },
      ],
    });

    const txRecord: TransactionRecord = {
      id: txId,
      reference,
      idempotencyKey: `payout-tx-${payout.id}`,
      transactionType: 'PAYOUT',
      status: 'SUCCEEDED',
      currency: payout.currency,
      amountMinor: payout.amountMinor,
      feeMinor: '0',
      netAmountMinor: payout.amountMinor,
      formattedAmount: payout.formattedAmount,
      formattedFee: formatMoney(createMoney(0n, payout.currency)),
      formattedNet: payout.formattedAmount,
      sourceAccountId: sourceAcc.id,
      sourceAccountLabel: sourceAcc.label,
      destinationAccountLabel: `${payout.destinationName} (${payout.destinationAccountMasked})`,
      authorizationStatus: 'AUTHORIZED',
      ledgerPostingStatus: 'POSTED',
      settlementStatus: 'SIMULATED_ONLY',
      reconciliationStatus: 'MATCHED',
      journalEntryId: entry.id,
      journalEntryNumber: entry.entryNumber,
      isSimulated: true,
      description: `Payout to ${payout.destinationName} via ${payout.destinationProvider}`,
      channel: payout.destinationType,
      metadata: {
        payoutId: payout.id,
        dualApproved: String(wasDualApproved),
      },
      createdBy: this.activeUserId,
      createdAt: entry.postedAt,
      postedAt: entry.postedAt,
    };

    this.transactions.set(txId, txRecord);
    payout.status = 'SUCCEEDED';
    payout.transactionId = txId;

    this.emitWebhookEvent('payout.completed', {
      payout_id: payout.id,
      transaction_id: txId,
      amount_minor: payout.amountMinor,
      currency: payout.currency,
      simulated: true,
    });

    return payout;
  }

  /**
   * Creator Financial Engine (Section 14):
   * Records creator tip or subscription payment with 10% platform revenue share (1000 bps).
   */
  public recordCreatorEarning(params: {
    sourceType: 'TIP' | 'SUBSCRIPTION' | 'CONTENT_UNLOCK';
    supporterName: string;
    currency: CurrencyCode;
    grossMinor: bigint;
    message?: string;
    idempotencyKey: string;
  }): CreatorEarningRecord {
    const creatorAcc = this.accounts.get('acc_creator_ghs_01')!;
    const clearingLedgerId = this.getSystemLedgerAccount('CLEARING_SIM', params.currency);
    const feeRevenueLedgerId = this.getSystemLedgerAccount('FEE_REVENUE', params.currency);

    const feeCalc = calculateFeeMinor(createMoney(params.grossMinor, params.currency), {
      feeType: 'CREATOR_REVENUE_SHARE_10_PCT',
      rateBps: 1000, // 10.00% platform revenue share
      fixedMinor: 0n,
    });

    const txId = `tx_${crypto.randomBytes(6).toString('hex')}`;
    const reference = `LP-CRT-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    const entry = this.ledger.postJournalEntry({
      transactionId: txId,
      currency: params.currency,
      description: `Looma Creator ${params.sourceType} from ${params.supporterName}`,
      lines: [
        {
          ledgerAccountId: clearingLedgerId,
          direction: 'DEBIT',
          amountMinor: params.grossMinor,
          currency: params.currency,
          lineMemo: `Creator ${params.sourceType} gross collection`,
        },
        {
          ledgerAccountId: creatorAcc.ledgerAccountId,
          direction: 'CREDIT',
          amountMinor: feeCalc.netMinor,
          currency: params.currency,
          lineMemo: `90% Creator net share (${params.supporterName})`,
        },
        {
          ledgerAccountId: feeRevenueLedgerId,
          direction: 'CREDIT',
          amountMinor: feeCalc.feeMinor,
          currency: params.currency,
          lineMemo: `10% Looma Platform creator share`,
        },
      ],
    });

    const txRecord: TransactionRecord = {
      id: txId,
      reference,
      idempotencyKey: params.idempotencyKey,
      transactionType: params.sourceType === 'SUBSCRIPTION' ? 'SUBSCRIPTION_PAYMENT' : 'CREATOR_EARNING',
      status: 'SUCCEEDED',
      currency: params.currency,
      amountMinor: params.grossMinor.toString(),
      feeMinor: feeCalc.feeMinor.toString(),
      netAmountMinor: feeCalc.netMinor.toString(),
      formattedAmount: formatMoney(createMoney(params.grossMinor, params.currency)),
      formattedFee: formatMoney(createMoney(feeCalc.feeMinor, params.currency)),
      formattedNet: formatMoney(createMoney(feeCalc.netMinor, params.currency)),
      destinationAccountId: creatorAcc.id,
      destinationAccountLabel: creatorAcc.label,
      authorizationStatus: 'AUTHORIZED',
      ledgerPostingStatus: 'POSTED',
      settlementStatus: 'SIMULATED_ONLY',
      reconciliationStatus: 'MATCHED',
      journalEntryId: entry.id,
      journalEntryNumber: entry.entryNumber,
      isSimulated: true,
      description: `Creator ${params.sourceType} from ${params.supporterName}`,
      channel: 'LOOMA_SOCIAL_SIGNED_BRIDGE',
      metadata: {
        supporterName: params.supporterName,
        message: params.message ?? '',
      },
      createdBy: this.activeUserId,
      createdAt: entry.postedAt,
      postedAt: entry.postedAt,
    };

    this.transactions.set(txId, txRecord);

    const earning: CreatorEarningRecord = {
      id: `ce_${crypto.randomBytes(5).toString('hex')}`,
      creatorUserId: this.activeUserId,
      sourceType: params.sourceType,
      supporterName: params.supporterName,
      currency: params.currency,
      grossMinor: params.grossMinor.toString(),
      platformShareMinor: feeCalc.feeMinor.toString(),
      netCreatorMinor: feeCalc.netMinor.toString(),
      formattedGross: formatMoney(createMoney(params.grossMinor, params.currency)),
      formattedNet: formatMoney(createMoney(feeCalc.netMinor, params.currency)),
      transactionId: txId,
      message: params.message,
      isSimulated: true,
      createdAt: entry.postedAt,
    };

    this.creatorEarnings.unshift(earning);
    this.emitWebhookEvent('creator.earnings.created', {
      earning_id: earning.id,
      transaction_id: txId,
      gross_minor: earning.grossMinor,
      net_minor: earning.netCreatorMinor,
      currency: earning.currency,
    });

    return earning;
  }

  public createPaymentLink(params: {
    ownerType: 'PERSONAL' | 'BUSINESS';
    destinationAccountId: string;
    title: string;
    description: string;
    customBrandName?: string;
    currency: CurrencyCode;
    amountMinor: bigint;
  }): PaymentLinkRecord {
    const acc = this.accounts.get(params.destinationAccountId);
    if (!acc) throw new Error('Destination account not found.');
    const { user } = this.getCurrentUser();
    const activeBiz = this.getActiveBusiness(user.id);

    if (params.ownerType === 'PERSONAL' && (acc.ownerType !== 'USER' || acc.ownerId !== user.id)) {
      throw new Error('You can only create personal payment links for your own wallet.');
    }
    if (params.ownerType === 'BUSINESS') {
      const role = this.getActiveBusinessRole(activeBiz?.id);
      if (!activeBiz || acc.ownerType !== 'BUSINESS' || acc.ownerId !== activeBiz.id) {
        throw new Error('Destination account must belong to your active business.');
      }
      if (role === 'NONE' || role === 'VIEWER') {
        throw new Error('Read-only viewers cannot create business payment links.');
      }
    }

    const title = params.title.trim();
    if (title.length < 2) throw new Error('Payment link title must be at least 2 characters.');
    if (params.amountMinor <= 0n) throw new Error('Amount must be greater than zero.');

    const cleanedCustomBrand = (params.customBrandName || '').trim().slice(0, 80) || undefined;
    const resolvedOwnerName =
      params.ownerType === 'BUSINESS'
        ? cleanedCustomBrand || activeBiz?.paymentLinkBrandName || activeBiz?.displayName || 'Business'
        : cleanedCustomBrand || user.fullName;

    const id = `plink_${crypto.randomBytes(5).toString('hex')}`;
    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'pay';
    const record: PaymentLinkRecord = {
      id,
      ownerType: params.ownerType,
      ownerId: acc.ownerId,
      ownerName: resolvedOwnerName,
      customBrandName: cleanedCustomBrand,
      brandIcon: params.ownerType === 'BUSINESS' ? activeBiz?.checkoutIcon : undefined,
      brandAccentColor: params.ownerType === 'BUSINESS' ? activeBiz?.checkoutAccentColor : undefined,
      customLogoUrl: params.ownerType === 'BUSINESS' ? activeBiz?.customLogoUrl : undefined,
      showPoweredBy: params.ownerType === 'BUSINESS' ? activeBiz?.showPoweredBy ?? true : true,
      poweredByLabel: params.ownerType === 'BUSINESS' ? activeBiz?.poweredByLabel || 'Looma Pay' : 'Looma Pay',
      contactPhone: params.ownerType === 'BUSINESS' ? activeBiz?.contactPhone : undefined,
      contactEmail: params.ownerType === 'BUSINESS' ? activeBiz?.contactEmail : undefined,
      destinationAccountId: acc.id,
      title,
      description: (params.description || title).trim(),
      currency: params.currency,
      amountMinor: params.amountMinor.toString(),
      formattedAmount: formatMoney(createMoney(params.amountMinor, params.currency)),
      urlSlug: `/pay/${slug}-${id.slice(-4)}`,
      active: true,
      collectionsCount: 0,
      createdAt: new Date().toISOString(),
    };
    this.paymentLinks.set(id, record);
    return record;
  }

  /**
   * Safe public projection of a Payment Link for the hosted /pay/:slug page.
   * Exposes ONLY public checkout display data — never internal account IDs, balances, or private user fields.
   */
  public getPublicPaymentLinkBySlug(slugOrId: string) {
    const cleaned = slugOrId.trim().toLowerCase().replace(/^\/+/, '').replace(/^pay\//, '');
    const found = Array.from(this.paymentLinks.values()).find((link) => {
      const normalizedLinkSlug = link.urlSlug
        .toLowerCase()
        .replace(/^https?:\/\/[^/]+/, '')
        .replace(/^\/+/, '')
        .replace(/^(pay|l|u)\//, '');
      return link.id.toLowerCase() === cleaned || normalizedLinkSlug === cleaned;
    });
    if (!found) return null;
    const biz = found.ownerType === 'BUSINESS' ? this.businesses.get(found.ownerId) : undefined;
    return {
      id: found.id,
      ownerType: found.ownerType,
      ownerName: found.customBrandName || biz?.paymentLinkBrandName || biz?.displayName || found.ownerName,
      brandIcon: found.brandIcon || biz?.checkoutIcon || 'initials',
      brandAccentColor: found.brandAccentColor || biz?.checkoutAccentColor || 'slate',
      customLogoUrl: found.customLogoUrl || biz?.customLogoUrl,
      showPoweredBy: biz ? biz.showPoweredBy ?? true : found.showPoweredBy ?? true,
      poweredByLabel: biz?.poweredByLabel || found.poweredByLabel || 'Looma Pay',
      contactPhone: biz?.contactPhone || found.contactPhone,
      contactEmail: biz?.contactEmail || found.contactEmail,
      title: found.title,
      description: found.description,
      currency: found.currency,
      amountMinor: found.amountMinor,
      formattedAmount: found.formattedAmount,
      urlSlug: found.urlSlug,
      active: found.active,
      collectionsCount: found.collectionsCount,
      createdAt: found.createdAt,
    };
  }

  /**
   * Safe public projection of a Checkout Payment Intent for the hosted /checkout/:id page.
   * Exposes ONLY customer checkout details — never merchant balances or internal ledger references.
   */
  public getPublicPaymentIntentById(paymentIntentId: string) {
    const cleaned = paymentIntentId.trim();
    const directProduct = this.products.get(cleaned);
    if (
      cleaned === 'preview' ||
      cleaned === 'default' ||
      cleaned === 'pi_api_session' ||
      cleaned.startsWith('preview-') ||
      this.businesses.has(cleaned) ||
      Boolean(directProduct)
    ) {
      const bizIdCandidate = directProduct
        ? directProduct.merchantBusinessId
        : cleaned.startsWith('preview-')
        ? cleaned.slice('preview-'.length)
        : cleaned;
      const previewBiz =
        this.businesses.get(bizIdCandidate) ||
        this.getActiveBusiness(this.activeUserId) ||
        Array.from(this.businesses.values())[0];
      if (!previewBiz) return null;

      const linkedProduct =
        directProduct ||
        (previewBiz.defaultCheckoutProductId
          ? this.products.get(previewBiz.defaultCheckoutProductId)
          : undefined);
      const activeLinkedProduct =
        linkedProduct && linkedProduct.merchantBusinessId === previewBiz.id && linkedProduct.active
          ? linkedProduct
          : undefined;

      const resolvedCurrency = activeLinkedProduct ? activeLinkedProduct.currency : previewBiz.defaultCurrency;
      const resolvedAmountMinor = activeLinkedProduct ? activeLinkedProduct.unitAmountMinor : '0';
      const resolvedFormattedAmount = activeLinkedProduct
        ? activeLinkedProduct.formattedPrice
        : formatMoney(createMoney(0n, previewBiz.defaultCurrency));
      const resolvedLineItems = activeLinkedProduct
        ? [
            {
              id: activeLinkedProduct.id,
              name:
                activeLinkedProduct.billingType === 'RECURRING' && activeLinkedProduct.billingInterval
                  ? `${activeLinkedProduct.name} (${activeLinkedProduct.billingInterval.toLowerCase()} subscription)`
                  : activeLinkedProduct.name,
              quantity: 1,
              unitPriceMinor: activeLinkedProduct.unitAmountMinor,
              lineTotalMinor: activeLinkedProduct.unitAmountMinor,
              sku: activeLinkedProduct.id,
            },
          ]
        : [];

      return {
        id: directProduct ? directProduct.id : 'preview',
        ownerType: 'BUSINESS' as const,
        merchantName: previewBiz.checkoutBrandName || previewBiz.displayName,
        brandIcon: previewBiz.checkoutIcon || 'initials',
        brandAccentColor: previewBiz.checkoutAccentColor || 'slate',
        customLogoUrl: previewBiz.customLogoUrl,
        showPoweredBy: previewBiz.showPoweredBy ?? true,
        poweredByLabel: previewBiz.poweredByLabel || 'Looma Pay',
        contactPhone: previewBiz.contactPhone,
        contactEmail: previewBiz.contactEmail,
        productId: activeLinkedProduct?.id,
        checkoutMode: 'FIXED_AMOUNT' as const,
        pricingSource: 'MERCHANT_FIXED' as const,
        orderReference: activeLinkedProduct ? `SUB-${activeLinkedProduct.id.toUpperCase()}` : '',
        transactionReference: '',
        linkedInvoiceNumber: undefined,
        generatedInvoiceNumber: undefined,
        currency: resolvedCurrency,
        amountMinor: resolvedAmountMinor,
        formattedAmount: resolvedFormattedAmount,
        minAmountMinor: undefined,
        maxAmountMinor: undefined,
        subtotalMinor: resolvedAmountMinor,
        taxMinor: '0',
        shippingMinor: undefined,
        discountMinor: '0',
        feeMinor: '0',
        lineItems: resolvedLineItems.map((li) => ({
          ...li,
          unitAmountMinor: li.unitPriceMinor,
          totalAmountMinor: li.lineTotalMinor,
        })),
        description: activeLinkedProduct ? activeLinkedProduct.name : '',
        customerName: undefined,
        customerEmail: undefined,
        customerPhone: undefined,
        shippingAddress: undefined,
        billingAddress: undefined,
        note: undefined,
        checkoutSource: 'external_checkout' as const,
        skipCustomerForm: false,
        customerIdentity: {
          model: 'guest_checkout' as const,
          loomaUserId: null,
          customerId: null,
          businessProfileId: null,
        },
        status: 'REQUIRES_ACTION' as const,
        isAccountDefault: false,
        paymentsCount: 0,
        successUrl: previewBiz.defaultSuccessUrl,
        cancelUrl: previewBiz.defaultCancelUrl,
        supportedPaymentMethods:
          previewBiz.supportedPaymentMethods && previewBiz.supportedPaymentMethods.length > 0
            ? [...previewBiz.supportedPaymentMethods]
            : [...ALL_CHECKOUT_PAYMENT_RAILS],
        checkoutCustomerFields:
          previewBiz.checkoutCustomerFields && previewBiz.checkoutCustomerFields.length > 0
            ? [...previewBiz.checkoutCustomerFields]
            : [...DEFAULT_CHECKOUT_CUSTOMER_FIELDS],
        mobileCheckoutLayout: previewBiz.mobileCheckoutLayout || '3in1',
        expiresAt: undefined,
        checkoutPath: directProduct ? `/checkout/${directProduct.id}` : '/checkout/preview',
        createdAt: new Date().toISOString(),
      };
    }

    let found = this.findPaymentIntentByIdOrReference(cleaned);
    if (!found && (cleaned.startsWith('pi_') || cleaned.startsWith('chk_'))) {
      const fallbackBiz =
        this.getActiveBusiness(this.activeUserId) ||
        Array.from(this.businesses.values())[0];
      if (fallbackBiz) {
        found =
          Array.from(this.paymentIntents.values()).find(
            (pi) =>
              pi.merchantBusinessId === fallbackBiz.id &&
              !pi.isAccountDefault &&
              pi.status === 'REQUIRES_ACTION'
          ) ||
          Array.from(this.paymentIntents.values()).find(
            (pi) => pi.merchantBusinessId === fallbackBiz.id
          );
      }
    }
    if (!found) return null;
    this.syncCheckoutExpiration(found);
    const biz = found.ownerType === 'BUSINESS' ? this.businesses.get(found.merchantBusinessId) : undefined;
    const publicReference = found.gatewayReference || found.orderReference || found.id;
    const callbackRedirectUrl = found.callbackUrl
      ? appendReferenceToCallbackUrl(found.callbackUrl, publicReference)
      : found.successUrl;
    const resolvedCheckoutSource: CheckoutSource = found.checkoutSource || 'external_checkout';
    const resolvedSkipCustomerForm =
      resolvedCheckoutSource === 'looma_commerce' ? true : found.skipCustomerForm === true;
    const resolvedCustomerFields: CheckoutCustomerField[] =
      resolvedCheckoutSource === 'looma_commerce' || resolvedSkipCustomerForm
        ? []
        : found.checkoutCustomerFields !== undefined
        ? [...found.checkoutCustomerFields]
        : biz?.checkoutCustomerFields && biz.checkoutCustomerFields.length > 0
        ? [...biz.checkoutCustomerFields]
        : [...DEFAULT_CHECKOUT_CUSTOMER_FIELDS];
    const resolvedCustomerIdentity: CustomerIdentityRecord = found.customerIdentity || {
      model: 'guest_checkout',
      loomaUserId: null,
      customerId: null,
      businessProfileId: null,
    };
    const normalizedLineItems = found.lineItems
      ? found.lineItems.map((li) => ({
          ...li,
          unitAmountMinor: li.unitAmountMinor ?? li.unitPriceMinor,
          totalAmountMinor: li.totalAmountMinor ?? li.lineTotalMinor,
        }))
      : undefined;

    return {
      id: found.id,
      reference: publicReference,
      ownerType: found.ownerType,
      merchantName: found.customBrandName || biz?.checkoutBrandName || biz?.displayName || found.merchantName,
      brandIcon: found.brandIcon || biz?.checkoutIcon || 'initials',
      brandAccentColor: found.brandAccentColor || biz?.checkoutAccentColor || 'slate',
      customLogoUrl: found.customLogoUrl || biz?.customLogoUrl,
      showPoweredBy: biz ? biz.showPoweredBy ?? true : found.showPoweredBy ?? true,
      poweredByLabel: biz?.poweredByLabel || found.poweredByLabel || 'Looma Pay',
      contactPhone: biz?.contactPhone || found.contactPhone,
      contactEmail: biz?.contactEmail || found.contactEmail,
      productId: found.productId,
      checkoutMode: found.checkoutMode,
      pricingSource: found.pricingSource,
      orderReference: found.orderReference,
      transactionReference: found.transactionReference,
      linkedInvoiceNumber: found.linkedInvoiceNumber,
      generatedInvoiceNumber: found.generatedInvoiceNumber,
      currency: found.currency,
      amountMinor: found.amountMinor,
      formattedAmount: found.formattedAmount,
      minAmountMinor: found.minAmountMinor,
      maxAmountMinor: found.maxAmountMinor,
      subtotalMinor: found.subtotalMinor,
      taxMinor: found.taxMinor,
      shippingMinor: found.shippingMinor,
      discountMinor: found.discountMinor,
      feeMinor: found.feeMinor,
      lineItems: normalizedLineItems,
      description: found.description,
      customerName: found.customerName,
      customerEmail: found.customerEmail,
      customerPhone: found.customerPhone,
      shippingAddress: found.shippingAddress,
      billingAddress: found.billingAddress,
      note: found.note,
      checkoutSource: resolvedCheckoutSource,
      skipCustomerForm: resolvedSkipCustomerForm,
      customerIdentity: resolvedCustomerIdentity,
      status: found.status,
      isAccountDefault: found.isAccountDefault,
      paymentsCount: found.paymentsCount,
      callbackUrl: found.callbackUrl,
      callbackRedirectUrl,
      successUrl: callbackRedirectUrl || found.successUrl,
      cancelUrl: found.cancelUrl,
      supportedPaymentMethods:
        biz?.supportedPaymentMethods && biz.supportedPaymentMethods.length > 0
          ? [...biz.supportedPaymentMethods]
          : [...ALL_CHECKOUT_PAYMENT_RAILS],
      checkoutCustomerFields: resolvedCustomerFields,
      mobileCheckoutLayout: biz?.mobileCheckoutLayout || '3in1',
      expiresAt: found.expiresAt,
      checkoutPath: found.gatewayReference
        ? `/checkout/${encodeURIComponent(found.gatewayReference)}`
        : `/checkout/${found.id}`,
      createdAt: found.createdAt,
      completedAt: found.paidAt,
    };
  }

  public updatePaymentLink(params: {
    linkId: string;
    title?: string;
    description?: string;
    customBrandName?: string;
    amountMinor?: bigint;
    active?: boolean;
  }): PaymentLinkRecord {
    const link = this.paymentLinks.get(params.linkId);
    if (!link) throw new Error('Payment link not found.');
    const { user } = this.getCurrentUser();
    const activeBiz = this.getActiveBusiness(user.id);

    if (link.ownerType === 'PERSONAL') {
      if (link.ownerId !== user.id) throw new Error('You do not have permission to edit this payment link.');
    } else {
      const role = this.getActiveBusinessRole(activeBiz?.id);
      if (!activeBiz || link.ownerId !== activeBiz.id || role === 'NONE' || role === 'VIEWER') {
        throw new Error('You do not have permission to edit this business payment link.');
      }
    }

    if (typeof params.title === 'string') {
      const cleaned = params.title.trim();
      if (cleaned.length < 2) throw new Error('Payment link title must be at least 2 characters.');
      link.title = cleaned;
    }
    if (typeof params.description === 'string') {
      link.description = params.description.trim();
    }
    if (typeof params.customBrandName === 'string') {
      const cleanedBrand = params.customBrandName.trim().slice(0, 80);
      link.customBrandName = cleanedBrand || undefined;
      link.ownerName =
        cleanedBrand ||
        (link.ownerType === 'BUSINESS'
          ? activeBiz?.paymentLinkBrandName || activeBiz?.displayName || link.ownerName
          : user.fullName);
    }
    if (typeof params.amountMinor === 'bigint') {
      if (params.amountMinor <= 0n) throw new Error('Amount must be greater than zero.');
      link.amountMinor = params.amountMinor.toString();
      link.formattedAmount = formatMoney(createMoney(params.amountMinor, link.currency));
    }
    if (typeof params.active === 'boolean') {
      link.active = params.active;
    }

    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: link.ownerType,
      action: 'PAYMENT_LINK_UPDATED',
      resourceType: 'PAYMENT_LINK',
      resourceId: link.id,
      details: { title: link.title, amountMinor: link.amountMinor, active: link.active },
    });

    return link;
  }

  public deletePaymentLink(linkId: string): void {
    const link = this.paymentLinks.get(linkId);
    if (!link) throw new Error('Payment link not found.');
    const { user } = this.getCurrentUser();
    const activeBiz = this.getActiveBusiness(user.id);

    if (link.ownerType === 'PERSONAL') {
      if (link.ownerId !== user.id) throw new Error('You do not have permission to delete this payment link.');
    } else {
      const role = this.getActiveBusinessRole(activeBiz?.id);
      if (!activeBiz || link.ownerId !== activeBiz.id || role === 'NONE' || role === 'VIEWER') {
        throw new Error('You do not have permission to delete this business payment link.');
      }
    }

    this.paymentLinks.delete(linkId);
    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: link.ownerType,
      action: 'PAYMENT_LINK_DELETED',
      resourceType: 'PAYMENT_LINK',
      resourceId: linkId,
      details: { title: link.title },
    });
  }

  public updateAccountLabel(accountId: string, label: string): FinancialAccountWithBalance {
    const acc = this.accounts.get(accountId);
    if (!acc) throw new Error('Financial account not found.');
    const { user } = this.getCurrentUser();
    const activeBiz = this.getActiveBusiness(user.id);

    if (acc.ownerType === 'USER') {
      if (acc.ownerId !== user.id) throw new Error('You can only rename your own accounts.');
    } else if (acc.ownerType === 'BUSINESS') {
      const role = this.getActiveBusinessRole(activeBiz?.id);
      if (!activeBiz || acc.ownerId !== activeBiz.id || !hasBusinessPermission(role === 'NONE' ? 'VIEWER' : role, 'business:manage_team')) {
        throw new Error('Only a Business Owner or Admin can rename business accounts.');
      }
    } else {
      throw new Error('This system account cannot be renamed.');
    }

    const cleaned = label.trim();
    if (cleaned.length < 2 || cleaned.length > 80) {
      throw new Error('Account name must be between 2 and 80 characters.');
    }
    const previousLabel = acc.label;
    acc.label = cleaned;

    // Keep linked default account checkout label in sync without altering its unique checkout ID
    if (acc.defaultCheckoutId) {
      const defaultCheckout = this.paymentIntents.get(acc.defaultCheckoutId);
      if (defaultCheckout) {
        defaultCheckout.accountLabel = cleaned;
        if (defaultCheckout.description === `${previousLabel} — Account Checkout`) {
          defaultCheckout.description = `${cleaned} — Account Checkout`;
        }
      }
    }

    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: acc.ownerType,
      action: 'FINANCIAL_ACCOUNT_RENAMED',
      resourceType: 'FINANCIAL_ACCOUNT',
      resourceId: acc.id,
      details: { previousLabel, newLabel: cleaned },
    });

    return this.enrichAccount(acc);
  }

  public closeAccount(accountId: string): void {
    const acc = this.accounts.get(accountId);
    if (!acc) throw new Error('Financial account not found.');
    const { user } = this.getCurrentUser();
    const activeBiz = this.getActiveBusiness(user.id);

    if (acc.ownerType === 'USER') {
      if (acc.ownerId !== user.id) throw new Error('You can only close your own accounts.');
    } else if (acc.ownerType === 'BUSINESS') {
      const role = this.getActiveBusinessRole(activeBiz?.id);
      if (!activeBiz || acc.ownerId !== activeBiz.id || !hasBusinessPermission(role === 'NONE' ? 'VIEWER' : role, 'business:manage_team')) {
        throw new Error('Only a Business Owner or Admin can close business accounts.');
      }
    } else {
      throw new Error('This account cannot be closed.');
    }

    const peerAccounts = Array.from(this.accounts.values()).filter(
      (a) => a.ownerType === acc.ownerType && a.ownerId === acc.ownerId
    );
    if (peerAccounts.length <= 1) {
      throw new Error('You must keep at least one active account.');
    }

    const bal = this.ledger.getAccountBalance(acc.ledgerAccountId);
    if (bal.postedBalanceMinor !== 0n || bal.pendingHoldsMinor !== 0n || bal.reservedMinor !== 0n) {
      throw new Error('Transfer or pay out the remaining balance before closing this account.');
    }

    this.accounts.delete(accountId);
    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: acc.ownerType,
      action: 'FINANCIAL_ACCOUNT_CLOSED',
      resourceType: 'FINANCIAL_ACCOUNT',
      resourceId: accountId,
      details: { label: acc.label, currency: acc.currency },
    });
  }

  public assertCanManagePaymentIntent(paymentIntentId: string): {
    intent: PaymentIntentRecord;
    actorRole: string;
  } {
    const intent = this.paymentIntents.get(paymentIntentId);
    if (!intent) throw new Error('Checkout not found.');
    const { user } = this.getCurrentUser();

    if (intent.ownerType === 'PERSONAL') {
      if (intent.ownerId !== user.id) {
        throw new Error('You do not have permission to manage this checkout.');
      }
      return { intent, actorRole: 'PERSONAL' };
    }

    const activeBiz = this.getActiveBusiness(user.id);
    const role = this.getActiveBusinessRole(activeBiz?.id);
    if (!activeBiz || intent.merchantBusinessId !== activeBiz.id || role === 'NONE' || role === 'VIEWER') {
      throw new Error('You do not have permission to edit this checkout.');
    }
    return { intent, actorRole: role };
  }

  public updatePaymentIntent(params: {
    paymentIntentId: string;
    checkoutMode?: CheckoutMode;
    orderReference?: string;
    linkedInvoiceNumber?: string;
    description?: string;
    customBrandName?: string;
    brandIcon?: string;
    brandAccentColor?: string;
    customerName?: string;
    customerEmail?: string;
    customerPhone?: string;
    successUrl?: string;
    cancelUrl?: string;
    expiresInMinutes?: number;
    expiresAt?: string;
    amountMinor?: bigint;
    minAmountMinor?: bigint;
    maxAmountMinor?: bigint;
  }): PaymentIntentRecord {
    const { intent, actorRole } = this.assertCanManagePaymentIntent(params.paymentIntentId);
    const { user } = this.getCurrentUser();
    this.syncCheckoutExpiration(intent);

    if (!intent.isAccountDefault && intent.status !== 'REQUIRES_ACTION') {
      throw new Error('Only open checkouts awaiting payment can be edited.');
    }

    if (
      (intent.pricingSource === 'ORDER' || intent.pricingSource === 'CART') &&
      (typeof params.amountMinor === 'bigint' || params.checkoutMode === 'CUSTOMER_ENTERS_AMOUNT')
    ) {
      throw new Error('Amount is locked to the linked order or shopping cart and cannot be manually overridden.');
    }

    if (typeof params.linkedInvoiceNumber === 'string') {
      const cleanedInv = params.linkedInvoiceNumber.trim().slice(0, 48);
      intent.linkedInvoiceNumber = cleanedInv || undefined;
      if (typeof params.orderReference !== 'string' && !intent.orderId) {
        intent.orderReference = cleanedInv;
      }
    }
    if (typeof params.orderReference === 'string') {
      const ref = params.orderReference.trim();
      if (ref.length > 48) {
        throw new Error('Checkout reference must be 48 characters or fewer.');
      }
      intent.orderReference = ref;
    }
    if (typeof params.description === 'string') {
      const desc = params.description.trim();
      if (desc.length < 2 || desc.length > 140) {
        throw new Error('Description must be between 2 and 140 characters.');
      }
      intent.description = desc;
    }
    if (typeof params.customBrandName === 'string') {
      const cleanedBrand = params.customBrandName.trim().slice(0, 80);
      intent.customBrandName = cleanedBrand || undefined;
      if (intent.ownerType === 'BUSINESS') {
        const biz = this.businesses.get(intent.merchantBusinessId);
        intent.merchantName = cleanedBrand || biz?.checkoutBrandName || biz?.displayName || intent.merchantName;
      } else {
        intent.merchantName = cleanedBrand || user.fullName;
      }
    }
    if (typeof params.brandIcon === 'string' && params.brandIcon.trim()) {
      intent.brandIcon = params.brandIcon.trim().slice(0, 24);
    }
    if (typeof params.brandAccentColor === 'string' && params.brandAccentColor.trim()) {
      intent.brandAccentColor = params.brandAccentColor.trim().slice(0, 24);
    }
    if (typeof params.customerName === 'string') {
      intent.customerName = params.customerName.trim().slice(0, 80) || undefined;
    }
    if (typeof params.customerEmail === 'string') {
      intent.customerEmail = params.customerEmail.trim().slice(0, 120) || undefined;
    }
    if (typeof params.customerPhone === 'string') {
      intent.customerPhone = params.customerPhone.trim().slice(0, 40) || undefined;
    }
    if (typeof params.successUrl === 'string') {
      intent.successUrl = sanitizeRedirectUrl(params.successUrl, 'Success return URL');
    }
    if (typeof params.cancelUrl === 'string') {
      intent.cancelUrl = sanitizeRedirectUrl(params.cancelUrl, 'Cancel return URL');
    }
    if (!intent.isAccountDefault && (params.expiresInMinutes !== undefined || params.expiresAt !== undefined)) {
      intent.expiresAt = this.resolveCheckoutExpiryIso(params.expiresInMinutes, params.expiresAt);
    }

    if (params.checkoutMode === 'CUSTOMER_ENTERS_AMOUNT') {
      intent.checkoutMode = 'CUSTOMER_ENTERS_AMOUNT';
      intent.pricingSource = 'CUSTOMER_ENTERED';
      intent.amountMinor = null;
      intent.formattedAmount = `Customer enters (${intent.currency})`;
    } else if (params.checkoutMode === 'FIXED_AMOUNT') {
      intent.checkoutMode = 'FIXED_AMOUNT';
      if (intent.pricingSource === 'CUSTOMER_ENTERED') {
        intent.pricingSource = 'MERCHANT_FIXED';
      }
      if (typeof params.amountMinor !== 'bigint' && (!intent.amountMinor || BigInt(intent.amountMinor) <= 0n)) {
        throw new Error('A positive fixed amount is required when switching to Fixed Amount mode.');
      }
    }

    if (typeof params.minAmountMinor === 'bigint') {
      if (params.minAmountMinor <= 0n) throw new Error('Minimum amount must be greater than zero.');
      intent.minAmountMinor = params.minAmountMinor.toString();
    }
    if (typeof params.maxAmountMinor === 'bigint') {
      if (params.maxAmountMinor <= 0n) throw new Error('Maximum amount must be greater than zero.');
      intent.maxAmountMinor = params.maxAmountMinor.toString();
    }
    if (typeof params.amountMinor === 'bigint' && intent.checkoutMode === 'FIXED_AMOUNT') {
      if (params.amountMinor <= 0n) throw new Error('Amount must be greater than zero.');
      intent.amountMinor = params.amountMinor.toString();
      intent.formattedAmount = formatMoney(createMoney(params.amountMinor, intent.currency));
    }

    if (intent.isAccountDefault && intent.status !== 'REQUIRES_ACTION') {
      intent.status = 'REQUIRES_ACTION';
    }

    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole,
      action: 'PAYMENT_INTENT_UPDATED',
      resourceType: 'PAYMENT_INTENT',
      resourceId: intent.id,
      details: {
        checkoutMode: intent.checkoutMode,
        orderReference: intent.orderReference,
        description: intent.description,
        amountMinor: intent.amountMinor,
        isAccountDefault: intent.isAccountDefault,
      },
    });

    return intent;
  }

  public deletePaymentIntent(paymentIntentId: string): void {
    const { intent, actorRole } = this.assertCanManagePaymentIntent(paymentIntentId);
    const { user } = this.getCurrentUser();
    this.syncCheckoutExpiration(intent);

    if (intent.isAccountDefault || intent.deletable === false) {
      throw new Error(
        'Account default checkouts cannot be deleted. You can modify its details at any time.'
      );
    }
    if (
      intent.status !== 'REQUIRES_ACTION' &&
      intent.status !== 'EXPIRED' &&
      intent.status !== 'CANCELLED'
    ) {
      throw new Error('Completed or processed checkouts cannot be deleted. Issue a refund instead.');
    }

    this.paymentIntents.delete(paymentIntentId);
    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole,
      action: 'PAYMENT_INTENT_DELETED',
      resourceType: 'PAYMENT_INTENT',
      resourceId: paymentIntentId,
      details: { orderReference: intent.orderReference },
    });
  }

  public expirePaymentIntent(paymentIntentId: string): PaymentIntentRecord {
    const { intent, actorRole } = this.assertCanManagePaymentIntent(paymentIntentId);
    const { user } = this.getCurrentUser();

    if (intent.isAccountDefault || intent.deletable === false) {
      throw new Error('Account default checkouts do not expire.');
    }
    if (intent.status !== 'REQUIRES_ACTION') {
      throw new Error(`Only open checkout sessions awaiting payment can be expired (current: ${intent.status}).`);
    }

    intent.status = 'EXPIRED';
    intent.expiresAt = new Date().toISOString();

    this.emitWebhookEvent(
      'checkout.expired',
      {
        payment_intent_id: intent.id,
        transaction_reference: intent.transactionReference,
        order_reference: intent.orderReference || undefined,
        currency: intent.currency,
        expires_at: intent.expiresAt,
      },
      intent.merchantBusinessId
    );

    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole,
      action: 'PAYMENT_INTENT_EXPIRED',
      resourceType: 'PAYMENT_INTENT',
      resourceId: intent.id,
      details: { orderReference: intent.orderReference, expiresAt: intent.expiresAt },
    });
    return intent;
  }

  public cancelPendingPayout(payoutId: string): void {
    const payout = this.payouts.get(payoutId);
    if (!payout) throw new Error('Payout not found.');
    const { user } = this.getCurrentUser();
    const activeBiz = this.getActiveBusiness(user.id);
    const role = this.getActiveBusinessRole(activeBiz?.id);

    if (
      !activeBiz ||
      payout.businessId !== activeBiz.id ||
      role === 'NONE' ||
      (!hasBusinessPermission(role, 'business:initiate_payout') &&
        !hasBusinessPermission(role, 'business:approve_payout'))
    ) {
      throw new Error('You do not have permission to cancel this payout.');
    }
    if (payout.status !== 'PENDING_APPROVAL') {
      throw new Error('Only pending payouts awaiting approval can be cancelled.');
    }

    const sourceAcc = this.accounts.get(payout.sourceAccountId);
    if (sourceAcc) {
      this.ledger.releaseHold(sourceAcc.ledgerAccountId, BigInt(payout.amountMinor));
    }

    this.payouts.delete(payoutId);
    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: role,
      action: 'PENDING_PAYOUT_CANCELLED',
      resourceType: 'PAYOUT',
      resourceId: payoutId,
      details: { releasedHoldMinor: payout.amountMinor, destinationName: payout.destinationName },
    });
  }

  public createDeveloperApp(params: { name: string; description: string }): DeveloperAppRecord {
    const id = `app_${crypto.randomBytes(5).toString('hex')}`;
    const app: DeveloperAppRecord = {
      id,
      ownerUserId: this.activeUserId,
      businessId: this.getActiveBusiness(this.activeUserId)?.id || '',
      name: params.name.trim(),
      environment: 'SANDBOX',
      description: params.description.trim(),
      status: 'ACTIVE',
      createdAt: new Date().toISOString(),
    };
    this.developerApps.set(id, app);
    return app;
  }

  public generateApiKey(params: { appId: string; scopes: string[]; label?: string }): {
    record: ApiKeyRecord;
    rawSecretOnce: string;
    publishableKey: string;
    encryptedKeyOnce: string;
  } {
    const app = this.developerApps.get(params.appId);
    if (!app) throw new Error('Developer application not found.');

    const pubToken = `lp_pub_test_${crypto.randomBytes(14).toString('hex')}`;
    const secToken = `lp_sec_test_${crypto.randomBytes(18).toString('hex')}`;
    const encToken = `lp_enc_test_${crypto.randomBytes(18).toString('hex')}`;
    const id = `key_${crypto.randomBytes(5).toString('hex')}`;
    const secMasked = this.maskApiKeyToken(secToken, 'lp_sec_test_');
    const encMasked = this.maskApiKeyToken(encToken, 'lp_enc_test_');

    const record: ApiKeyRecord = {
      id,
      appId: app.id,
      appName: app.name,
      businessId: app.businessId,
      label: (params.label || app.name).trim().slice(0, 80),
      keyPrefix: 'lp_sec_test_',
      maskedKey: secMasked,
      publishableKey: pubToken,
      secretKeyMasked: secMasked,
      encryptedKeyMasked: encMasked,
      scopes: params.scopes,
      environment: 'SANDBOX',
      status: 'ACTIVE',
      createdAt: new Date().toISOString(),
    };
    this.apiKeys.set(id, record);
    this.apiKeySecrets.set(id, {
      secretKeyHash: this.hashApiKeyToken(secToken),
      encryptedKeyCiphertext: this.encryptKeyMaterial(encToken),
      businessId: app.businessId,
      appId: app.id,
    });

    const { user } = this.getCurrentUser();
    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: 'DEVELOPER',
      action: 'SANDBOX_API_KEY_GENERATED',
      resourceType: 'API_KEY',
      resourceId: id,
      details: { appId: app.id, businessId: app.businessId, scopes: params.scopes },
    });

    return { record, rawSecretOnce: secToken, publishableKey: pubToken, encryptedKeyOnce: encToken };
  }

  public createBusinessApiKeyPair(params: {
    businessId: string;
    label: string;
    scopes?: string[];
  }): {
    record: ApiKeyRecord;
    publishableKey: string;
    secretKeyOnce: string;
    encryptedKeyOnce: string;
  } {
    const { user } = this.getCurrentUser();
    const role = this.getActiveBusinessRole(params.businessId);
    if (role === 'NONE' || !hasBusinessPermission(role, 'business:manage_team')) {
      throw new Error('Only a Business Owner or Admin can create API keys.');
    }
    const biz = this.businesses.get(params.businessId);
    if (!biz) throw new Error('Business entity not found.');

    const label = params.label.trim().slice(0, 80);
    if (label.length < 2) {
      throw new Error('Enter a descriptive API key label (at least 2 characters).');
    }

    let app = Array.from(this.developerApps.values()).find((a) => a.businessId === biz.id);
    if (!app) {
      app = {
        id: `app_${crypto.randomBytes(5).toString('hex')}`,
        ownerUserId: user.id,
        businessId: biz.id,
        name: `${biz.displayName} API`,
        environment: 'SANDBOX',
        description: `API credential integration for ${biz.displayName}`,
        status: 'ACTIVE',
        createdAt: new Date().toISOString(),
      };
      this.developerApps.set(app.id, app);
    }

    const scopes =
      Array.isArray(params.scopes) && params.scopes.length > 0
        ? params.scopes
        : ['payment_intents:write', 'payment_intents:read', 'products:read', 'webhooks:read'];

    const generated = this.generateApiKey({ appId: app.id, scopes, label });
    return {
      record: generated.record,
      publishableKey: generated.publishableKey,
      secretKeyOnce: generated.rawSecretOnce,
      encryptedKeyOnce: generated.encryptedKeyOnce,
    };
  }

  public rotateBusinessApiKeyPair(params: {
    businessId: string;
    keyId: string;
  }): {
    record: ApiKeyRecord;
    publishableKey: string;
    secretKeyOnce: string;
    encryptedKeyOnce: string;
  } {
    const { user } = this.getCurrentUser();
    const role = this.getActiveBusinessRole(params.businessId);
    if (role === 'NONE' || !hasBusinessPermission(role, 'business:manage_team')) {
      throw new Error('Only a Business Owner or Admin can rotate API keys.');
    }
    const key = this.apiKeys.get(params.keyId);
    if (!key || key.businessId !== params.businessId) {
      throw new Error('API key not found for this business.');
    }
    if (key.status === 'REVOKED') {
      throw new Error('Revoked API keys cannot be rotated. Generate a new key pair instead.');
    }

    const pubToken = `lp_pub_test_${crypto.randomBytes(14).toString('hex')}`;
    const secToken = `lp_sec_test_${crypto.randomBytes(18).toString('hex')}`;
    const encToken = `lp_enc_test_${crypto.randomBytes(18).toString('hex')}`;
    const secMasked = this.maskApiKeyToken(secToken, 'lp_sec_test_');
    const encMasked = this.maskApiKeyToken(encToken, 'lp_enc_test_');

    key.publishableKey = pubToken;
    key.keyPrefix = 'lp_sec_test_';
    key.maskedKey = secMasked;
    key.secretKeyMasked = secMasked;
    key.encryptedKeyMasked = encMasked;
    key.rotatedAt = new Date().toISOString();

    this.apiKeySecrets.set(key.id, {
      secretKeyHash: this.hashApiKeyToken(secToken),
      encryptedKeyCiphertext: this.encryptKeyMaterial(encToken),
      businessId: params.businessId,
      appId: key.appId,
    });

    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: role,
      action: 'BUSINESS_API_KEY_ROTATED',
      resourceType: 'API_KEY',
      resourceId: key.id,
      details: { businessId: params.businessId, label: key.label },
    });

    return { record: key, publishableKey: pubToken, secretKeyOnce: secToken, encryptedKeyOnce: encToken };
  }

  public revokeBusinessApiKey(params: { businessId: string; keyId: string }): ApiKeyRecord {
    const { user } = this.getCurrentUser();
    const role = this.getActiveBusinessRole(params.businessId);
    if (role === 'NONE' || !hasBusinessPermission(role, 'business:manage_team')) {
      throw new Error('Only a Business Owner or Admin can revoke API keys.');
    }
    const key = this.apiKeys.get(params.keyId);
    if (!key || key.businessId !== params.businessId) {
      throw new Error('API key not found for this business.');
    }
    key.status = 'REVOKED';
    this.apiKeySecrets.delete(key.id);

    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: role,
      action: 'BUSINESS_API_KEY_REVOKED',
      resourceType: 'API_KEY',
      resourceId: key.id,
      details: { businessId: params.businessId, label: key.label },
    });
    return key;
  }

  public authenticateThirdPartyApiKey(
    token: string,
    mode: 'SECRET' | 'PUBLISHABLE_OR_SECRET'
  ): { keyRecord: ApiKeyRecord; businessId: string } | null {
    const trimmed = token.trim();
    if (!trimmed) return null;

    const candidateHash = this.hashApiKeyToken(trimmed);
    for (const key of this.apiKeys.values()) {
      if (key.status !== 'ACTIVE' || !key.businessId) continue;
      if (mode === 'PUBLISHABLE_OR_SECRET' && key.publishableKey === trimmed) {
        return { keyRecord: key, businessId: key.businessId };
      }
      const secretMeta = this.apiKeySecrets.get(key.id);
      if (secretMeta && secretMeta.secretKeyHash.length === candidateHash.length) {
        const match = crypto.timingSafeEqual(
          Buffer.from(secretMeta.secretKeyHash, 'hex'),
          Buffer.from(candidateHash, 'hex')
        );
        if (match) {
          return { keyRecord: key, businessId: key.businessId };
        }
      }
    }
    return null;
  }

  public listBusinessProducts(businessId: string): MerchantProductRecord[] {
    return Array.from(this.products.values()).filter((p) => p.merchantBusinessId === businessId);
  }

  public getPublicProductById(productId: string, expectedBusinessId?: string): MerchantProductRecord | null {
    const prod = this.products.get(productId.trim());
    if (!prod || !prod.active) return null;
    if (expectedBusinessId && prod.merchantBusinessId !== expectedBusinessId) return null;
    return prod;
  }

  public createMerchantProduct(params: {
    businessId: string;
    productId?: string;
    name: string;
    description: string;
    billingType: 'RECURRING' | 'ONE_TIME';
    billingInterval?: 'WEEKLY' | 'MONTHLY' | 'ANNUAL';
    currency: CurrencyCode;
    unitAmountMinor: bigint;
  }): MerchantProductRecord {
    const { user } = this.getCurrentUser();
    const role = this.getActiveBusinessRole(params.businessId);
    if (role === 'NONE' || role === 'VIEWER') {
      throw new Error('You do not have permission to create products or subscriptions for this business.');
    }
    const biz = this.businesses.get(params.businessId);
    if (!biz) throw new Error('Business entity not found.');

    const name = params.name.trim().slice(0, 100);
    if (name.length < 2) throw new Error('Product name must be at least 2 characters.');
    const description = params.description.trim().slice(0, 300);
    if (description.length < 4) throw new Error('Product description must be at least 4 characters.');
    if (!isSupportedCurrency(params.currency)) {
      throw new Error(`Unsupported product currency: ${params.currency}`);
    }
    if (params.unitAmountMinor <= 0n) {
      throw new Error('Product price must be greater than zero.');
    }

    let id: string;
    if (params.productId && params.productId.trim()) {
      const cleanedId = params.productId.trim().toLowerCase();
      if (!/^[a-z0-9][a-z0-9_-]{2,47}$/.test(cleanedId)) {
        throw new Error('Product ID must be 3–48 URL-safe characters (letters, numbers, _ or -).');
      }
      id = cleanedId.startsWith('prod_') ? cleanedId : `prod_${cleanedId}`;
      if (this.products.has(id)) {
        throw new Error(`Product ID "${id}" is already in use. Choose another ID.`);
      }
    } else {
      id = `prod_${crypto.randomBytes(5).toString('hex')}`;
    }

    const now = new Date().toISOString();
    const record: MerchantProductRecord = {
      id,
      merchantBusinessId: biz.id,
      name,
      description,
      billingType: params.billingType === 'ONE_TIME' ? 'ONE_TIME' : 'RECURRING',
      billingInterval:
        params.billingType === 'ONE_TIME'
          ? undefined
          : params.billingInterval || 'MONTHLY',
      currency: params.currency,
      unitAmountMinor: params.unitAmountMinor.toString(),
      formattedPrice: formatMoney(createMoney(params.unitAmountMinor, params.currency)),
      active: true,
      createdAt: now,
      updatedAt: now,
    };
    this.products.set(id, record);

    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: role,
      action: 'MERCHANT_PRODUCT_CREATED',
      resourceType: 'MERCHANT_PRODUCT',
      resourceId: id,
      details: { name: record.name, currency: record.currency, unitAmountMinor: record.unitAmountMinor },
    });

    return record;
  }

  public updateMerchantProduct(params: {
    businessId: string;
    productId: string;
    name?: string;
    description?: string;
    billingType?: 'RECURRING' | 'ONE_TIME';
    billingInterval?: 'WEEKLY' | 'MONTHLY' | 'ANNUAL';
    unitAmountMinor?: bigint;
    active?: boolean;
  }): MerchantProductRecord {
    const { user } = this.getCurrentUser();
    const role = this.getActiveBusinessRole(params.businessId);
    if (role === 'NONE' || role === 'VIEWER') {
      throw new Error('You do not have permission to edit products for this business.');
    }
    const product = this.products.get(params.productId);
    if (!product || product.merchantBusinessId !== params.businessId) {
      throw new Error('Product not found.');
    }

    if (typeof params.name === 'string') {
      const cleaned = params.name.trim().slice(0, 100);
      if (cleaned.length < 2) throw new Error('Product name must be at least 2 characters.');
      product.name = cleaned;
    }
    if (typeof params.description === 'string') {
      const cleaned = params.description.trim().slice(0, 300);
      if (cleaned.length < 4) throw new Error('Product description must be at least 4 characters.');
      product.description = cleaned;
    }
    if (params.billingType === 'ONE_TIME' || params.billingType === 'RECURRING') {
      product.billingType = params.billingType;
      product.billingInterval =
        params.billingType === 'ONE_TIME'
          ? undefined
          : params.billingInterval || product.billingInterval || 'MONTHLY';
    } else if (params.billingInterval && product.billingType === 'RECURRING') {
      product.billingInterval = params.billingInterval;
    }
    if (typeof params.unitAmountMinor === 'bigint') {
      if (params.unitAmountMinor <= 0n) throw new Error('Product price must be greater than zero.');
      product.unitAmountMinor = params.unitAmountMinor.toString();
      product.formattedPrice = formatMoney(createMoney(params.unitAmountMinor, product.currency));
    }
    if (typeof params.active === 'boolean') {
      product.active = params.active;
    }
    product.updatedAt = new Date().toISOString();

    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: role,
      action: 'MERCHANT_PRODUCT_UPDATED',
      resourceType: 'MERCHANT_PRODUCT',
      resourceId: product.id,
      details: { name: product.name, active: product.active, unitAmountMinor: product.unitAmountMinor },
    });

    return product;
  }

  public deleteMerchantProduct(params: { businessId: string; productId: string }): void {
    const { user } = this.getCurrentUser();
    const role = this.getActiveBusinessRole(params.businessId);
    if (role === 'NONE' || role === 'VIEWER') {
      throw new Error('You do not have permission to delete products for this business.');
    }
    const product = this.products.get(params.productId);
    if (!product || product.merchantBusinessId !== params.businessId) {
      throw new Error('Product not found.');
    }
    this.products.delete(params.productId);
    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: role,
      action: 'MERCHANT_PRODUCT_DELETED',
      resourceType: 'MERCHANT_PRODUCT',
      resourceId: params.productId,
      details: { name: product.name },
    });
  }

  public createDeveloperProductCheckout(params: {
    businessId: string;
    productId: string;
    customerName?: string;
    customerEmail?: string;
    linkedInvoiceNumber?: string;
    successUrl?: string;
    cancelUrl?: string;
  }): PaymentIntentRecord {
    return this.createPaymentIntent({
      merchantBusinessId: params.businessId,
      productId: params.productId,
      customerName: params.customerName,
      customerEmail: params.customerEmail,
      linkedInvoiceNumber: params.linkedInvoiceNumber,
      successUrl: params.successUrl,
      cancelUrl: params.cancelUrl,
      systemBusinessAuth: true,
    });
  }

  public createDeveloperCheckoutForm(params: {
    businessId: string;
    productId?: string;
    checkoutMode?: CheckoutMode;
    currency?: CurrencyCode;
    amountMinor?: bigint;
    minAmountMinor?: bigint;
    maxAmountMinor?: bigint;
    orderReference?: string;
    description?: string;
    customBrandName?: string;
    customerName?: string;
    customerEmail?: string;
    customerPhone?: string;
    linkedInvoiceNumber?: string;
    successUrl?: string;
    cancelUrl?: string;
    expiresInMinutes?: number;
    expiresAt?: string;
  }): PaymentIntentRecord {
    return this.createPaymentIntent({
      merchantBusinessId: params.businessId,
      productId: params.productId,
      checkoutMode: params.checkoutMode,
      currency: params.currency,
      amountMinor: params.amountMinor,
      minAmountMinor: params.minAmountMinor,
      maxAmountMinor: params.maxAmountMinor,
      orderReference: params.orderReference,
      description: params.description,
      customBrandName: params.customBrandName,
      customerName: params.customerName,
      customerEmail: params.customerEmail,
      customerPhone: params.customerPhone,
      linkedInvoiceNumber: params.linkedInvoiceNumber,
      successUrl: params.successUrl,
      cancelUrl: params.cancelUrl,
      expiresInMinutes: params.expiresInMinutes,
      expiresAt: params.expiresAt,
      systemBusinessAuth: true,
    });
  }

  public getBusinessProfileById(businessId: string): BusinessProfile | undefined {
    return this.businesses.get(businessId);
  }

  public findPaymentIntentByIdOrReference(
    identifier: string,
    businessId?: string
  ): PaymentIntentRecord | undefined {
    const cleaned = identifier.trim();
    if (!cleaned) return undefined;
    const direct = this.paymentIntents.get(cleaned);
    if (direct && (!businessId || direct.merchantBusinessId === businessId)) {
      return direct;
    }
    for (const pi of this.paymentIntents.values()) {
      if (businessId && pi.merchantBusinessId !== businessId) continue;
      if (
        pi.gatewayReference === cleaned ||
        pi.transactionReference === cleaned ||
        (pi.orderReference && pi.orderReference === cleaned)
      ) {
        return pi;
      }
    }
    return undefined;
  }

  /**
   * Standard Gateway Building Block #1: Initialize Payment (POST /api/payments/initialize)
   * Stripe/Paystack-compatible merchant initialization using integer minor units, unique reference,
   * callbackUrl (?reference=... auto-appended), customer email, and metadata.
   */
  public initializeGatewayPayment(params: {
    businessId: string;
    amountMinor: bigint;
    currency?: CurrencyCode;
    email?: unknown;
    customerEmail?: unknown;
    customerName?: unknown;
    customerPhone?: unknown;
    shippingAddress?: unknown;
    billingAddress?: unknown;
    note?: unknown;
    lineItems?: unknown;
    shippingMinor?: unknown;
    discountMinor?: unknown;
    checkoutSource?: unknown;
    skipCustomerForm?: unknown;
    checkoutCustomerFields?: unknown;
    customerIdentity?: unknown;
    reference?: string;
    callbackUrl?: string;
    cancelUrl?: string;
    description?: string;
    metadata?: Record<string, unknown>;
    expiresInMinutes?: number;
    applicationFeeAmountMinor?: bigint;
    connectedPlatformClientId?: string;
  }): {
    reference: string;
    sessionId: string;
    checkoutPath: string;
    callbackUrlWithReference?: string;
    intent: PaymentIntentRecord;
  } {
    const biz = this.businesses.get(params.businessId);
    if (!biz) throw new Error('Merchant business not found.');

    const handoff = validateAndNormalizeCheckoutHandoff({
      checkoutSource: params.checkoutSource,
      skipCustomerForm: params.skipCustomerForm,
      checkoutCustomerFields: params.checkoutCustomerFields,
      merchantDefaultCustomerFields: biz.checkoutCustomerFields,
      customerIdentity: params.customerIdentity,
      customerName: params.customerName,
      customerEmail: params.customerEmail,
      email: params.email,
      customerPhone: params.customerPhone,
      shippingAddress: params.shippingAddress,
      billingAddress: params.billingAddress,
      note: params.note,
      lineItems: params.lineItems,
      shippingMinor: params.shippingMinor,
      discountMinor: params.discountMinor,
    });

    const cleanRef =
      sanitizeGatewayReference(params.reference) ||
      `lp_ref_${crypto.randomBytes(8).toString('hex')}`;
    const baseMetadata = sanitizeGatewayMetadata(params.metadata) || {};

    if (params.applicationFeeAmountMinor !== undefined) {
      if (params.applicationFeeAmountMinor < 0n || params.applicationFeeAmountMinor >= params.amountMinor) {
        throw new Error('applicationFeeAmount must be non-negative and strictly less than payment amount.');
      }
      baseMetadata.application_fee_amount_minor = params.applicationFeeAmountMinor.toString();
    }
    if (params.connectedPlatformClientId) {
      baseMetadata.connect_platform_client_id = params.connectedPlatformClientId;
      baseMetadata.looma_merchant_id = formatConnectMerchantId(params.businessId);
    }
    const cleanMetadata = Object.keys(baseMetadata).length > 0 ? baseMetadata : undefined;

    const existingDuplicate = this.findPaymentIntentByIdOrReference(cleanRef, params.businessId);
    if (existingDuplicate) {
      throw new Error(`Duplicate payment reference "${cleanRef}". Use a unique reference per payment attempt.`);
    }

    const cleanCallbackUrl =
      params.callbackUrl !== undefined && params.callbackUrl.trim()
        ? sanitizeRedirectUrl(params.callbackUrl, 'Callback URL')
        : biz.defaultSuccessUrl;
    const callbackUrlWithReference = cleanCallbackUrl
      ? appendReferenceToCallbackUrl(cleanCallbackUrl, cleanRef)
      : undefined;

    const intent = this.createPaymentIntent({
      merchantBusinessId: params.businessId,
      checkoutMode: 'FIXED_AMOUNT',
      currency: params.currency || biz.defaultCurrency,
      amountMinor: params.amountMinor,
      orderReference: cleanRef,
      gatewayReference: cleanRef,
      callbackUrl: cleanCallbackUrl,
      successUrl: callbackUrlWithReference,
      cancelUrl: params.cancelUrl,
      customerEmail: handoff.customerEmail,
      customerName: handoff.customerName,
      customerPhone: handoff.customerPhone,
      shippingAddress: handoff.shippingAddress,
      billingAddress: handoff.billingAddress,
      note: handoff.note,
      lineItems: handoff.lineItems,
      shippingMinor: handoff.shippingMinor,
      discountMinor: handoff.discountMinor,
      checkoutSource: handoff.checkoutSource,
      skipCustomerForm: handoff.skipCustomerForm,
      checkoutCustomerFields: handoff.checkoutCustomerFields,
      customerIdentity: handoff.customerIdentity,
      description:
        params.description?.trim() ||
        (cleanMetadata && typeof cleanMetadata.description === 'string'
          ? cleanMetadata.description
          : `Payment ${cleanRef}`),
      metadata: cleanMetadata,
      expiresInMinutes: params.expiresInMinutes,
      systemBusinessAuth: true,
    });

    return {
      reference: cleanRef,
      sessionId: intent.id,
      checkoutPath: `/checkout/${encodeURIComponent(cleanRef)}`,
      callbackUrlWithReference,
      intent,
    };
  }

  // ============================================================================
  // OAUTH 2.0 & STRIPE CONNECT-STYLE MERCHANT AUTHORIZATION ENGINE
  // ============================================================================

  public getConnectMerchantId(businessId: string): string {
    return formatConnectMerchantId(businessId);
  }

  public createOAuthConnectClient(params: {
    businessId: string;
    name: string;
    description?: string;
    websiteUrl?: string;
    redirectUris: string[];
    allowedScopes?: string[];
  }): { client: OAuthConnectClientRecord } {
    const { user } = this.getCurrentUser();
    if (user.accountType !== 'BUSINESS') {
      throw new Error('Only Business accounts can register OAuth 2.0 Connect clients.');
    }
    const role = this.getActiveBusinessRole(params.businessId);
    if (role !== 'OWNER' && role !== 'ADMIN') {
      throw new Error('Only a Business Owner or Admin can create OAuth 2.0 Connect clients.');
    }

    const cleanName = String(params.name || '').trim().slice(0, 80);
    if (cleanName.length < 2) {
      throw new Error('Platform / application name must be at least 2 characters.');
    }

    if (!Array.isArray(params.redirectUris) || params.redirectUris.length === 0) {
      throw new Error('At least one valid OAuth redirect URI is required.');
    }
    if (params.redirectUris.length > 10) {
      throw new Error('A maximum of 10 redirect URIs can be registered per OAuth client.');
    }
    const cleanRedirectUris = Array.from(
      new Set(params.redirectUris.map((uri) => sanitizeOAuthRedirectUri(uri)))
    );

    const cleanWebsite = params.websiteUrl?.trim()
      ? sanitizeRedirectUrl(params.websiteUrl, 'Platform website URL')
      : undefined;

    const allowedScopes = parseAndValidateOAuthScopes(
      params.allowedScopes && params.allowedScopes.length > 0
        ? params.allowedScopes
        : [...DEFAULT_CONNECT_SCOPES]
    );

    const id = `oac_${crypto.randomBytes(6).toString('hex')}`;
    const clientId = `ca_lp_${crypto.randomBytes(8).toString('hex')}`;
    const now = new Date().toISOString();

    const record: OAuthConnectClientRecord = {
      id,
      clientId,
      ownerBusinessId: params.businessId,
      name: cleanName,
      description: String(params.description || 'Connected OAuth 2.0 merchant platform').trim().slice(0, 200),
      websiteUrl: cleanWebsite,
      redirectUris: cleanRedirectUris,
      allowedScopes,
      isPlatformVerified: false,
      status: 'ACTIVE',
      createdAt: now,
      updatedAt: now,
    };

    this.oauthClients.set(clientId, record);

    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: role,
      action: 'OAUTH_CONNECT_CLIENT_CREATED',
      resourceType: 'OAUTH_CLIENT',
      resourceId: clientId,
      details: { name: cleanName, redirectUriCount: cleanRedirectUris.length, allowedScopes },
    });

    return { client: record };
  }

  public listOAuthConnectClients(businessId: string): OAuthConnectClientRecord[] {
    const activeBiz = this.getActiveBusiness();
    if (!activeBiz || activeBiz.id !== businessId) {
      throw new Error('Access denied for this business OAuth client registry.');
    }
    return Array.from(this.oauthClients.values()).filter(
      (c) => c.ownerBusinessId === businessId || c.isPlatformVerified
    );
  }

  public getOAuthConnectClient(businessId: string, clientId: string): OAuthConnectClientRecord | undefined {
    const activeBiz = this.getActiveBusiness();
    if (!activeBiz || activeBiz.id !== businessId) {
      throw new Error('Access denied for this business OAuth client registry.');
    }
    const client = this.oauthClients.get(clientId);
    if (!client) return undefined;
    if (client.ownerBusinessId !== businessId && !client.isPlatformVerified) return undefined;
    return client;
  }

  public updateOAuthConnectClient(params: {
    businessId: string;
    clientId: string;
    name?: string;
    description?: string;
    websiteUrl?: string | null;
    redirectUris?: string[];
    allowedScopes?: string[];
    status?: 'ACTIVE' | 'DISABLED';
  }): OAuthConnectClientRecord {
    const { user } = this.getCurrentUser();
    if (user.accountType !== 'BUSINESS') {
      throw new Error('Only Business accounts can update OAuth 2.0 Connect clients.');
    }
    const role = this.getActiveBusinessRole(params.businessId);
    if (role !== 'OWNER' && role !== 'ADMIN') {
      throw new Error('Only a Business Owner or Admin can update OAuth 2.0 Connect clients.');
    }
    const client = this.oauthClients.get(params.clientId);
    if (!client || client.ownerBusinessId !== params.businessId) {
      throw new Error('Editable OAuth client not found for this business.');
    }

    if (typeof params.name === 'string') {
      const cleanName = params.name.trim().slice(0, 80);
      if (cleanName.length < 2) {
        throw new Error('Platform / application name must be at least 2 characters.');
      }
      client.name = cleanName;
    }

    if (typeof params.description === 'string') {
      client.description = params.description.trim().slice(0, 200) || 'Connected OAuth 2.0 merchant platform';
    }

    if (params.websiteUrl !== undefined) {
      if (params.websiteUrl === null || !params.websiteUrl.trim()) {
        client.websiteUrl = undefined;
      } else {
        client.websiteUrl = sanitizeRedirectUrl(params.websiteUrl, 'Platform website URL');
      }
    }

    if (params.redirectUris !== undefined) {
      if (!Array.isArray(params.redirectUris) || params.redirectUris.length === 0) {
        throw new Error('At least one valid OAuth redirect URI is required.');
      }
      if (params.redirectUris.length > 10) {
        throw new Error('A maximum of 10 redirect URIs can be registered per OAuth client.');
      }
      client.redirectUris = Array.from(
        new Set(params.redirectUris.map((uri) => sanitizeOAuthRedirectUri(uri)))
      );
    }

    if (params.allowedScopes !== undefined) {
      if (!Array.isArray(params.allowedScopes) || params.allowedScopes.length === 0) {
        throw new Error('Select at least one allowed OAuth scope.');
      }
      client.allowedScopes = parseAndValidateOAuthScopes(params.allowedScopes);
    }

    if (params.status === 'ACTIVE' || params.status === 'DISABLED') {
      client.status = params.status;
    }

    client.updatedAt = new Date().toISOString();

    // Propagate updated display name / website to existing connection records
    for (const conn of this.oauthConnections.values()) {
      if (conn.clientId === client.clientId) {
        conn.clientName = client.name;
        conn.clientWebsiteUrl = client.websiteUrl;
      }
    }

    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: role,
      action: 'OAUTH_CONNECT_CLIENT_UPDATED',
      resourceType: 'OAUTH_CLIENT',
      resourceId: client.clientId,
      details: {
        name: client.name,
        status: client.status,
        redirectUriCount: client.redirectUris.length,
        allowedScopes: client.allowedScopes,
      },
    });

    return client;
  }

  public deleteOAuthConnectClient(params: { businessId: string; clientId: string }): void {
    const { user } = this.getCurrentUser();
    const role = this.getActiveBusinessRole(params.businessId);
    if (role !== 'OWNER' && role !== 'ADMIN') {
      throw new Error('Only a Business Owner or Admin can remove OAuth clients.');
    }
    const client = this.oauthClients.get(params.clientId);
    if (!client || client.ownerBusinessId !== params.businessId) {
      throw new Error('OAuth client not found for this business.');
    }
    this.oauthClients.delete(params.clientId);

    // Revoke all connections & tokens belonging to the deleted client
    for (const conn of this.oauthConnections.values()) {
      if (conn.clientId === params.clientId && conn.status === 'ACTIVE') {
        conn.status = 'REVOKED';
        conn.revokedAt = new Date().toISOString();
        this.revokeTokensForConnection(conn.id);
      }
    }

    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: role,
      action: 'OAUTH_CONNECT_CLIENT_DELETED',
      resourceType: 'OAUTH_CLIENT',
      resourceId: params.clientId,
      details: { name: client.name },
    });
  }

  public validateOAuthAuthorizeRequest(params: {
    clientId: string;
    redirectUri: string;
    responseType?: string;
    scope?: string;
    state?: string;
    codeChallenge?: string;
    codeChallengeMethod?: string;
  }): {
    client: {
      clientId: string;
      name: string;
      description: string;
      websiteUrl?: string;
      isPlatformVerified: boolean;
    };
    redirectUri: string;
    scopes: { id: OAuthConnectScope; label: string; description: string }[];
    scopeString: string;
    state?: string;
    pkceRequired: boolean;
    codeChallenge?: string;
    codeChallengeMethod?: 'S256';
  } {
    const responseType = (params.responseType || 'code').trim();
    if (responseType !== 'code') {
      throw new Error('Unsupported response_type. Only "code" (Authorization Code flow) is supported.');
    }

    const client = this.oauthClients.get(String(params.clientId || '').trim());
    if (!client || client.status !== 'ACTIVE') {
      throw new Error('Unknown or inactive OAuth client_id.');
    }

    const cleanRedirectUri = sanitizeOAuthRedirectUri(params.redirectUri);
    // Exact redirect_uri match against pre-registered URIs (blocks open redirects)
    const exactMatch = client.redirectUris.find((registered) => registered === cleanRedirectUri);
    if (!exactMatch) {
      throw new Error('The provided redirect_uri does not match any registered redirect URI for this OAuth client.');
    }

    const parsedScopes = parseAndValidateOAuthScopes(params.scope, client.allowedScopes);

    let codeChallenge: string | undefined;
    let codeChallengeMethod: 'S256' | undefined;
    if (params.codeChallenge && params.codeChallenge.trim()) {
      const method = (params.codeChallengeMethod || 'S256').trim();
      if (method !== 'S256') {
        throw new Error('Only PKCE code_challenge_method="S256" is supported.');
      }
      const trimmedChallenge = params.codeChallenge.trim();
      if (!/^[A-Za-z0-9_-]{43,128}$/.test(trimmedChallenge)) {
        throw new Error('Invalid PKCE code_challenge format.');
      }
      codeChallenge = trimmedChallenge;
      codeChallengeMethod = 'S256';
    }

    const scopeCatalogMap = new Map(OAUTH_CONNECT_SCOPES.map((s) => [s.id, s]));
    return {
      client: {
        clientId: client.clientId,
        name: client.name,
        description: client.description,
        websiteUrl: client.websiteUrl,
        isPlatformVerified: client.isPlatformVerified,
      },
      redirectUri: exactMatch,
      scopes: parsedScopes.map((id) => scopeCatalogMap.get(id)!),
      scopeString: parsedScopes.join(' '),
      state: params.state?.trim() ? params.state.trim().slice(0, 256) : undefined,
      pkceRequired: Boolean(codeChallenge),
      codeChallenge,
      codeChallengeMethod,
    };
  }

  public approveOAuthAuthorizeRequest(params: {
    clientId: string;
    redirectUri: string;
    responseType?: string;
    scope?: string;
    state?: string;
    codeChallenge?: string;
    codeChallengeMethod?: string;
  }): {
    code: string;
    redirectUrl: string;
    state?: string;
    businessId: string;
    loomaMerchantId: string;
    scopes: OAuthConnectScope[];
  } {
    const { user } = this.getCurrentUser();
    if (user.accountType !== 'BUSINESS') {
      throw new Error('Sign in with a Looma Pay Business / Merchant account to authorize Connect platforms.');
    }
    const activeBiz = this.getActiveBusiness();
    if (!activeBiz) {
      throw new Error('No active Business / Merchant profile is linked to your account.');
    }
    const role = this.getActiveBusinessRole(activeBiz.id);
    if (role !== 'OWNER' && role !== 'ADMIN') {
      throw new Error('Only a Business Owner or Admin can authorize OAuth Connect access.');
    }

    const validated = this.validateOAuthAuthorizeRequest(params);
    const rawCode = `lp_ac_${crypto.randomBytes(24).toString('hex')}`;
    const codeHash = hashOpaqueSecret(rawCode);
    const scopes = validated.scopes.map((s) => s.id);

    this.oauthAuthCodes.set(codeHash, {
      codeHash,
      clientId: validated.client.clientId,
      businessId: activeBiz.id,
      authorizedByUserId: user.id,
      authorizedByName: user.fullName,
      redirectUri: validated.redirectUri,
      scopes,
      codeChallenge: validated.codeChallenge,
      codeChallengeMethod: validated.codeChallengeMethod,
      expiresAtMs: Date.now() + 10 * 60 * 1000, // 10-minute short-lived single-use code
      used: false,
    });

    const redirectUrl = buildOAuthCallbackUrl(validated.redirectUri, {
      code: rawCode,
      state: validated.state,
    });

    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: role,
      action: 'OAUTH_CONNECT_AUTHORIZED',
      resourceType: 'BUSINESS',
      resourceId: activeBiz.id,
      details: { clientId: validated.client.clientId, clientName: validated.client.name, scopes },
    });

    return {
      code: rawCode,
      redirectUrl,
      state: validated.state,
      businessId: activeBiz.id,
      loomaMerchantId: formatConnectMerchantId(activeBiz.id),
      scopes,
    };
  }

  public denyOAuthAuthorizeRequest(params: {
    clientId: string;
    redirectUri: string;
    responseType?: string;
    scope?: string;
    state?: string;
  }): { redirectUrl: string; error: string; state?: string } {
    const validated = this.validateOAuthAuthorizeRequest(params);
    const redirectUrl = buildOAuthCallbackUrl(validated.redirectUri, {
      error: 'access_denied',
      errorDescription: 'The merchant declined the Connect authorization request.',
      state: validated.state,
    });
    return { redirectUrl, error: 'access_denied', state: validated.state };
  }

  private authenticateOAuthClientWithApiKey(clientId: string, apiSecretKey: string): OAuthConnectClientRecord {
    const cleanId = String(clientId || '').trim();
    const cleanSecret = String(apiSecretKey || '').trim();
    const client = this.oauthClients.get(cleanId);
    if (!client || client.status !== 'ACTIVE') {
      throw new Error('Invalid or inactive OAuth client_id.');
    }
    const keyAuth = this.authenticateThirdPartyApiKey(cleanSecret, 'SECRET');
    if (!keyAuth) {
      throw new Error('Invalid or revoked Business API Secret Key.');
    }
    if (client.ownerBusinessId && keyAuth.businessId !== client.ownerBusinessId) {
      throw new Error('This API Secret Key does not belong to the business that owns this OAuth client.');
    }
    return client;
  }

  private revokeTokensForConnection(connectionId: string): void {
    for (const tok of this.oauthTokens.values()) {
      if (tok.connectionId === connectionId) {
        tok.revoked = true;
      }
    }
  }

  public exchangeOAuthToken(params: {
    grantType: string;
    clientId: string;
    clientSecret?: string; // Default Business Secret API Key (lp_sec_...)
    code?: string;
    redirectUri?: string;
    codeVerifier?: string;
  }): {
    connected: true;
    auth_mode: 'default_api_key_with_connect_id';
    token_type: 'bearer';
    access_token: string;
    looma_merchant_id: string;
    connect_account_id: string;
    merchant_id: string;
    account_id: string;
    looma_user_id: string;
    stripe_user_id: string;
    business_id: string;
    looma_business_id: string;
    business_name: string;
    default_currency: CurrencyCode;
    custom_logo_url: string | null;
    checkout_icon: string;
    checkout_accent_color: string;
    scope: string;
    connected_at: string;
    livemode: false;
    account: {
      id: string;
      looma_merchant_id: string;
      business_id: string;
      display_name: string;
      default_currency: CurrencyCode;
      country_code: string;
      kyb_status: string;
      charges_enabled: boolean;
      payouts_enabled: boolean;
      custom_logo_url: string | null;
      checkout_icon: string;
      checkout_accent_color: string;
    };
  } {
    const grantType = String(params.grantType || 'authorization_code').trim();
    const rawCode = String(params.code || '').trim();
    const codeHash = rawCode ? hashOpaqueSecret(rawCode) : '';
    const authCode = codeHash ? this.oauthAuthCodes.get(codeHash) : undefined;

    const resolvedClientId = String(params.clientId || authCode?.clientId || '').trim();
    const client = this.oauthClients.get(resolvedClientId);
    if (!client || client.status !== 'ACTIVE') {
      throw new Error('Invalid or inactive OAuth client_id.');
    }

    if (grantType !== 'authorization_code') {
      throw new Error(
        'Unsupported grant_type. Use "authorization_code" to connect a merchant and obtain their Connect ID (lp_acct_...).'
      );
    }

    if (!rawCode) {
      throw new Error('Authorization code is required.');
    }
    if (!authCode || authCode.clientId !== client.clientId) {
      throw new Error('Invalid authorization code.');
    }
    if (authCode.used) {
      // RFC 6749 Section 4.1.2: Replay detection — revoke the connection associated with the replayed code
      if (authCode.connectionId) {
        const replayedConn = this.oauthConnections.get(authCode.connectionId);
        if (replayedConn && replayedConn.status === 'ACTIVE') {
          replayedConn.status = 'REVOKED';
          replayedConn.revokedAt = new Date().toISOString();
        }
        this.revokeTokensForConnection(authCode.connectionId);
      }
      throw new Error(
        'Authorization code has already been used. The merchant connection has been revoked for safety.'
      );
    }
    if (Date.now() > authCode.expiresAtMs) {
      authCode.used = true;
      throw new Error('Authorization code has expired. Restart the Connect authorization flow.');
    }

    if (params.redirectUri) {
      const cleanRedirect = sanitizeOAuthRedirectUri(params.redirectUri).replace(/\/+$/, '');
      const expectedRedirect = authCode.redirectUri.replace(/\/+$/, '');
      if (cleanRedirect !== expectedRedirect) {
        throw new Error('redirect_uri does not match the original authorization request.');
      }
    }

    // Require PKCE verification if code_challenge was sent, and verify Default Business Secret Key
    if (authCode.codeChallenge) {
      if (!params.codeVerifier || !verifyPkceS256(params.codeVerifier, authCode.codeChallenge)) {
        throw new Error('Invalid PKCE code_verifier.');
      }
    }
    if (params.clientSecret && params.clientSecret.trim() !== client.clientId) {
      this.authenticateOAuthClientWithApiKey(client.clientId, params.clientSecret);
    }

    authCode.used = true;

    const biz = this.businesses.get(authCode.businessId);
    if (!biz) {
      throw new Error('Merchant business account not found.');
    }
    const loomaMerchantId = formatConnectMerchantId(biz.id);
    const nowIso = new Date().toISOString();

    // Reuse or create Connect connection record for (clientId, businessId)
    let connection = Array.from(this.oauthConnections.values()).find(
      (c) => c.clientId === client.clientId && c.businessId === biz.id
    );
    if (connection) {
      connection.status = 'ACTIVE';
      connection.grantedScopes = [...authCode.scopes];
      connection.authorizedByUserId = authCode.authorizedByUserId;
      connection.authorizedByName = authCode.authorizedByName;
      connection.connectedAt = nowIso;
      connection.revokedAt = undefined;
    } else {
      const connId = `oconn_${crypto.randomBytes(6).toString('hex')}`;
      connection = {
        id: connId,
        clientId: client.clientId,
        clientName: client.name,
        clientWebsiteUrl: client.websiteUrl,
        businessId: biz.id,
        businessName: biz.displayName,
        loomaMerchantId,
        grantedScopes: [...authCode.scopes],
        authorizedByUserId: authCode.authorizedByUserId,
        authorizedByName: authCode.authorizedByName,
        status: 'ACTIVE',
        connectedAt: nowIso,
      };
      this.oauthConnections.set(connId, connection);
    }
    authCode.connectionId = connection.id;

    return {
      connected: true,
      auth_mode: 'default_api_key_with_connect_id',
      token_type: 'bearer',
      access_token: loomaMerchantId,
      looma_merchant_id: loomaMerchantId,
      connect_account_id: loomaMerchantId,
      merchant_id: loomaMerchantId,
      account_id: loomaMerchantId,
      looma_user_id: loomaMerchantId,
      stripe_user_id: loomaMerchantId,
      business_id: biz.id,
      looma_business_id: biz.id,
      business_name: biz.displayName,
      default_currency: biz.defaultCurrency,
      custom_logo_url: biz.customLogoUrl || null,
      checkout_icon: biz.checkoutIcon || 'initials',
      checkout_accent_color: biz.checkoutAccentColor || 'slate',
      scope: authCode.scopes.join(' '),
      connected_at: connection.connectedAt,
      livemode: false,
      account: {
        id: loomaMerchantId,
        looma_merchant_id: loomaMerchantId,
        business_id: biz.id,
        display_name: biz.displayName,
        default_currency: biz.defaultCurrency,
        country_code: biz.countryCode,
        kyb_status: biz.kybStatus,
        charges_enabled: true,
        payouts_enabled: true,
        custom_logo_url: biz.customLogoUrl || null,
        checkout_icon: biz.checkoutIcon || 'initials',
        checkout_accent_color: biz.checkoutAccentColor || 'slate',
      },
    };
  }

  public authenticateConnectMerchantWithApiKey(params: {
    bearerSecretKey: string;
    connectAccountId?: string;
    clientId?: string;
    requiredScopes?: OAuthConnectScope[];
  }): {
    businessId: string;
    authType: 'SECRET_KEY' | 'OAUTH_CONNECT';
    loomaMerchantId: string;
    clientId?: string;
    connectionId?: string;
    scopes?: OAuthConnectScope[];
  } | null {
    const cleanBearer = String(params.bearerSecretKey || '').trim();
    const keyAuth = this.authenticateThirdPartyApiKey(cleanBearer, 'SECRET');

    // Also allow authenticating directly when Bearer is the connected merchant ID (lp_acct_...) from /oauth/token
    if (!keyAuth && cleanBearer.startsWith('lp_acct_')) {
      const targetConnectId = String(params.connectAccountId || cleanBearer).trim();
      const cleanClientId = String(params.clientId || '').trim();
      const directConnections = Array.from(this.oauthConnections.values()).filter((conn) => {
        if (conn.status !== 'ACTIVE') return false;
        if (conn.loomaMerchantId !== targetConnectId) return false;
        if (cleanClientId && conn.clientId !== cleanClientId) return false;
        const client = this.oauthClients.get(conn.clientId);
        return Boolean(client && client.status === 'ACTIVE');
      });
      if (directConnections.length === 0) {
        return null;
      }
      const requiredScopes = params.requiredScopes || [];
      const matchingConn =
        requiredScopes.length === 0
          ? directConnections[0]
          : directConnections.find((conn) =>
              requiredScopes.every((reqScope) => {
                if (reqScope === 'payments:read' && conn.grantedScopes.includes('payments:write')) {
                  return true;
                }
                return conn.grantedScopes.includes(reqScope);
              })
            );
      if (!matchingConn) {
        const granted = directConnections[0].grantedScopes.join(', ');
        throw new Error(
          `Insufficient OAuth scope for Connect ID ${targetConnectId}. Required: ${requiredScopes.join(', ')} (granted: ${granted})`
        );
      }
      matchingConn.lastUsedAt = new Date().toISOString();
      return {
        businessId: matchingConn.businessId,
        authType: 'OAUTH_CONNECT',
        loomaMerchantId: matchingConn.loomaMerchantId,
        clientId: matchingConn.clientId,
        connectionId: matchingConn.id,
        scopes: [...matchingConn.grantedScopes],
      };
    }

    if (!keyAuth) return null;

    const cleanConnectId = String(params.connectAccountId || '').trim();
    if (!cleanConnectId) {
      return {
        businessId: keyAuth.businessId,
        authType: 'SECRET_KEY',
        loomaMerchantId: formatConnectMerchantId(keyAuth.businessId),
      };
    }

    const cleanClientId = String(params.clientId || '').trim();
    const candidateConnections = Array.from(this.oauthConnections.values()).filter((conn) => {
      if (conn.status !== 'ACTIVE') return false;
      if (conn.loomaMerchantId !== cleanConnectId) return false;
      if (cleanClientId && conn.clientId !== cleanClientId) return false;
      const client = this.oauthClients.get(conn.clientId);
      if (!client || client.status !== 'ACTIVE') return false;
      return client.ownerBusinessId === keyAuth.businessId;
    });

    if (candidateConnections.length === 0) {
      throw new Error(
        `No active OAuth Connect authorization found for Connect ID ${cleanConnectId}. Complete merchant OAuth authorization first.`
      );
    }

    const requiredScopes = params.requiredScopes || [];
    const matchingConn =
      requiredScopes.length === 0
        ? candidateConnections[0]
        : candidateConnections.find((conn) =>
            requiredScopes.every((reqScope) => {
              if (reqScope === 'payments:read' && conn.grantedScopes.includes('payments:write')) {
                return true;
              }
              return conn.grantedScopes.includes(reqScope);
            })
          );

    if (!matchingConn) {
      const granted = candidateConnections[0].grantedScopes.join(', ');
      throw new Error(
        `Insufficient OAuth scope for Connect ID ${cleanConnectId}. Required: ${requiredScopes.join(', ')} (granted: ${granted})`
      );
    }

    matchingConn.lastUsedAt = new Date().toISOString();
    return {
      businessId: matchingConn.businessId,
      authType: 'OAUTH_CONNECT',
      loomaMerchantId: matchingConn.loomaMerchantId,
      clientId: matchingConn.clientId,
      connectionId: matchingConn.id,
      scopes: [...matchingConn.grantedScopes],
    };
  }

  public getConnectedAccountSummary(businessId: string, scopes?: OAuthConnectScope[]) {
    const biz = this.businesses.get(businessId);
    if (!biz) throw new Error('Connected merchant business not found.');
    const bizAccounts = Array.from(this.accounts.values()).filter(
      (a) => a.ownerType === 'BUSINESS' && a.ownerId === businessId
    );
    return {
      looma_merchant_id: formatConnectMerchantId(biz.id),
      business_id: biz.id,
      display_name: biz.displayName,
      checkout_brand_name: biz.checkoutBrandName || biz.displayName,
      legal_entity_name: biz.legalEntityName,
      country: biz.countryCode,
      default_currency: biz.defaultCurrency,
      supported_currencies: Array.from(new Set(bizAccounts.map((a) => a.currency))),
      kyb_status: biz.kybStatus,
      charges_enabled: biz.status === 'ACTIVE',
      payouts_enabled: biz.payoutDestinationVerified && biz.status === 'ACTIVE',
      supported_payment_methods: biz.supportedPaymentMethods || [...ALL_CHECKOUT_PAYMENT_RAILS],
      custom_logo_url: biz.customLogoUrl || null,
      checkout_icon: biz.checkoutIcon || 'initials',
      checkout_accent_color: biz.checkoutAccentColor || 'slate',
      ...(scopes ? { granted_scopes: scopes } : {}),
      livemode: false,
    };
  }

  public deauthorizeOAuthConnection(params: {
    clientId: string;
    clientSecret: string; // Default Business Secret API Key (lp_sec_...)
    loomaMerchantId: string;
  }): { deauthorized: true; looma_merchant_id: string; connection_id?: string } {
    const client = this.authenticateOAuthClientWithApiKey(params.clientId, params.clientSecret);
    const nowIso = new Date().toISOString();
    const targetMerchantId = String(params.loomaMerchantId || '').trim();
    if (!targetMerchantId) {
      throw new Error('Provide looma_merchant_id (e.g. lp_acct_...) to deauthorize a connected merchant.');
    }

    const target = Array.from(this.oauthConnections.values()).find(
      (c) => c.clientId === client.clientId && c.loomaMerchantId === targetMerchantId
    );
    if (target) {
      target.status = 'REVOKED';
      target.revokedAt = nowIso;
      this.revokeTokensForConnection(target.id);
      return {
        deauthorized: true,
        looma_merchant_id: target.loomaMerchantId,
        connection_id: target.id,
      };
    }

    return { deauthorized: true, looma_merchant_id: targetMerchantId };
  }

  public revokeBusinessOAuthConnection(params: {
    businessId: string;
    connectionId: string;
  }): OAuthConnectConnectionRecord {
    const { user } = this.getCurrentUser();
    const role = this.getActiveBusinessRole(params.businessId);
    if (role !== 'OWNER' && role !== 'ADMIN') {
      throw new Error('Only a Business Owner or Admin can disconnect authorized OAuth platforms.');
    }
    const conn = this.oauthConnections.get(params.connectionId);
    if (!conn || conn.businessId !== params.businessId) {
      throw new Error('Connected platform authorization not found for this business.');
    }
    conn.status = 'REVOKED';
    conn.revokedAt = new Date().toISOString();
    this.revokeTokensForConnection(conn.id);

    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: role,
      action: 'OAUTH_CONNECT_REVOKED',
      resourceType: 'OAUTH_CONNECTION',
      resourceId: conn.id,
      details: { clientId: conn.clientId, clientName: conn.clientName },
    });

    return conn;
  }

  /**
   * Standard Gateway Building Block #3: Verify Payment (GET /api/payments/verify/:reference)
   * Returns authoritative ledger-backed status (`paid`, `pending`, `failed`, or `refunded`),
   * verified amount, currency, and transaction ID strictly scoped to the authenticated merchant.
   */
  public verifyGatewayPayment(
    businessId: string,
    reference: string
  ): {
    reference: string;
    sessionId: string;
    status: GatewayPaymentStatus;
    rawStatus: string;
    paid: boolean;
    refunded: boolean;
    amount: number;
    amountMinor: string;
    formattedAmount: string;
    currency: CurrencyCode;
    transactionId: string | null;
    transactionReference: string;
    email: string | null;
    customerName: string | null;
    customerEmail: string | null;
    customerPhone: string | null;
    shippingAddress: CheckoutAddress | null;
    billingAddress: CheckoutAddress | null;
    note: string | null;
    lineItems: CheckoutLineItem[];
    shippingMinor: string | null;
    discountMinor: string | null;
    checkoutSource: CheckoutSource;
    skipCustomerForm: boolean;
    checkoutCustomerFields: CheckoutCustomerField[];
    customerIdentity: CustomerIdentityRecord;
    paymentMethod: string | null;
    metadata: Record<string, unknown>;
    callbackUrl: string | null;
    paidAt: string | null;
    refundedAt: string | null;
    refundTransactionId: string | null;
    createdAt: string;
    expiresAt: string;
  } | null {
    const intent = this.findPaymentIntentByIdOrReference(reference, businessId);
    if (!intent) return null;
    this.syncCheckoutExpiration(intent);

    const tx = intent.transactionId ? this.transactions.get(intent.transactionId) : undefined;
    const isRefunded = Boolean(intent.refundedAt || tx?.status === 'REFUNDED' || tx?.status === 'REVERSED');
    const gatewayStatus = mapIntentStatusToGatewayStatus(intent.status, isRefunded);
    const verifiedMinor = tx?.amountMinor || intent.amountMinor || '0';
    const resolvedCheckoutSource: CheckoutSource =
      intent.checkoutSource || tx?.checkoutSource || 'external_checkout';
    const resolvedSkipCustomerForm =
      resolvedCheckoutSource === 'looma_commerce' ? true : intent.skipCustomerForm === true;
    const resolvedCustomerIdentity: CustomerIdentityRecord =
      intent.customerIdentity ||
      tx?.customerIdentity || {
        model: 'guest_checkout',
        loomaUserId: null,
        customerId: null,
        businessProfileId: null,
      };
    const resolvedCustomerName = intent.customerName || tx?.customerName || null;
    const resolvedCustomerEmail = intent.customerEmail || tx?.customerEmail || null;
    const resolvedCustomerPhone = intent.customerPhone || tx?.customerPhone || null;

    return {
      reference: intent.gatewayReference || intent.orderReference || intent.id,
      sessionId: intent.id,
      status: gatewayStatus,
      rawStatus: intent.status,
      paid: intent.status === 'SUCCEEDED' || isRefunded,
      refunded: isRefunded,
      amount: Number(verifiedMinor),
      amountMinor: verifiedMinor,
      formattedAmount: tx?.formattedAmount || intent.formattedAmount,
      currency: intent.currency,
      transactionId: tx?.id || intent.transactionId || null,
      transactionReference: tx?.reference || intent.transactionReference,
      email: resolvedCustomerEmail,
      customerName: resolvedCustomerName,
      customerEmail: resolvedCustomerEmail,
      customerPhone: resolvedCustomerPhone,
      shippingAddress: intent.shippingAddress || null,
      billingAddress: intent.billingAddress || null,
      note: intent.note || null,
      lineItems: intent.lineItems ? intent.lineItems.map((li) => ({ ...li })) : [],
      shippingMinor: intent.shippingMinor || null,
      discountMinor: intent.discountMinor || null,
      checkoutSource: resolvedCheckoutSource,
      skipCustomerForm: resolvedSkipCustomerForm,
      checkoutCustomerFields:
        resolvedCheckoutSource === 'looma_commerce' || resolvedSkipCustomerForm
          ? []
          : intent.checkoutCustomerFields
          ? [...intent.checkoutCustomerFields]
          : [...DEFAULT_CHECKOUT_CUSTOMER_FIELDS],
      customerIdentity: resolvedCustomerIdentity,
      paymentMethod: intent.paymentMethod || tx?.channel || null,
      metadata: intent.metadata || {},
      callbackUrl: intent.callbackUrl || intent.successUrl || null,
      paidAt: intent.paidAt || tx?.postedAt || null,
      refundedAt: intent.refundedAt || null,
      refundTransactionId: intent.refundTransactionId || null,
      createdAt: intent.createdAt,
      expiresAt: intent.expiresAt,
    };
  }

  /**
   * Standard Gateway Building Block #4 (Optional): Refund Payment (POST /api/payments/refund)
   * Merchant secret-key authenticated double-entry contra-reversal scoped strictly to the merchant.
   */
  public refundGatewayPayment(params: {
    businessId: string;
    reference?: string;
    transactionId?: string;
    reason?: string;
  }): {
    reference: string;
    transactionId: string;
    refundTransactionId: string;
    refundReference: string;
    amount: number;
    amountMinor: string;
    formattedAmount: string;
    currency: CurrencyCode;
    reason: string;
    status: 'refunded';
    refundedAt: string;
  } {
    let intent: PaymentIntentRecord | undefined;
    let originalTx: TransactionRecord | undefined;

    if (params.reference && params.reference.trim()) {
      intent = this.findPaymentIntentByIdOrReference(params.reference.trim(), params.businessId);
      if (intent?.transactionId) {
        originalTx = this.transactions.get(intent.transactionId);
      }
    }
    if (!originalTx && params.transactionId && params.transactionId.trim()) {
      const candidate = this.transactions.get(params.transactionId.trim());
      if (candidate) {
        const destAcc = candidate.destinationAccountId
          ? this.accounts.get(candidate.destinationAccountId)
          : undefined;
        if (destAcc && destAcc.ownerType === 'BUSINESS' && destAcc.ownerId === params.businessId) {
          originalTx = candidate;
          const linkedPiId = candidate.metadata?.paymentIntentId;
          if (typeof linkedPiId === 'string') {
            intent = this.paymentIntents.get(linkedPiId);
          }
        }
      }
    }

    if (!originalTx) {
      throw new Error('Settled payment transaction not found for this merchant.');
    }
    if (originalTx.status === 'REFUNDED' || originalTx.status === 'REVERSED') {
      throw new Error(`Payment ${params.reference || originalTx.id} has already been refunded.`);
    }
    if (originalTx.status !== 'SUCCEEDED') {
      throw new Error(`Only paid transactions can be refunded (current status: ${originalTx.status}).`);
    }
    if (!originalTx.journalEntryId) {
      throw new Error('Transaction has no posted ledger entry to reverse.');
    }

    const cleanReason = (params.reason || 'Merchant gateway refund').trim().slice(0, 200);
    const revTxId = `tx_${crypto.randomBytes(6).toString('hex')}`;
    const refundRef = `LP-REF-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    const reversalEntry = this.ledger.reverseJournalEntry({
      originalEntryId: originalTx.journalEntryId,
      reversalTransactionId: revTxId,
      reason: cleanReason,
    });

    originalTx.status = 'REFUNDED';
    originalTx.ledgerPostingStatus = 'REVERSED';

    const amt = BigInt(originalTx.amountMinor);
    const formattedAmount = formatMoney(createMoney(amt, originalTx.currency));
    const gatewayReference =
      intent?.gatewayReference ||
      intent?.orderReference ||
      (typeof originalTx.metadata?.orderReference === 'string' ? originalTx.metadata.orderReference : '') ||
      originalTx.reference;

    const resolvedRefundCheckoutSource: CheckoutSource =
      intent?.checkoutSource || originalTx.checkoutSource || 'external_checkout';
    const resolvedRefundCustomerIdentity: CustomerIdentityRecord =
      intent?.customerIdentity ||
      originalTx.customerIdentity || {
        model: 'guest_checkout',
        loomaUserId: null,
        customerId: null,
        businessProfileId: null,
      };
    const resolvedRefundCustomerName = intent?.customerName || originalTx.customerName || null;
    const resolvedRefundCustomerEmail = intent?.customerEmail || originalTx.customerEmail || null;
    const resolvedRefundCustomerPhone = intent?.customerPhone || originalTx.customerPhone || null;

    const refundRecord: TransactionRecord = {
      id: revTxId,
      reference: refundRef,
      idempotencyKey: `refund-${originalTx.id}`,
      transactionType: 'REFUND',
      status: 'SUCCEEDED',
      currency: originalTx.currency,
      amountMinor: originalTx.amountMinor,
      feeMinor: '0',
      netAmountMinor: originalTx.amountMinor,
      formattedAmount,
      formattedFee: formatMoney(createMoney(0n, originalTx.currency)),
      formattedNet: formattedAmount,
      sourceAccountId: originalTx.destinationAccountId,
      sourceAccountLabel: originalTx.destinationAccountLabel,
      destinationAccountId: originalTx.sourceAccountId,
      destinationAccountLabel: originalTx.sourceAccountLabel,
      authorizationStatus: 'AUTHORIZED',
      ledgerPostingStatus: 'POSTED',
      settlementStatus: 'SIMULATED_ONLY',
      reconciliationStatus: 'MATCHED',
      journalEntryId: reversalEntry.id,
      journalEntryNumber: reversalEntry.entryNumber,
      isSimulated: true,
      description: `Gateway Refund of ${gatewayReference}: ${cleanReason}`,
      channel: originalTx.channel,
      checkoutSource: resolvedRefundCheckoutSource,
      customerIdentity: resolvedRefundCustomerIdentity,
      customerName: resolvedRefundCustomerName || undefined,
      customerEmail: resolvedRefundCustomerEmail || undefined,
      customerPhone: resolvedRefundCustomerPhone || undefined,
      metadata: {
        originalTransactionId: originalTx.id,
        originalReference: originalTx.reference,
        gatewayReference,
        reason: cleanReason,
      },
      createdBy: `api_key:${params.businessId}`,
      createdAt: reversalEntry.postedAt,
      postedAt: reversalEntry.postedAt,
    };

    this.transactions.set(revTxId, refundRecord);

    if (intent) {
      intent.refundedAt = reversalEntry.postedAt;
      intent.refundTransactionId = revTxId;
    }

    this.recordAudit({
      actorId: `api_key:${params.businessId}`,
      actorName: this.businesses.get(params.businessId)?.displayName || params.businessId,
      actorRole: 'MERCHANT_API_KEY',
      action: 'GATEWAY_REFUND_CONTRA_POSTED',
      resourceType: 'TRANSACTION',
      resourceId: originalTx.id,
      details: {
        gatewayReference,
        refundTransactionId: revTxId,
        reversalEntryNumber: reversalEntry.entryNumber,
        reason: cleanReason,
      },
    });

    const refundWebhookData = {
      reference: gatewayReference,
      status: 'refunded',
      amount: Number(refundRecord.amountMinor),
      amountMinor: refundRecord.amountMinor,
      currency: refundRecord.currency,
      transactionId: originalTx.id,
      refundTransactionId: revTxId,
      reason: cleanReason,
      customerName: resolvedRefundCustomerName,
      customerEmail: resolvedRefundCustomerEmail,
      customerPhone: resolvedRefundCustomerPhone,
      checkoutSource: resolvedRefundCheckoutSource,
      customerIdentity: resolvedRefundCustomerIdentity,
      metadata: intent?.metadata || {},
      refundedAt: reversalEntry.postedAt,
      original_transaction_id: originalTx.id,
      refund_transaction_id: revTxId,
      amount_minor: refundRecord.amountMinor,
    };
    this.emitWebhookEvent('payment.refunded', refundWebhookData, params.businessId);
    this.emitWebhookEvent('refund.completed', refundWebhookData, params.businessId);

    return {
      reference: gatewayReference,
      transactionId: originalTx.id,
      refundTransactionId: revTxId,
      refundReference: refundRef,
      amount: Number(refundRecord.amountMinor),
      amountMinor: refundRecord.amountMinor,
      formattedAmount,
      currency: refundRecord.currency,
      reason: cleanReason,
      status: 'refunded',
      refundedAt: reversalEntry.postedAt,
    };
  }

  public getDeveloperCheckoutForm(businessId: string, checkoutFormId: string): PaymentIntentRecord | null {
    const found = this.findPaymentIntentByIdOrReference(checkoutFormId, businessId);
    if (!found || found.merchantBusinessId !== businessId) return null;
    this.syncCheckoutExpiration(found);
    return found;
  }

  public deleteDeveloperCheckoutForm(businessId: string, checkoutFormId: string): PaymentIntentRecord | null {
    const found = this.findPaymentIntentByIdOrReference(checkoutFormId, businessId);
    if (!found || found.merchantBusinessId !== businessId) return null;
    this.syncCheckoutExpiration(found);

    if (found.isAccountDefault || found.deletable === false) {
      throw new Error('Account default checkouts cannot be deleted.');
    }
    if (
      found.status !== 'REQUIRES_ACTION' &&
      found.status !== 'EXPIRED' &&
      found.status !== 'CANCELLED'
    ) {
      throw new Error('Completed or processed checkouts cannot be deleted. Issue a refund instead.');
    }

    this.paymentIntents.delete(found.id);
    this.recordAudit({
      actorId: 'api_secret_key',
      actorName: 'Developer API Key',
      actorRole: 'BUSINESS_API',
      action: 'PAYMENT_INTENT_DELETED',
      resourceType: 'PAYMENT_INTENT',
      resourceId: found.id,
      details: { businessId, orderReference: found.orderReference },
    });
    return found;
  }

  public listDeveloperCheckoutSessions(
    businessId: string,
    filters?: { status?: string; limit?: number }
  ): PaymentIntentRecord[] {
    const requestedStatus = filters?.status?.trim().toUpperCase();
    const limit =
      filters?.limit !== undefined && Number.isFinite(filters.limit) && filters.limit > 0
        ? Math.min(100, Math.floor(filters.limit))
        : 50;
    const rows: PaymentIntentRecord[] = [];
    for (const intent of this.paymentIntents.values()) {
      if (intent.merchantBusinessId !== businessId) continue;
      this.syncCheckoutExpiration(intent);
      if (requestedStatus && requestedStatus !== 'ALL' && intent.status !== requestedStatus) continue;
      rows.push(intent);
    }
    return rows
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
      .slice(0, limit);
  }

  public registerWebhookEndpoint(params: {
    appId: string;
    url: string;
    subscribedEvents: string[];
  }): WebhookEndpointRecord {
    const app = this.developerApps.get(params.appId);
    if (!app) throw new Error('Developer application not found.');

    const cleanUrl = sanitizeRedirectUrl(params.url, 'Webhook endpoint URL');
    if (!cleanUrl) throw new Error('Webhook endpoint URL is required.');
    assertSafeOutboundWebhookUrl(cleanUrl);

    const id = `wh_${crypto.randomBytes(5).toString('hex')}`;
    const rawSecret = `whsec_looma_${crypto.randomBytes(16).toString('hex')}`;
    const record: WebhookEndpointRecord = {
      id,
      appId: app.id,
      businessId: app.businessId,
      url: cleanUrl,
      signingSecretMasked: `${rawSecret.slice(0, 18)}****************${rawSecret.slice(-4)}`,
      subscribedEvents: params.subscribedEvents,
      status: 'ACTIVE',
      createdAt: new Date().toISOString(),
    };
    this.webhookEndpoints.set(id, record);
    this.webhookSecrets.set(id, rawSecret);
    return record;
  }

  public createBusinessWebhookEndpoint(params: {
    businessId: string;
    url: string;
    subscribedEvents?: string[];
    signingSecret?: string;
  }): { endpoint: WebhookEndpointRecord; signingSecretOnce: string } {
    const { user } = this.getCurrentUser();
    const role = this.getActiveBusinessRole(params.businessId);
    if (role !== 'OWNER' && role !== 'ADMIN') {
      throw new Error('Only a Business Owner or Admin can register webhook endpoints.');
    }
    const cleanUrl = sanitizeRedirectUrl(params.url, 'Webhook endpoint URL');
    if (!cleanUrl) {
      throw new Error('A valid HTTPS webhook URL is required.');
    }
    assertSafeOutboundWebhookUrl(cleanUrl);
    const bizApp = Array.from(this.developerApps.values()).find((a) => a.businessId === params.businessId);
    const id = `wh_${crypto.randomBytes(5).toString('hex')}`;
    const customSecret = params.signingSecret?.trim();
    if (customSecret && (customSecret.length < 16 || customSecret.length > 128)) {
      throw new Error('Custom shared webhook secret must be between 16 and 128 characters.');
    }
    const signingSecretOnce = customSecret || `whsec_looma_${crypto.randomBytes(16).toString('hex')}`;
    const events =
      Array.isArray(params.subscribedEvents) && params.subscribedEvents.length > 0
        ? params.subscribedEvents
        : [
            'payment.created',
            'payment.succeeded',
            'payment.failed',
            'payment.refunded',
            'checkout.expired',
            'refund.completed',
          ];
    const endpoint: WebhookEndpointRecord = {
      id,
      appId: bizApp?.id || `app_${params.businessId}`,
      businessId: params.businessId,
      url: cleanUrl,
      signingSecretMasked: `${signingSecretOnce.slice(0, 12)}****************${signingSecretOnce.slice(-4)}`,
      subscribedEvents: events,
      status: 'ACTIVE',
      createdAt: new Date().toISOString(),
    };
    this.webhookEndpoints.set(id, endpoint);
    this.webhookSecrets.set(id, signingSecretOnce);
    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: role,
      action: 'BUSINESS_WEBHOOK_CREATED',
      resourceType: 'WEBHOOK_ENDPOINT',
      resourceId: id,
      details: { url: cleanUrl, events },
    });
    return { endpoint, signingSecretOnce };
  }

  public toggleBusinessWebhookEndpoint(params: {
    businessId: string;
    endpointId: string;
  }): WebhookEndpointRecord {
    const { user } = this.getCurrentUser();
    const role = this.getActiveBusinessRole(params.businessId);
    if (role !== 'OWNER' && role !== 'ADMIN') {
      throw new Error('Only a Business Owner or Admin can modify webhook endpoints.');
    }
    const ep = this.webhookEndpoints.get(params.endpointId);
    if (!ep || ep.businessId !== params.businessId) {
      throw new Error('Webhook endpoint not found for this business.');
    }
    ep.status = ep.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE';
    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: role,
      action: 'BUSINESS_WEBHOOK_TOGGLED',
      resourceType: 'WEBHOOK_ENDPOINT',
      resourceId: ep.id,
      details: { status: ep.status },
    });
    return ep;
  }

  public rotateBusinessWebhookSecret(params: {
    businessId: string;
    endpointId: string;
  }): { endpoint: WebhookEndpointRecord; signingSecretOnce: string } {
    const { user } = this.getCurrentUser();
    const role = this.getActiveBusinessRole(params.businessId);
    if (role !== 'OWNER' && role !== 'ADMIN') {
      throw new Error('Only a Business Owner or Admin can rotate webhook signing secrets.');
    }
    const ep = this.webhookEndpoints.get(params.endpointId);
    if (!ep || ep.businessId !== params.businessId) {
      throw new Error('Webhook endpoint not found for this business.');
    }
    const signingSecretOnce = `whsec_looma_${crypto.randomBytes(16).toString('hex')}`;
    ep.signingSecretMasked = `${signingSecretOnce.slice(0, 18)}****************${signingSecretOnce.slice(-4)}`;
    this.webhookSecrets.set(ep.id, signingSecretOnce);
    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: role,
      action: 'BUSINESS_WEBHOOK_SECRET_ROTATED',
      resourceType: 'WEBHOOK_ENDPOINT',
      resourceId: ep.id,
      details: { url: ep.url },
    });
    return { endpoint: ep, signingSecretOnce };
  }

  public deleteBusinessWebhookEndpoint(params: { businessId: string; endpointId: string }): void {
    const { user } = this.getCurrentUser();
    const role = this.getActiveBusinessRole(params.businessId);
    if (role !== 'OWNER' && role !== 'ADMIN') {
      throw new Error('Only a Business Owner or Admin can remove webhook endpoints.');
    }
    const ep = this.webhookEndpoints.get(params.endpointId);
    if (!ep || ep.businessId !== params.businessId) {
      throw new Error('Webhook endpoint not found for this business.');
    }
    this.webhookEndpoints.delete(ep.id);
    this.webhookSecrets.delete(ep.id);
    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: role,
      action: 'BUSINESS_WEBHOOK_DELETED',
      resourceType: 'WEBHOOK_ENDPOINT',
      resourceId: ep.id,
      details: { url: ep.url },
    });
  }

  public sendBusinessTestWebhook(params: {
    businessId: string;
    endpointId: string;
    eventType?: string;
  }): WebhookDeliveryRecord {
    const role = this.getActiveBusinessRole(params.businessId);
    if (role !== 'OWNER' && role !== 'ADMIN') {
      throw new Error('Only a Business Owner or Admin can send test webhook events.');
    }
    const ep = this.webhookEndpoints.get(params.endpointId);
    if (!ep || ep.businessId !== params.businessId) {
      throw new Error('Webhook endpoint not found for this business.');
    }
    return this.sendTestWebhook(ep.id, params.eventType || 'payment.succeeded');
  }

  public submitKycCase(params: {
    requestedTier: 'TIER_1' | 'TIER_2' | 'TIER_3';
    idDocumentType: string;
    idDocumentNumber: string;
    tinNumber?: string;
  }): KycCaseRecord {
    const validationError = validateKycSubmission(params);
    if (validationError) {
      throw new Error(validationError);
    }
    const { user, financialProfile } = this.getCurrentUser();
    const id = `kyc_${crypto.randomBytes(5).toString('hex')}`;
    const masked = maskDocumentIdentifier(params.idDocumentNumber);

    const record: KycCaseRecord = {
      id,
      userId: user.id,
      userFullName: user.fullName,
      userEmail: user.email,
      requestedTier: params.requestedTier,
      status: 'IN_REVIEW',
      idDocumentType: params.idDocumentType.trim(),
      idDocumentNumberMasked: masked,
      tinNumber: params.tinNumber?.trim() || undefined,
      socialBadgePresent: user.socialVerifiedBadge,
      submittedAt: new Date().toISOString(),
    };
    this.kycCases.set(id, record);

    if (financialProfile.kycStatus !== 'APPROVED') {
      financialProfile.kycStatus = 'PENDING_REVIEW';
      financialProfile.updatedAt = record.submittedAt;
    }

    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: 'CUSTOMER',
      action: 'KYC_VERIFICATION_SUBMITTED',
      resourceType: 'KYC_CASE',
      resourceId: id,
      details: { requestedTier: params.requestedTier, documentType: record.idDocumentType },
    });

    return record;
  }

  public reviewKycCase(params: {
    caseId: string;
    decision: 'APPROVED' | 'REJECTED';
    notes: string;
  }): KycCaseRecord {
    const { user } = this.getCurrentUser();
    if (!hasAdminPermission(user.adminRole, 'admin:review_kyc') && user.adminRole !== 'ADMIN_FINANCE') {
      throw new Error(
        `RBAC Policy Denial: Active identity ${user.fullName} (Admin Role: ${user.adminRole}) lacks 'admin:review_kyc' compliance review authority.`
      );
    }

    const kycCase = this.kycCases.get(params.caseId);
    if (!kycCase) throw new Error('KYC case not found.');

    kycCase.status = params.decision;
    kycCase.reviewerNotes = params.notes;
    kycCase.decidedAt = new Date().toISOString();

    const profile = this.profiles.get(kycCase.userId);
    if (profile) {
      if (params.decision === 'APPROVED') {
        profile.kycStatus = 'APPROVED';
        profile.kycTier = kycCase.requestedTier;
        profile.updatedAt = kycCase.decidedAt;
      } else if (profile.kycStatus !== 'APPROVED') {
        profile.kycStatus = 'REJECTED';
        profile.updatedAt = kycCase.decidedAt;
      }
    }

    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: user.adminRole,
      action: `KYC_CASE_${params.decision}`,
      resourceType: 'KYC_CASE',
      resourceId: kycCase.id,
      details: { targetUser: kycCase.userFullName, notes: params.notes },
    });

    this.emitWebhookEvent(params.decision === 'APPROVED' ? 'kyc.approved' : 'kyc.rejected', {
      kyc_case_id: kycCase.id,
      user_id: kycCase.userId,
      tier: kycCase.requestedTier,
    });

    return kycCase;
  }

  public submitKybCase(params: KybSubmissionInput & { businessId?: string }): KybCaseRecord {
    const validationError = validateKybSubmission(params);
    if (validationError) {
      throw new Error(validationError);
    }
    const { user } = this.getCurrentUser();
    const userBusinesses = Array.from(this.businesses.values()).filter(
      (b) => b.ownerUserId === user.id || b.members.some((m) => m.userId === user.id)
    );
    const business = params.businessId
      ? userBusinesses.find((b) => b.id === params.businessId)
      : userBusinesses[0];

    if (!business) {
      throw new Error('No business profile found for this account.');
    }

    const id = `kyb_${crypto.randomBytes(5).toString('hex')}`;
    const now = new Date().toISOString();
    const record: KybCaseRecord = {
      id,
      businessId: business.id,
      userId: user.id,
      submittedByName: user.fullName,
      submittedByEmail: user.email,
      legalName: params.legalName.trim(),
      registrationNumber: params.registrationNumber.trim(),
      taxId: params.taxId.trim(),
      entityType: params.entityType.trim(),
      countryCode: params.countryCode.trim().toUpperCase(),
      registeredAddress: params.registeredAddress.trim(),
      beneficialOwnerName: params.beneficialOwnerName.trim(),
      beneficialOwnerOwnershipPct: Math.round(Number(params.beneficialOwnerOwnershipPct)),
      beneficialOwnerIdMasked: maskDocumentIdentifier(params.beneficialOwnerIdNumber),
      incorporationDocumentRef: params.incorporationDocumentRef?.trim() || undefined,
      websiteUrl: params.websiteUrl?.trim() || undefined,
      status: 'IN_REVIEW',
      submittedAt: now,
    };

    this.kybCases.set(id, record);
    business.legalEntityName = record.legalName;
    business.registrationNumber = record.registrationNumber;
    business.tin = record.taxId;
    business.kybStatus = 'PENDING';

    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: 'BUSINESS_OWNER',
      action: 'KYB_VERIFICATION_SUBMITTED',
      resourceType: 'KYB_CASE',
      resourceId: id,
      details: {
        businessId: business.id,
        legalName: record.legalName,
        registrationNumber: record.registrationNumber,
        entityType: record.entityType,
      },
    });

    return record;
  }

  public reviewKybCase(params: {
    caseId: string;
    decision: 'APPROVED' | 'REJECTED';
    notes: string;
  }): KybCaseRecord {
    const { user } = this.getCurrentUser();
    if (!hasAdminPermission(user.adminRole, 'admin:review_kyc') && user.adminRole !== 'ADMIN_FINANCE') {
      throw new Error(
        `RBAC Policy Denial: Active identity ${user.fullName} (Admin Role: ${user.adminRole}) lacks 'admin:review_kyc' compliance review authority.`
      );
    }

    const kybCase = this.kybCases.get(params.caseId);
    if (!kybCase) throw new Error('KYB case not found.');

    const now = new Date().toISOString();
    kybCase.status = params.decision;
    kybCase.reviewerNotes = params.notes;
    kybCase.decidedAt = now;

    const business = this.businesses.get(kybCase.businessId);
    if (business) {
      business.kybStatus = params.decision;
    }

    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: user.adminRole,
      action: `KYB_CASE_${params.decision}`,
      resourceType: 'KYB_CASE',
      resourceId: kybCase.id,
      details: {
        businessId: kybCase.businessId,
        legalName: kybCase.legalName,
        notes: params.notes,
      },
    });

    this.emitWebhookEvent(params.decision === 'APPROVED' ? 'kyb.approved' : 'kyb.rejected', {
      kyb_case_id: kybCase.id,
      business_id: kybCase.businessId,
      legal_name: kybCase.legalName,
      status: params.decision,
    });

    return kybCase;
  }

  // ============================================================================
  // PERSONAL PAY: LINKED PAYMENT METHODS, RECURRING SUBSCRIPTIONS & MFA
  // ============================================================================

  public addPaymentMethod(params: {
    methodType: 'MOBILE_MONEY' | 'BANK_ACCOUNT' | 'TOKENIZED_CARD';
    provider: string;
    providerId?: string;
    label: string;
    identifierLast4: string;
    currency: CurrencyCode;
    expiry?: string;
    dialPrefix?: string;
    bankRail?: string;
  }): PaymentMethodRecord {
    const { user } = this.getCurrentUser();
    const cleanLast4 = params.identifierLast4.replace(/[^0-9]/g, '').slice(-4);
    if (cleanLast4.length < 4) {
      throw new Error('Please provide at least the last 4 digits of your payment method.');
    }
    const maskedIdentifier = formatMaskedPaymentIdentifier({
      methodType: params.methodType,
      provider: params.provider,
      providerId: params.providerId,
      identifierLast4: cleanLast4,
      currency: params.currency,
      expiry: params.expiry,
      dialPrefix: params.dialPrefix,
      bankRail: params.bankRail,
    });

    const id = `pm_${crypto.randomBytes(5).toString('hex')}`;
    const existingForUser = Array.from(this.paymentMethods.values()).filter((m) => m.userId === user.id);
    const record: PaymentMethodRecord = {
      id,
      userId: user.id,
      methodType: params.methodType,
      provider: params.provider.trim(),
      label: params.label.trim(),
      maskedIdentifier,
      currency: params.currency,
      isDefault: existingForUser.length === 0,
      verified: true,
      createdAt: new Date().toISOString(),
    };
    this.paymentMethods.set(id, record);

    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: 'CUSTOMER',
      action: 'PAYMENT_METHOD_LINKED',
      resourceType: 'PAYMENT_METHOD',
      resourceId: id,
      details: { methodType: record.methodType, provider: record.provider, maskedIdentifier },
    });

    return record;
  }

  public removePaymentMethod(methodId: string): void {
    const { user } = this.getCurrentUser();
    const pm = this.paymentMethods.get(methodId);
    if (!pm) throw new Error('Payment method not found.');
    if (pm.userId !== user.id) throw new Error('Cannot remove another user payment method.');
    this.paymentMethods.delete(methodId);

    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: 'CUSTOMER',
      action: 'PAYMENT_METHOD_REMOVED',
      resourceType: 'PAYMENT_METHOD',
      resourceId: methodId,
      details: { label: pm.label },
    });
  }

  public updatePaymentMethod(params: {
    methodId: string;
    label?: string;
    provider?: string;
  }): PaymentMethodRecord {
    const { user } = this.getCurrentUser();
    const pm = this.paymentMethods.get(params.methodId);
    if (!pm || pm.userId !== user.id) throw new Error('Payment method not found.');
    if (typeof params.label === 'string') {
      const cleaned = params.label.trim();
      if (cleaned.length < 2) throw new Error('Nickname must be at least 2 characters.');
      pm.label = cleaned;
    }
    if (typeof params.provider === 'string') {
      const cleaned = params.provider.trim();
      if (cleaned.length < 2) throw new Error('Provider name must be at least 2 characters.');
      pm.provider = cleaned;
    }

    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: 'CUSTOMER',
      action: 'PAYMENT_METHOD_UPDATED',
      resourceType: 'PAYMENT_METHOD',
      resourceId: pm.id,
      details: { label: pm.label, provider: pm.provider },
    });

    return pm;
  }

  public setDefaultPaymentMethod(methodId: string): PaymentMethodRecord {
    const { user } = this.getCurrentUser();
    const pm = this.paymentMethods.get(methodId);
    if (!pm || pm.userId !== user.id) throw new Error('Payment method not found.');
    for (const item of this.paymentMethods.values()) {
      if (item.userId === user.id) {
        item.isDefault = item.id === methodId;
      }
    }
    return pm;
  }

  public createSubscription(params: {
    merchantName: string;
    planName: string;
    amountMinor: bigint;
    interval: 'MONTHLY' | 'ANNUAL';
    sourceAccountId: string;
  }): SubscriptionRecord {
    const { user } = this.getCurrentUser();
    const sourceAcc = this.accounts.get(params.sourceAccountId);
    if (!sourceAcc || sourceAcc.ownerType !== 'USER' || sourceAcc.ownerId !== user.id) {
      throw new Error('Select one of your personal wallets to fund this subscription.');
    }
    const merchantName = params.merchantName.trim();
    const planName = params.planName.trim();
    if (merchantName.length < 2 || planName.length < 2) {
      throw new Error('Enter both a merchant name and plan name.');
    }
    if (params.amountMinor <= 0n) {
      throw new Error('Subscription amount must be greater than zero.');
    }

    const nextDate = new Date();
    if (params.interval === 'ANNUAL') {
      nextDate.setFullYear(nextDate.getFullYear() + 1);
    } else {
      nextDate.setMonth(nextDate.getMonth() + 1);
    }

    const id = `sub_${crypto.randomBytes(5).toString('hex')}`;
    const record: SubscriptionRecord = {
      id,
      userId: user.id,
      merchantName,
      planName,
      currency: sourceAcc.currency,
      amountMinor: params.amountMinor.toString(),
      formattedAmount: formatMoney(createMoney(params.amountMinor, sourceAcc.currency)),
      interval: params.interval,
      status: 'ACTIVE',
      nextBillingDate: nextDate.toISOString().slice(0, 10),
      sourceAccountId: sourceAcc.id,
    };
    this.subscriptions.set(id, record);

    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: 'CUSTOMER',
      action: 'SUBSCRIPTION_CREATED',
      resourceType: 'SUBSCRIPTION',
      resourceId: id,
      details: { merchantName, planName, amountMinor: record.amountMinor },
    });

    return record;
  }

  public updateSubscription(params: {
    subscriptionId: string;
    merchantName?: string;
    planName?: string;
    amountMinor?: bigint;
    interval?: 'MONTHLY' | 'ANNUAL';
  }): SubscriptionRecord {
    const { user } = this.getCurrentUser();
    const sub = this.subscriptions.get(params.subscriptionId);
    if (!sub || sub.userId !== user.id) throw new Error('Subscription not found.');

    if (typeof params.merchantName === 'string') {
      const cleaned = params.merchantName.trim();
      if (cleaned.length < 2) throw new Error('Merchant name must be at least 2 characters.');
      sub.merchantName = cleaned;
    }
    if (typeof params.planName === 'string') {
      const cleaned = params.planName.trim();
      if (cleaned.length < 2) throw new Error('Plan name must be at least 2 characters.');
      sub.planName = cleaned;
    }
    if (typeof params.amountMinor === 'bigint') {
      if (params.amountMinor <= 0n) throw new Error('Subscription amount must be greater than zero.');
      sub.amountMinor = params.amountMinor.toString();
      sub.formattedAmount = formatMoney(createMoney(params.amountMinor, sub.currency));
    }
    if (params.interval === 'MONTHLY' || params.interval === 'ANNUAL') {
      sub.interval = params.interval;
    }

    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: 'CUSTOMER',
      action: 'SUBSCRIPTION_UPDATED',
      resourceType: 'SUBSCRIPTION',
      resourceId: sub.id,
      details: { merchantName: sub.merchantName, planName: sub.planName, amountMinor: sub.amountMinor },
    });

    return sub;
  }

  public deleteSubscription(subscriptionId: string): void {
    const { user } = this.getCurrentUser();
    const sub = this.subscriptions.get(subscriptionId);
    if (!sub || sub.userId !== user.id) throw new Error('Subscription not found.');
    this.subscriptions.delete(subscriptionId);

    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: 'CUSTOMER',
      action: 'SUBSCRIPTION_DELETED',
      resourceType: 'SUBSCRIPTION',
      resourceId: subscriptionId,
      details: { merchantName: sub.merchantName, planName: sub.planName },
    });
  }

  public updateSubscriptionStatus(
    subscriptionId: string,
    status: 'ACTIVE' | 'PAUSED' | 'CANCELLED'
  ): SubscriptionRecord {
    const { user } = this.getCurrentUser();
    const sub = this.subscriptions.get(subscriptionId);
    if (!sub || sub.userId !== user.id) throw new Error('Subscription not found.');
    sub.status = status;

    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: 'CUSTOMER',
      action: `SUBSCRIPTION_STATUS_${status}`,
      resourceType: 'SUBSCRIPTION',
      resourceId: sub.id,
      details: { merchantName: sub.merchantName, planName: sub.planName },
    });

    return sub;
  }

  public chargeSubscriptionCycle(subscriptionId: string): {
    subscription: SubscriptionRecord;
    transaction: TransactionRecord;
  } {
    const { user } = this.getCurrentUser();
    const sub = this.subscriptions.get(subscriptionId);
    if (!sub || sub.userId !== user.id) throw new Error('Subscription not found.');
    if (sub.status !== 'ACTIVE') {
      throw new Error(`Cannot charge subscription in status ${sub.status}. Resume it first.`);
    }

    const sourceAcc = this.accounts.get(sub.sourceAccountId);
    if (!sourceAcc) throw new Error('Source wallet account not found for subscription.');

    const amountMinor = BigInt(sub.amountMinor);
    const txId = `tx_${crypto.randomBytes(6).toString('hex')}`;
    const reference = `LP-SUB-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    const merchantAcc = Array.from(this.accounts.values()).find(
      (a) => a.ownerType === 'BUSINESS' && a.currency === sub.currency
    );
    const destLedgerId = merchantAcc
      ? merchantAcc.ledgerAccountId
      : this.getSystemLedgerAccount('SETTLEMENT_PAYABLE', sub.currency);

    const entry = this.ledger.postJournalEntry({
      transactionId: txId,
      currency: sub.currency,
      description: `Recurring Subscription: ${sub.merchantName} — ${sub.planName}`,
      lines: [
        {
          ledgerAccountId: sourceAcc.ledgerAccountId,
          direction: 'DEBIT',
          amountMinor,
          currency: sub.currency,
          lineMemo: `Subscription charge ${sub.planName}`,
        },
        {
          ledgerAccountId: destLedgerId,
          direction: 'CREDIT',
          amountMinor,
          currency: sub.currency,
          lineMemo: `Subscription credit to ${sub.merchantName}`,
        },
      ],
    });

    const txRecord: TransactionRecord = {
      id: txId,
      reference,
      idempotencyKey: `sub-charge-${sub.id}-${Date.now()}`,
      transactionType: 'SUBSCRIPTION_PAYMENT',
      status: 'SUCCEEDED',
      currency: sub.currency,
      amountMinor: sub.amountMinor,
      feeMinor: '0',
      netAmountMinor: sub.amountMinor,
      formattedAmount: sub.formattedAmount,
      formattedFee: formatMoney(createMoney(0n, sub.currency)),
      formattedNet: sub.formattedAmount,
      sourceAccountId: sourceAcc.id,
      sourceAccountLabel: sourceAcc.label,
      destinationAccountId: merchantAcc?.id,
      destinationAccountLabel: sub.merchantName,
      authorizationStatus: 'AUTHORIZED',
      ledgerPostingStatus: 'POSTED',
      settlementStatus: 'SIMULATED_ONLY',
      reconciliationStatus: 'MATCHED',
      journalEntryId: entry.id,
      journalEntryNumber: entry.entryNumber,
      isSimulated: true,
      description: `Recurring Subscription: ${sub.merchantName} — ${sub.planName}`,
      channel: 'LOOMA_RECURRING_MANDATE',
      metadata: { subscriptionId: sub.id },
      createdBy: user.id,
      createdAt: entry.postedAt,
      postedAt: entry.postedAt,
    };

    this.transactions.set(txId, txRecord);
    sub.lastChargedAt = entry.postedAt;

    this.emitWebhookEvent('subscription.charged', {
      subscription_id: sub.id,
      transaction_id: txId,
      amount_minor: sub.amountMinor,
      currency: sub.currency,
    });

    return { subscription: sub, transaction: txRecord };
  }

  public toggleUserMfa(enabled: boolean): PayUser {
    const { user } = this.getCurrentUser();
    user.mfaEnabled = enabled;
    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: 'CUSTOMER',
      action: enabled ? 'MFA_ENABLED' : 'MFA_DISABLED',
      resourceType: 'AUTH_SECURITY',
      resourceId: user.loomaAuthId,
      details: { mfaEnabled: enabled },
    });
    return user;
  }

  // ============================================================================
  // PAYMENT LINK COLLECTION, DUAL-CONTROL PAYOUT REJECTION & TEAM RBAC
  // ============================================================================

  public collectPaymentLink(params: {
    linkId: string;
    payerName: string;
    paymentMethod: string;
  }): { link: PaymentLinkRecord; transaction: TransactionRecord } {
    const link = this.paymentLinks.get(params.linkId);
    if (!link) throw new Error('Payment link not found.');
    if (!link.active) throw new Error('This payment link is currently paused. Resume it before collecting payments.');
    const destAcc = this.accounts.get(link.destinationAccountId);
    if (!destAcc) throw new Error('Destination account not found.');

    const grossMinor = BigInt(link.amountMinor);
    const feeRule =
      link.ownerType === 'BUSINESS'
        ? { feeType: 'BUSINESS_LINK_COLLECTION', rateBps: 150, fixedMinor: 0n }
        : { feeType: 'PERSONAL_LINK_COLLECTION', rateBps: 0, fixedMinor: 0n };
    const feeCalc = calculateFeeMinor(createMoney(grossMinor, link.currency), feeRule);

    const clearingLedgerId = this.getSystemLedgerAccount('CLEARING_SIM', link.currency);
    const txId = `tx_${crypto.randomBytes(6).toString('hex')}`;
    const reference = `LP-LNK-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    const lines: {
      ledgerAccountId: string;
      direction: 'DEBIT' | 'CREDIT';
      amountMinor: bigint;
      currency: CurrencyCode;
      lineMemo: string;
    }[] = [
      {
        ledgerAccountId: clearingLedgerId,
        direction: 'DEBIT',
        amountMinor: grossMinor,
        currency: link.currency,
        lineMemo: `Link payment by ${params.payerName} (${params.paymentMethod})`,
      },
      {
        ledgerAccountId: destAcc.ledgerAccountId,
        direction: 'CREDIT',
        amountMinor: feeCalc.netMinor,
        currency: link.currency,
        lineMemo: `Net payment link credit (${link.title})`,
      },
    ];

    if (feeCalc.feeMinor > 0n) {
      lines.push({
        ledgerAccountId: this.getSystemLedgerAccount('FEE_REVENUE', link.currency),
        direction: 'CREDIT',
        amountMinor: feeCalc.feeMinor,
        currency: link.currency,
        lineMemo: `1.50% Merchant link collection fee`,
      });
    }

    const entry = this.ledger.postJournalEntry({
      transactionId: txId,
      currency: link.currency,
      description: `Payment Link (${link.title}) from ${params.payerName}`,
      lines,
    });

    const txRecord: TransactionRecord = {
      id: txId,
      reference,
      idempotencyKey: `plink-collect-${link.id}-${Date.now()}`,
      transactionType: 'PAYMENT',
      status: 'SUCCEEDED',
      currency: link.currency,
      amountMinor: grossMinor.toString(),
      feeMinor: feeCalc.feeMinor.toString(),
      netAmountMinor: feeCalc.netMinor.toString(),
      formattedAmount: formatMoney(createMoney(grossMinor, link.currency)),
      formattedFee: formatMoney(createMoney(feeCalc.feeMinor, link.currency)),
      formattedNet: formatMoney(createMoney(feeCalc.netMinor, link.currency)),
      destinationAccountId: destAcc.id,
      destinationAccountLabel: destAcc.label,
      authorizationStatus: 'AUTHORIZED',
      ledgerPostingStatus: 'POSTED',
      settlementStatus: 'SIMULATED_ONLY',
      reconciliationStatus: 'MATCHED',
      journalEntryId: entry.id,
      journalEntryNumber: entry.entryNumber,
      isSimulated: true,
      description: `Payment Link: ${link.title} (Paid by ${params.payerName})`,
      channel: params.paymentMethod,
      metadata: { linkId: link.id, payerName: params.payerName },
      createdBy: this.activeUserId,
      createdAt: entry.postedAt,
      postedAt: entry.postedAt,
    };

    this.transactions.set(txId, txRecord);
    link.collectionsCount += 1;

    this.emitWebhookEvent('payment.succeeded', {
      payment_link_id: link.id,
      transaction_id: txId,
      amount_minor: txRecord.amountMinor,
      currency: txRecord.currency,
    });

    return { link, transaction: txRecord };
  }

  public rejectDualControlPayout(payoutId: string, reason: string): PayoutRecord {
    const { user } = this.getCurrentUser();
    const businessRole = this.getActiveBusinessRole();
    if (businessRole === 'NONE' || !hasBusinessPermission(businessRole, 'business:approve_payout')) {
      throw new Error(
        `RBAC Policy Denial: Active identity ${user.fullName} (Business Role: ${businessRole}) lacks dual-control decision authority.`
      );
    }

    const payout = this.payouts.get(payoutId);
    if (!payout) throw new Error(`Payout not found: ${payoutId}`);
    if (payout.status !== 'PENDING_APPROVAL') {
      throw new Error(`Payout is already in status ${payout.status}`);
    }

    const sourceAcc = this.accounts.get(payout.sourceAccountId)!;
    this.ledger.releaseHold(sourceAcc.ledgerAccountId, BigInt(payout.amountMinor));
    payout.approvalStatus = 'REJECTED';
    payout.status = 'CANCELLED';
    payout.approvedBy = `Rejected by ${user.fullName}: ${reason}`;

    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: businessRole,
      action: 'DUAL_CONTROL_PAYOUT_REJECTED',
      resourceType: 'PAYOUT',
      resourceId: payout.id,
      details: { reason, releasedHoldMinor: payout.amountMinor },
    });

    return payout;
  }

  public inviteBusinessMember(params: {
    businessId: string;
    fullName: string;
    email: string;
    role: BusinessRole;
  }): BusinessProfile {
    const { user } = this.getCurrentUser();
    const businessRole = this.getActiveBusinessRole(params.businessId);
    if (businessRole === 'NONE' || !hasBusinessPermission(businessRole, 'business:manage_team')) {
      throw new Error(
        `RBAC Policy Denial: ${user.fullName} (${businessRole}) lacks 'business:manage_team' permission.`
      );
    }
    const biz = this.businesses.get(params.businessId);
    if (!biz) throw new Error('Business entity not found.');

    const newUserId = `usr_inv_${crypto.randomBytes(4).toString('hex')}`;
    const newMember = {
      id: `bm_${crypto.randomBytes(4).toString('hex')}`,
      userId: newUserId,
      fullName: params.fullName.trim(),
      email: params.email.trim().toLowerCase(),
      role: params.role,
      status: 'ACTIVE' as const,
    };
    biz.members.push(newMember);

    // Also register a Looma Auth identity and personal GHS wallet so the invited member can be switched to immediately
    this.users.set(newUserId, {
      id: newUserId,
      loomaAuthId: `looma_oidc_${newUserId}`,
      email: newMember.email,
      fullName: newMember.fullName,
      phone: '+233 24 000 0000',
      countryCode: 'GH',
      accountType: 'BUSINESS',
      mfaEnabled: true,
      passkeyRegistered: false,
      socialVerifiedBadge: false,
      adminRole: 'NONE',
      status: 'ACTIVE',
      createdAt: new Date().toISOString(),
    });
    this.passwordHashes.set(
      newUserId,
      this.hashPassword(crypto.randomBytes(16).toString('hex'))
    );
    this.profiles.set(newUserId, {
      id: `fp_${newUserId}`,
      userId: newUserId,
      kycTier: 'TIER_1',
      kycStatus: 'APPROVED',
      riskRating: 'LOW',
      pepStatus: false,
      sanctionsClear: true,
      defaultCurrency: 'GHS',
      jurisdiction: 'GH',
      updatedAt: new Date().toISOString(),
    });
    this.createFinancialAccountInternal({
      ownerType: 'USER',
      ownerId: newUserId,
      accountType: 'PERSONAL',
      currency: 'GHS',
      label: `${newMember.fullName} Personal Wallet (GHS)`,
      ledgerCode: `2100-PERS-${newUserId.slice(-4).toUpperCase()}-GHS`,
      singleTxLimitMinor: 1000000n,
      dailyLimitMinor: 3000000n,
    });

    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: businessRole,
      action: 'BUSINESS_MEMBER_ADDED',
      resourceType: 'BUSINESS_MEMBERSHIP',
      resourceId: newMember.id,
      details: { email: newMember.email, role: newMember.role },
    });

    return biz;
  }

  public updateBusinessMemberRole(params: {
    businessId: string;
    memberId: string;
    role: BusinessRole;
  }): BusinessProfile {
    const { user } = this.getCurrentUser();
    const businessRole = this.getActiveBusinessRole(params.businessId);
    if (businessRole === 'NONE' || !hasBusinessPermission(businessRole, 'business:manage_team')) {
      throw new Error('Only a Business Owner or Admin can update team member roles.');
    }
    const biz = this.businesses.get(params.businessId);
    if (!biz) throw new Error('Business entity not found.');
    const member = biz.members.find((m) => m.id === params.memberId);
    if (!member) throw new Error('Team member not found.');
    if (member.userId === user.id) {
      throw new Error('You cannot change your own role.');
    }
    const ownerCount = biz.members.filter((m) => m.role === 'OWNER').length;
    if (member.role === 'OWNER' && params.role !== 'OWNER' && ownerCount <= 1) {
      throw new Error('The business must keep at least one Owner.');
    }
    const previousRole = member.role;
    member.role = params.role;

    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: businessRole,
      action: 'BUSINESS_MEMBER_ROLE_UPDATED',
      resourceType: 'BUSINESS_MEMBERSHIP',
      resourceId: member.id,
      details: { email: member.email, previousRole, newRole: params.role },
    });

    return biz;
  }

  public removeBusinessMember(params: {
    businessId: string;
    memberId: string;
  }): BusinessProfile {
    const { user } = this.getCurrentUser();
    const businessRole = this.getActiveBusinessRole(params.businessId);
    if (businessRole === 'NONE' || !hasBusinessPermission(businessRole, 'business:manage_team')) {
      throw new Error('Only a Business Owner or Admin can remove team members.');
    }
    const biz = this.businesses.get(params.businessId);
    if (!biz) throw new Error('Business entity not found.');
    const index = biz.members.findIndex((m) => m.id === params.memberId);
    if (index === -1) throw new Error('Team member not found.');
    const member = biz.members[index];
    if (member.userId === user.id) {
      throw new Error('You cannot remove yourself from the business.');
    }
    const ownerCount = biz.members.filter((m) => m.role === 'OWNER').length;
    if (member.role === 'OWNER' && ownerCount <= 1) {
      throw new Error('Cannot remove the sole Business Owner.');
    }

    biz.members.splice(index, 1);
    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: businessRole,
      action: 'BUSINESS_MEMBER_REMOVED',
      resourceType: 'BUSINESS_MEMBERSHIP',
      resourceId: member.id,
      details: { email: member.email, role: member.role },
    });

    return biz;
  }

  public createBusinessIntegration(params: {
    businessId: string;
    name: string;
    description: string;
  }): DeveloperAppRecord {
    const { user } = this.getCurrentUser();
    const businessRole = this.getActiveBusinessRole(params.businessId);
    if (businessRole === 'NONE' || !hasBusinessPermission(businessRole, 'business:manage_team')) {
      throw new Error('Only a Business Owner or Admin can add storefront channels.');
    }
    const biz = this.businesses.get(params.businessId);
    if (!biz) throw new Error('Business entity not found.');

    const name = params.name.trim();
    if (name.length < 2) throw new Error('Storefront name must be at least 2 characters.');

    const id = `app_${crypto.randomBytes(5).toString('hex')}`;
    const app: DeveloperAppRecord = {
      id,
      ownerUserId: user.id,
      businessId: biz.id,
      name,
      environment: 'SANDBOX',
      description: (params.description || 'Connected storefront payment channel').trim(),
      status: 'ACTIVE',
      createdAt: new Date().toISOString(),
    };
    this.developerApps.set(id, app);

    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: businessRole,
      action: 'BUSINESS_STOREFRONT_CREATED',
      resourceType: 'STOREFRONT',
      resourceId: id,
      details: { name: app.name },
    });

    return app;
  }

  public updateBusinessIntegration(params: {
    businessId: string;
    appId: string;
    name?: string;
    description?: string;
  }): DeveloperAppRecord {
    const { user } = this.getCurrentUser();
    const businessRole = this.getActiveBusinessRole(params.businessId);
    if (businessRole === 'NONE' || !hasBusinessPermission(businessRole, 'business:manage_team')) {
      throw new Error('Only a Business Owner or Admin can edit storefront channels.');
    }
    const app = this.developerApps.get(params.appId);
    if (!app || app.businessId !== params.businessId) {
      throw new Error('Storefront channel not found.');
    }
    if (typeof params.name === 'string') {
      const cleaned = params.name.trim();
      if (cleaned.length < 2) throw new Error('Storefront name must be at least 2 characters.');
      app.name = cleaned;
    }
    if (typeof params.description === 'string') {
      app.description = params.description.trim();
    }

    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: businessRole,
      action: 'BUSINESS_STOREFRONT_UPDATED',
      resourceType: 'STOREFRONT',
      resourceId: app.id,
      details: { name: app.name },
    });

    return app;
  }

  public deleteBusinessIntegration(params: {
    businessId: string;
    appId: string;
  }): void {
    const { user } = this.getCurrentUser();
    const businessRole = this.getActiveBusinessRole(params.businessId);
    if (businessRole === 'NONE' || !hasBusinessPermission(businessRole, 'business:manage_team')) {
      throw new Error('Only a Business Owner or Admin can remove storefront channels.');
    }
    const app = this.developerApps.get(params.appId);
    if (!app || app.businessId !== params.businessId) {
      throw new Error('Storefront channel not found.');
    }
    this.developerApps.delete(params.appId);

    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: businessRole,
      action: 'BUSINESS_STOREFRONT_DELETED',
      resourceType: 'STOREFRONT',
      resourceId: params.appId,
      details: { name: app.name },
    });
  }

  // ============================================================================
  // DEVELOPER PORTAL: REVOKE API KEY, TOGGLE APP, SEND TEST SIGNED WEBHOOK
  // ============================================================================

  public revokeApiKey(keyId: string): ApiKeyRecord {
    const key = this.apiKeys.get(keyId);
    if (!key) throw new Error('API key not found.');
    key.status = 'REVOKED';
    const { user } = this.getCurrentUser();
    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: 'DEVELOPER',
      action: 'SANDBOX_API_KEY_REVOKED',
      resourceType: 'API_KEY',
      resourceId: keyId,
      details: { appName: key.appName, maskedKey: key.maskedKey },
    });
    return key;
  }

  public toggleDeveloperAppStatus(appId: string): DeveloperAppRecord {
    const app = this.developerApps.get(appId);
    if (!app) throw new Error('Storefront channel not found.');
    const { user } = this.getCurrentUser();
    const isAdmin = user.adminRole !== 'NONE';
    if (app.businessId) {
      const role = this.getActiveBusinessRole(app.businessId);
      const canManage =
        (role !== 'NONE' && hasBusinessPermission(role, 'business:manage_team')) || isAdmin;
      if (!canManage) {
        throw new Error('Only a Business Owner or Admin can pause or reconnect storefront channels.');
      }
    } else if (app.ownerUserId !== user.id && !isAdmin) {
      throw new Error('You do not have permission to modify this channel.');
    }
    app.status = app.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE';
    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: app.businessId ? this.getActiveBusinessRole(app.businessId) : 'DEVELOPER',
      action: 'STOREFRONT_STATUS_TOGGLED',
      resourceType: 'STOREFRONT',
      resourceId: app.id,
      details: { name: app.name, status: app.status },
    });
    return app;
  }

  public sendTestWebhook(endpointId: string, eventType = 'payment.succeeded'): WebhookDeliveryRecord {
    const ep = this.webhookEndpoints.get(endpointId);
    if (!ep) throw new Error('Webhook endpoint not found.');

    const eventId = `evt_test_${crypto.randomBytes(6).toString('hex')}`;
    const timestampHeader = Math.floor(Date.now() / 1000);
    const payload = {
      id: eventId,
      object: 'event',
      api_version: '2026-11-01',
      created: timestampHeader,
      event: eventType,
      type: eventType,
      livemode: false,
      simulated: true,
      test_dispatch: true,
      data: {
        reference: 'lp_ref_sandbox_test_01',
        status: eventType === 'payment.refunded' ? 'refunded' : 'paid',
        amount: 15000,
        amountMinor: '15000',
        currency: 'GHS',
        transactionId: 'tx_sandbox_test_01',
        payment_intent_id: 'pi_sandbox_test_01',
        amount_minor: '15000',
      },
    };
    const payloadJson = JSON.stringify(payload);
    const secret = this.resolveWebhookSigningSecret(ep.id);
    const signature = signWebhookPayload({
      payloadJson,
      secret,
      timestampSeconds: timestampHeader,
    });
    const rawBodySignature = signRawWebhookBodyHmacSha256(payloadJson, secret);

    const delivery: WebhookDeliveryRecord = {
      id: `whd_${crypto.randomBytes(6).toString('hex')}`,
      endpointId: ep.id,
      url: ep.url,
      eventId,
      eventType,
      payload,
      hmacSignature: signature,
      rawBodyHmacSha256: rawBodySignature,
      timestampHeader,
      httpStatus: 200,
      deliveryStatus: 'DELIVERED',
      deliveredAt: new Date().toISOString(),
    };
    this.webhookDeliveries.unshift(delivery);
    this.dispatchOutboundWebhook({
      delivery,
      payloadJson,
      signatureHeader: signature,
      rawBodySignature,
      timestampHeader,
      eventType,
    });
    return delivery;
  }

  // ============================================================================
  // ADMIN CONSOLE: RISK CASE MANAGEMENT & ACCOUNT COMPLIANCE STATUS CONTROLS
  // ============================================================================

  public updateRiskAlertStatus(
    alertId: string,
    status: 'OPEN' | 'INVESTIGATING' | 'RESOLVED'
  ): RiskAlertRecord {
    const { user } = this.getCurrentUser();
    if (user.adminRole === 'NONE') {
      throw new Error(`RBAC Policy Denial: ${user.fullName} lacks administrative access.`);
    }
    const alert = this.riskAlerts.get(alertId);
    if (!alert) throw new Error('Risk alert not found.');
    alert.status = status;

    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: user.adminRole,
      action: `RISK_ALERT_${status}`,
      resourceType: 'RISK_ALERT',
      resourceId: alert.id,
      details: { ruleCode: alert.ruleCode, subjectLabel: alert.subjectLabel },
    });

    return alert;
  }

  public createRiskAlert(params: {
    subjectType: 'USER' | 'BUSINESS' | 'TRANSACTION';
    subjectId: string;
    ruleCode: string;
    severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
    summary: string;
  }): RiskAlertRecord {
    const { user } = this.getCurrentUser();
    if (user.adminRole === 'NONE' || !hasAdminPermission(user.adminRole, 'admin:manage_risk_cases')) {
      throw new Error(
        `RBAC Policy Denial: ${user.fullName} lacks 'admin:manage_risk_cases' permission.`
      );
    }
    const ruleCode = params.ruleCode.trim().toUpperCase();
    const summary = params.summary.trim();
    const subjectId = params.subjectId.trim();
    if (ruleCode.length < 3) throw new Error('Risk rule code must be at least 3 characters.');
    if (summary.length < 6) throw new Error('Risk summary must be at least 6 characters.');
    if (!subjectId) throw new Error('Subject ID is required.');

    let subjectLabel = subjectId;
    if (params.subjectType === 'USER') {
      const targetUser = this.users.get(subjectId);
      if (targetUser) subjectLabel = `${targetUser.fullName} (${targetUser.email})`;
    } else if (params.subjectType === 'BUSINESS') {
      const targetBiz = this.businesses.get(subjectId);
      if (targetBiz) subjectLabel = `${targetBiz.legalEntityName} (${targetBiz.registrationNumber})`;
    } else if (params.subjectType === 'TRANSACTION') {
      const targetTx = this.transactions.get(subjectId);
      if (targetTx) subjectLabel = `${targetTx.reference} (${targetTx.formattedAmount})`;
    }

    const id = `rsk_${crypto.randomBytes(5).toString('hex')}`;
    const alert: RiskAlertRecord = {
      id,
      subjectType: params.subjectType,
      subjectId,
      subjectLabel,
      ruleCode,
      severity: params.severity,
      status: 'OPEN',
      summary,
      createdAt: new Date().toISOString(),
    };
    this.riskAlerts.set(id, alert);

    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: user.adminRole,
      action: 'RISK_ALERT_CREATED',
      resourceType: 'RISK_ALERT',
      resourceId: id,
      details: {
        subjectType: params.subjectType,
        subjectId,
        ruleCode,
        severity: params.severity,
      },
    });

    return alert;
  }

  public updateAccountStatus(
    accountId: string,
    status: AccountState
  ): FinancialAccountWithBalance {
    const { user } = this.getCurrentUser();
    if (user.adminRole === 'NONE') {
      throw new Error(`RBAC Policy Denial: ${user.fullName} lacks administrative access.`);
    }
    const acc = this.accounts.get(accountId);
    if (!acc) throw new Error('Financial account not found.');
    const previousStatus = acc.status;
    acc.status = status;
    acc.complianceStatus = status === 'ACTIVE' ? 'COMPLIANT' : status === 'RESTRICTED' ? 'HOLD_IMPOSED' : 'FROZEN';

    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: user.adminRole,
      action: 'ACCOUNT_COMPLIANCE_STATE_UPDATED',
      resourceType: 'FINANCIAL_ACCOUNT',
      resourceId: acc.id,
      details: { previousStatus, newStatus: status, note: 'Posted ledger balances untouched (Rule #9)' },
    });

    return this.enrichAccount(acc);
  }

  public updateUserAdminRole(targetUserId: string, newAdminRole: AdminRole): PayUser {
    const { user: actor } = this.getCurrentUser();
    if (actor.adminRole === 'NONE') {
      throw new Error(`RBAC Policy Denial: ${actor.fullName} lacks administrative access.`);
    }
    const validRoles: AdminRole[] = [
      'NONE',
      'STAFF',
      'ADMIN_OPS',
      'ADMIN_FINANCE',
      'ADMIN_COMPLIANCE',
      'SUPER_AUDITOR',
    ];
    if (!validRoles.includes(newAdminRole)) {
      throw new Error(`Invalid admin role '${newAdminRole}'.`);
    }
    const target = this.users.get(targetUserId);
    if (!target) throw new Error('User not found.');
    if (target.id === actor.id && newAdminRole === 'NONE') {
      throw new Error('You cannot revoke your own administrative role while signed in.');
    }
    if ((newAdminRole === 'SUPER_AUDITOR' || target.adminRole === 'SUPER_AUDITOR') && actor.adminRole !== 'SUPER_AUDITOR') {
      throw new Error('Only a Super Auditor may assign or modify Super Auditor privileges.');
    }
    const previousRole = target.adminRole;
    target.adminRole = newAdminRole;

    this.recordAudit({
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.adminRole,
      action: 'ADMIN_USER_ROLE_UPDATED',
      resourceType: 'USER',
      resourceId: target.id,
      details: { email: target.email, previousRole, newRole: newAdminRole },
    });

    return target;
  }

  public updateUserStatus(
    targetUserId: string,
    status: 'ACTIVE' | 'RESTRICTED' | 'SUSPENDED'
  ): PayUser {
    const { user: actor } = this.getCurrentUser();
    if (actor.adminRole === 'NONE') {
      throw new Error(`RBAC Policy Denial: ${actor.fullName} lacks administrative access.`);
    }
    if (!['ACTIVE', 'RESTRICTED', 'SUSPENDED'].includes(status)) {
      throw new Error(`Invalid user status '${status}'.`);
    }
    const target = this.users.get(targetUserId);
    if (!target) throw new Error('User not found.');
    if (target.id === actor.id && status !== 'ACTIVE') {
      throw new Error('You cannot restrict or suspend your own active administrator account.');
    }
    const previousStatus = target.status;
    target.status = status;

    this.recordAudit({
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.adminRole,
      action: 'ADMIN_USER_STATUS_UPDATED',
      resourceType: 'USER',
      resourceId: target.id,
      details: { email: target.email, previousStatus, newStatus: status },
    });

    return target;
  }

  public updateBusinessAdminStatus(
    businessId: string,
    params: {
      status?: 'ACTIVE' | 'RESTRICTED' | 'SUSPENDED';
      payoutDestinationVerified?: boolean;
    }
  ): BusinessProfile {
    const { user: actor } = this.getCurrentUser();
    if (actor.adminRole === 'NONE') {
      throw new Error(`RBAC Policy Denial: ${actor.fullName} lacks administrative access.`);
    }
    const biz = this.businesses.get(businessId);
    if (!biz) throw new Error('Business merchant not found.');
    const changes: Record<string, unknown> = {};
    if (params.status !== undefined) {
      if (!['ACTIVE', 'RESTRICTED', 'SUSPENDED'].includes(params.status)) {
        throw new Error(`Invalid merchant status '${params.status}'.`);
      }
      changes.previousStatus = biz.status;
      changes.newStatus = params.status;
      biz.status = params.status;
    }
    if (params.payoutDestinationVerified !== undefined) {
      changes.previousPayoutDestinationVerified = biz.payoutDestinationVerified;
      changes.newPayoutDestinationVerified = Boolean(params.payoutDestinationVerified);
      biz.payoutDestinationVerified = Boolean(params.payoutDestinationVerified);
    }
    if (Object.keys(changes).length === 0) {
      throw new Error('Provide status or payoutDestinationVerified to update.');
    }

    this.recordAudit({
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.adminRole,
      action: 'ADMIN_MERCHANT_UPDATED',
      resourceType: 'BUSINESS',
      resourceId: biz.id,
      details: { legalEntityName: biz.legalEntityName, ...changes },
    });

    return biz;
  }

  public adminDecidePayout(
    payoutId: string,
    decision: 'APPROVE' | 'REJECT',
    reason?: string
  ): PayoutRecord {
    const { user: actor } = this.getCurrentUser();
    if (actor.adminRole === 'NONE' || !hasAdminPermission(actor.adminRole, 'admin:reconcile_settlement')) {
      throw new Error(
        `RBAC Policy Denial: ${actor.fullName} lacks 'admin:reconcile_settlement' authority.`
      );
    }
    const payout = this.payouts.get(payoutId);
    if (!payout) throw new Error(`Payout not found: ${payoutId}`);
    if (payout.status !== 'PENDING_APPROVAL') {
      throw new Error(`Payout ${payout.id} cannot be decided because its status is ${payout.status}.`);
    }
    const sourceAcc = this.accounts.get(payout.sourceAccountId);
    if (!sourceAcc) {
      throw new Error(`Source account '${payout.sourceAccountId}' not found for payout '${payout.id}'.`);
    }
    const amountMinor = BigInt(payout.amountMinor);
    this.ledger.releaseHold(sourceAcc.ledgerAccountId, amountMinor);

    if (decision === 'APPROVE') {
      payout.approvalStatus = 'APPROVED';
      payout.approvedBy = `${actor.fullName} (${formatAdminRoleLabel(actor.adminRole)})`;
      const settled = this.settleApprovedPayoutInternal(payout, true);
      this.recordAudit({
        actorId: actor.id,
        actorName: actor.fullName,
        actorRole: actor.adminRole,
        action: 'ADMIN_PAYOUT_APPROVED_AND_SETTLED',
        resourceType: 'PAYOUT',
        resourceId: payout.id,
        details: {
          amountMinor: payout.amountMinor,
          currency: payout.currency,
          transactionId: settled.transactionId,
        },
      });
      return settled;
    }

    const rejectReason = (reason || 'Rejected during administrative settlement review').trim();
    payout.approvalStatus = 'REJECTED';
    payout.status = 'CANCELLED';
    payout.approvedBy = `Rejected by ${actor.fullName}: ${rejectReason}`;
    this.recordAudit({
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.adminRole,
      action: 'ADMIN_PAYOUT_REJECTED',
      resourceType: 'PAYOUT',
      resourceId: payout.id,
      details: {
        amountMinor: payout.amountMinor,
        currency: payout.currency,
        reason: rejectReason,
      },
    });
    return payout;
  }

  public updateMarketConfig(
    countryCode: string,
    params: {
      launchStatus?: CountryMarketConfig['launchStatus'];
      singleTxLimitMinor?: string;
      dailyLimitMinor?: string;
    }
  ): Omit<CountryMarketConfig, 'singleTxLimitMinor' | 'dailyLimitMinor'> & {
    singleTxLimitMinor: string;
    dailyLimitMinor: string;
  } {
    const { user: actor } = this.getCurrentUser();
    if (actor.adminRole === 'NONE') {
      throw new Error(`RBAC Policy Denial: ${actor.fullName} lacks administrative access.`);
    }
    const normalizedCode = countryCode.trim().toUpperCase();
    const base = COUNTRY_REGISTRY[normalizedCode];
    if (!base) {
      throw new Error(`Country code '${normalizedCode}' is not registered in the Market Registry.`);
    }
    const prev = this.marketOverrides.get(normalizedCode) || {};
    const nextLaunchStatus = params.launchStatus ?? prev.launchStatus ?? base.launchStatus;
    if (!['ACTIVE_LAUNCH_MARKET', 'CORRIDOR_BETA', 'UNSUPPORTED_DISABLED'].includes(nextLaunchStatus)) {
      throw new Error(`Invalid launch status '${nextLaunchStatus}'.`);
    }

    let singleMinor = prev.singleTxLimitMinor ?? base.singleTxLimitMinor.toString();
    let dailyMinor = prev.dailyLimitMinor ?? base.dailyLimitMinor.toString();
    if (params.singleTxLimitMinor !== undefined) {
      if (!/^\d+$/.test(String(params.singleTxLimitMinor))) {
        throw new Error('singleTxLimitMinor must be a non-negative integer string.');
      }
      singleMinor = String(params.singleTxLimitMinor);
    }
    if (params.dailyLimitMinor !== undefined) {
      if (!/^\d+$/.test(String(params.dailyLimitMinor))) {
        throw new Error('dailyLimitMinor must be a non-negative integer string.');
      }
      dailyMinor = String(params.dailyLimitMinor);
    }
    if (BigInt(dailyMinor) > 0n && BigInt(singleMinor) > BigInt(dailyMinor)) {
      throw new Error('Single transaction limit cannot exceed the daily transaction limit.');
    }

    this.marketOverrides.set(normalizedCode, {
      launchStatus: nextLaunchStatus,
      singleTxLimitMinor: singleMinor,
      dailyLimitMinor: dailyMinor,
    });

    this.recordAudit({
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.adminRole,
      action: 'MARKET_CONFIG_UPDATED',
      resourceType: 'MARKET',
      resourceId: normalizedCode,
      details: {
        countryName: base.countryName,
        launchStatus: nextLaunchStatus,
        singleTxLimitMinor: singleMinor,
        dailyLimitMinor: dailyMinor,
      },
    });

    return {
      ...base,
      launchStatus: nextLaunchStatus,
      singleTxLimitMinor: singleMinor,
      dailyLimitMinor: dailyMinor,
    };
  }

  public updatePersonalPreferences(params: {
    fullName?: string;
    defaultCurrency?: CurrencyCode;
    phone?: string;
  }): { user: PayUser; financialProfile: FinancialProfile } {
    const { user, financialProfile } = this.getCurrentUser();
    if (typeof params.fullName === 'string' && params.fullName.trim().length >= 2) {
      user.fullName = params.fullName.trim();
    }
    if (params.defaultCurrency && isSupportedCurrency(params.defaultCurrency)) {
      financialProfile.defaultCurrency = params.defaultCurrency;
      financialProfile.updatedAt = new Date().toISOString();
    }
    if (params.phone && params.phone.trim().length >= 6) {
      user.phone = params.phone.trim();
    }
    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: 'PERSONAL_ACCOUNT_HOLDER',
      action: 'PERSONAL_PREFERENCES_UPDATED',
      resourceType: 'FINANCIAL_PROFILE',
      resourceId: financialProfile.id,
      details: { fullName: user.fullName, defaultCurrency: financialProfile.defaultCurrency, phone: user.phone },
    });
    return { user, financialProfile };
  }

  public updateBusinessSettings(params: {
    businessId: string;
    displayName?: string;
    industry?: string;
    annualRevenue?: string;
    employeeCount?: string;
    websiteUrl?: string | null;
    socialLinks?: BusinessSocialLink[] | unknown;
    checkoutBrandName?: string;
    paymentLinkBrandName?: string;
    checkoutIcon?: string;
    checkoutAccentColor?: string;
    customLogoUrl?: string | null;
    showPoweredBy?: boolean;
    poweredByLabel?: string | null;
    contactPhone?: string | null;
    contactEmail?: string | null;
    billingAddress?: string | null;
    defaultSuccessUrl?: string | null;
    defaultCancelUrl?: string | null;
    defaultExpiresInMinutes?: number;
    supportedPaymentMethods?: string[];
    checkoutCustomerFields?: string[];
    mobileCheckoutLayout?: string;
    defaultCheckoutProductId?: string | null;
    payoutDestinationBank?: string;
    payoutDestinationAccountMasked?: string;
  }): BusinessProfile {
    const { user } = this.getCurrentUser();
    const role = this.getActiveBusinessRole();
    if (role === 'NONE' || !hasBusinessPermission(role, 'business:change_payout_destination')) {
      throw new Error(`Only a Business Owner can update settlement and branding settings (current role: ${role}).`);
    }
    const biz = this.businesses.get(params.businessId);
    if (!biz) throw new Error('Business entity not found.');

    const ALLOWED_ICONS = new Set([
      'initials',
      'store',
      'shopping-bag',
      'coffee',
      'briefcase',
      'globe',
      'laptop',
      'building',
      'sparkles',
    ]);
    const ALLOWED_ACCENTS = new Set(['slate', 'blue', 'emerald', 'indigo', 'amber', 'rose']);

    if (params.displayName !== undefined) {
      const cleanedName = params.displayName.trim();
      if (cleanedName.length < 2) {
        throw new Error('Please enter your business or company name (minimum 2 characters).');
      }
      biz.displayName = cleanedName.slice(0, 80);
      biz.legalEntityName = cleanedName.slice(0, 80);
    }
    if (
      params.industry !== undefined ||
      params.annualRevenue !== undefined ||
      params.employeeCount !== undefined
    ) {
      const validatedProfile = validateBusinessOnboardingInput({
        businessName: biz.displayName,
        industry: params.industry ?? biz.industry ?? biz.mcc,
        annualRevenue: params.annualRevenue ?? biz.annualRevenue,
        employeeCount: params.employeeCount ?? biz.employeeCount,
        websiteUrl: params.websiteUrl === undefined ? biz.websiteUrl : params.websiteUrl ?? '',
        socialLinks: params.socialLinks === undefined ? biz.socialLinks : params.socialLinks,
      });
      biz.industry = validatedProfile.industry;
      biz.mcc = validatedProfile.industry;
      biz.annualRevenue = validatedProfile.annualRevenue;
      biz.employeeCount = validatedProfile.employeeCount;
    }
    if (params.websiteUrl !== undefined) {
      biz.websiteUrl =
        params.websiteUrl === null ? undefined : validateAndNormalizeWebsiteUrl(params.websiteUrl, 'Website URL');
    }
    if (params.socialLinks !== undefined) {
      biz.socialLinks = validateAndNormalizeSocialLinks(params.socialLinks);
    }
    if (typeof params.checkoutBrandName === 'string') {
      biz.checkoutBrandName = params.checkoutBrandName.trim().slice(0, 80) || undefined;
    }
    if (typeof params.paymentLinkBrandName === 'string') {
      biz.paymentLinkBrandName = params.paymentLinkBrandName.trim().slice(0, 80) || undefined;
    }
    if (typeof params.checkoutIcon === 'string' && ALLOWED_ICONS.has(params.checkoutIcon)) {
      biz.checkoutIcon = params.checkoutIcon;
    }
    if (typeof params.checkoutAccentColor === 'string' && ALLOWED_ACCENTS.has(params.checkoutAccentColor)) {
      biz.checkoutAccentColor = params.checkoutAccentColor;
    }
    if (params.customLogoUrl !== undefined) {
      biz.customLogoUrl = sanitizeCustomLogoUrl(params.customLogoUrl);
    }
    if (typeof params.showPoweredBy === 'boolean') {
      biz.showPoweredBy = params.showPoweredBy;
    }
    if (params.poweredByLabel !== undefined) {
      biz.poweredByLabel = sanitizePoweredByLabel(params.poweredByLabel) || 'Looma Pay';
    }
    if (params.contactPhone !== undefined) {
      biz.contactPhone = sanitizeContactPhone(params.contactPhone);
    }
    if (params.contactEmail !== undefined) {
      biz.contactEmail = sanitizeContactEmail(params.contactEmail);
    }
    if (params.billingAddress !== undefined) {
      biz.billingAddress =
        params.billingAddress === null
          ? undefined
          : params.billingAddress.trim().slice(0, 240) || undefined;
    }
    if (params.defaultSuccessUrl !== undefined) {
      biz.defaultSuccessUrl =
        params.defaultSuccessUrl === null
          ? undefined
          : sanitizeRedirectUrl(params.defaultSuccessUrl, 'Default success return URL');
    }
    if (params.defaultCancelUrl !== undefined) {
      biz.defaultCancelUrl =
        params.defaultCancelUrl === null
          ? undefined
          : sanitizeRedirectUrl(params.defaultCancelUrl, 'Default cancel return URL');
    }
    if (params.defaultExpiresInMinutes !== undefined) {
      if (
        !Number.isFinite(params.defaultExpiresInMinutes) ||
        params.defaultExpiresInMinutes < 5 ||
        params.defaultExpiresInMinutes > 10080
      ) {
        throw new Error('Default session expiration must be between 5 minutes and 7 days (10,080 minutes).');
      }
      biz.defaultExpiresInMinutes = Math.round(params.defaultExpiresInMinutes);
    }
    if (params.supportedPaymentMethods !== undefined) {
      const allowedSet = new Set<string>(ALL_CHECKOUT_PAYMENT_RAILS);
      const validMethods = Array.from(
        new Set(
          params.supportedPaymentMethods
            .map((m) => String(m || '').trim())
            .filter((m): m is CheckoutPaymentRail => allowedSet.has(m))
        )
      );
      if (validMethods.length === 0) {
        throw new Error('Select at least one supported payment method for checkout.');
      }
      biz.supportedPaymentMethods = validMethods;
    }
    if (params.checkoutCustomerFields !== undefined) {
      const allowedFields = new Set<string>(ALL_CHECKOUT_CUSTOMER_FIELDS);
      const validFields = Array.from(
        new Set(
          params.checkoutCustomerFields
            .map((f) => String(f || '').trim())
            .filter((f): f is CheckoutCustomerField => allowedFields.has(f))
        )
      );
      if (validFields.length === 0) {
        throw new Error('Enable at least one customer information field for checkout.');
      }
      biz.checkoutCustomerFields = validFields;
    }
    if (params.mobileCheckoutLayout === '3in1' || params.mobileCheckoutLayout === '2in1') {
      biz.mobileCheckoutLayout = params.mobileCheckoutLayout;
    }
    if (params.defaultCheckoutProductId !== undefined) {
      if (!params.defaultCheckoutProductId || !params.defaultCheckoutProductId.trim()) {
        biz.defaultCheckoutProductId = undefined;
      } else {
        const prod = this.products.get(params.defaultCheckoutProductId.trim());
        if (!prod || prod.merchantBusinessId !== biz.id) {
          throw new Error('Selected subscription or product does not belong to this business.');
        }
        biz.defaultCheckoutProductId = prod.id;
      }
    }
    if (params.payoutDestinationBank && params.payoutDestinationBank.trim()) {
      biz.payoutDestinationBank = params.payoutDestinationBank.trim();
    }
    if (params.payoutDestinationAccountMasked && params.payoutDestinationAccountMasked.trim()) {
      biz.payoutDestinationAccountMasked = params.payoutDestinationAccountMasked.trim();
    }

    // Sync default branding to business checkouts and payment links without overriding custom per-item names
    const resolvedCheckoutName = biz.checkoutBrandName || biz.displayName;
    const resolvedLinkName = biz.paymentLinkBrandName || biz.displayName;
    for (const intent of this.paymentIntents.values()) {
      if (intent.ownerType === 'BUSINESS' && intent.merchantBusinessId === biz.id) {
        if (!intent.customBrandName) {
          intent.merchantName = resolvedCheckoutName;
        }
        if (biz.checkoutIcon) intent.brandIcon = biz.checkoutIcon;
        if (biz.checkoutAccentColor) intent.brandAccentColor = biz.checkoutAccentColor;
        intent.customLogoUrl = biz.customLogoUrl;
        intent.showPoweredBy = biz.showPoweredBy ?? true;
        intent.poweredByLabel = biz.poweredByLabel || 'Looma Pay';
        intent.contactPhone = biz.contactPhone;
        intent.contactEmail = biz.contactEmail;
      }
    }
    for (const link of this.paymentLinks.values()) {
      if (link.ownerType === 'BUSINESS' && link.ownerId === biz.id) {
        if (!link.customBrandName) {
          link.ownerName = resolvedLinkName;
        }
        if (biz.checkoutIcon) link.brandIcon = biz.checkoutIcon;
        if (biz.checkoutAccentColor) link.brandAccentColor = biz.checkoutAccentColor;
        link.customLogoUrl = biz.customLogoUrl;
        link.showPoweredBy = biz.showPoweredBy ?? true;
        link.poweredByLabel = biz.poweredByLabel || 'Looma Pay';
        link.contactPhone = biz.contactPhone;
        link.contactEmail = biz.contactEmail;
      }
    }

    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: role,
      action: 'BUSINESS_SETTINGS_UPDATED',
      resourceType: 'BUSINESS',
      resourceId: biz.id,
      details: {
        displayName: biz.displayName,
        checkoutBrandName: biz.checkoutBrandName,
        paymentLinkBrandName: biz.paymentLinkBrandName,
        checkoutIcon: biz.checkoutIcon,
        checkoutAccentColor: biz.checkoutAccentColor,
        hasCustomLogo: Boolean(biz.customLogoUrl),
        showPoweredBy: biz.showPoweredBy,
        poweredByLabel: biz.poweredByLabel,
        contactPhone: biz.contactPhone,
        contactEmail: biz.contactEmail,
        payoutDestinationBank: biz.payoutDestinationBank,
      },
    });
    return biz;
  }

  public getProviderCapabilities(): ProviderAdapterStatus[] {
    return [
      {
        code: 'LOOMA_SANDBOX_SIM',
        displayName: 'Looma Pay Sandbox Simulator Engine',
        category: 'SANDBOX_SIMULATOR',
        countries: ['GH'],
        currencies: ['GHS', 'USD'],
        capabilities: ['COLLECTIONS', 'PAYOUTS', 'REFUNDS', 'WEBHOOKS'],
        implementationStatus: 'IMPLEMENTED_AND_TESTED_SIMULATED',
        liveMoneyEnabled: false,
        settlementAccountCode: '1100-PARTNER-CLEARING-GHS',
      },
      {
        code: 'GHIPSS_PARTNER_BANK',
        displayName: 'Ghana Licensed Settlement Partner Bank (GHIPSS Instant)',
        category: 'BANK_GATEWAY',
        countries: ['GH'],
        currencies: ['GHS'],
        capabilities: ['COLLECTIONS', 'PAYOUTS'],
        implementationStatus: 'WAITING_REGULATORY_APPROVAL',
        liveMoneyEnabled: false,
        settlementAccountCode: '2400-SETTLEMENT-PAYABLE-GHS',
      },
    ];
  }

  public getFullPlatformSnapshot(options?: { scopeForUser?: boolean }) {
    const { user, financialProfile } = this.getCurrentUser();
    const activeBiz = this.getActiveBusiness(user.id);
    const activeBusinessRole = this.getActiveBusinessRole(activeBiz?.id);
    const allAccounts = this.listAccounts();
    const allTransactions = Array.from(this.transactions.values()).sort((a, b) =>
      a.createdAt < b.createdAt ? 1 : -1
    );

    const scopeForUser = options?.scopeForUser === true;

    const accounts = scopeForUser
      ? user.accountType === 'PERSONAL'
        ? allAccounts.filter((a) => a.ownerType === 'USER' && a.ownerId === user.id)
        : activeBiz
        ? allAccounts.filter((a) => a.ownerType === 'BUSINESS' && a.ownerId === activeBiz.id)
        : []
      : allAccounts;

    const scopedAccountIds = new Set(accounts.map((a) => a.id));

    const transactions = scopeForUser
      ? allTransactions.filter(
          (t) =>
            (t.sourceAccountId && scopedAccountIds.has(t.sourceAccountId)) ||
            (t.destinationAccountId && scopedAccountIds.has(t.destinationAccountId))
        )
      : allTransactions;

    const rawBusinesses = scopeForUser
      ? user.accountType === 'BUSINESS' && activeBiz
        ? [activeBiz]
        : []
      : Array.from(this.businesses.values());
    const businesses = rawBusinesses.map((b) => ({
      ...b,
      connectMerchantId: formatConnectMerchantId(b.id),
    }));

    for (const intent of this.paymentIntents.values()) {
      this.syncCheckoutExpiration(intent);
    }

    const paymentIntents = scopeForUser
      ? user.accountType === 'BUSINESS' && activeBiz
        ? Array.from(this.paymentIntents.values()).filter(
            (p) => p.ownerType === 'BUSINESS' && p.merchantBusinessId === activeBiz.id
          )
        : user.accountType === 'PERSONAL'
        ? Array.from(this.paymentIntents.values()).filter(
            (p) => p.ownerType === 'PERSONAL' && p.ownerId === user.id
          )
        : []
      : Array.from(this.paymentIntents.values());

    const paymentLinks = scopeForUser
      ? user.accountType === 'PERSONAL'
        ? Array.from(this.paymentLinks.values()).filter(
            (l) => l.ownerType === 'PERSONAL' && l.ownerId === user.id
          )
        : activeBiz
        ? Array.from(this.paymentLinks.values()).filter(
            (l) => l.ownerType === 'BUSINESS' && l.ownerId === activeBiz.id
          )
        : []
      : Array.from(this.paymentLinks.values());

    const payouts = scopeForUser
      ? user.accountType === 'BUSINESS' && activeBiz
        ? Array.from(this.payouts.values()).filter((p) => p.businessId === activeBiz.id)
        : []
      : Array.from(this.payouts.values());

    const transferRecipients = this.buildLoomaConnectDirectory(user.id).map((r) => ({
      id: r.accountId,
      label: r.accountLabel,
      displayName: r.displayName,
      email: r.email,
      recipientType: r.recipientType,
      currency: r.currency,
    }));

    const ledgerAccounts = scopeForUser
      ? []
      : this.ledger.listAccounts().map((la) => {
          const bal = this.ledger.getAccountBalance(la.id);
          return {
            ...la,
            totalDebitsMinor: bal.totalDebitsMinor.toString(),
            totalCreditsMinor: bal.totalCreditsMinor.toString(),
            postedBalanceMinor: bal.postedBalanceMinor.toString(),
            availableBalanceMinor: bal.availableBalanceMinor.toString(),
            formattedPosted: formatMoney(createMoney(bal.postedBalanceMinor, la.currency)),
            formattedDebits: formatMoney(createMoney(bal.totalDebitsMinor, la.currency)),
            formattedCredits: formatMoney(createMoney(bal.totalCreditsMinor, la.currency)),
          };
        });

    const journalEntries = scopeForUser
      ? []
      : this.ledger.listJournalEntries().map((je) => ({
          ...je,
          totalDebitMinor: je.totalDebitMinor.toString(),
          totalCreditMinor: je.totalCreditMinor.toString(),
          formattedTotal: formatMoney(createMoney(je.totalDebitMinor, je.currency)),
          lines: je.lines.map((l) => {
            const acc = this.ledger.getAccount(l.ledgerAccountId);
            return {
              ...l,
              accountCode: acc.code,
              accountName: acc.name,
              amountMinor: l.amountMinor.toString(),
              formattedAmount: formatMoney(createMoney(l.amountMinor, l.currency)),
            };
          }),
        }));

    const activePermissions = {
      canAccessBusiness: user.accountType === 'BUSINESS' && activeBusinessRole !== 'NONE',
      canInitiatePayout:
        user.accountType === 'BUSINESS' &&
        activeBusinessRole !== 'NONE' &&
        hasBusinessPermission(activeBusinessRole, 'business:initiate_payout'),
      canApprovePayout:
        user.accountType === 'BUSINESS' &&
        activeBusinessRole !== 'NONE' &&
        hasBusinessPermission(activeBusinessRole, 'business:approve_payout'),
      canIssueRefund:
        user.accountType === 'BUSINESS' &&
        activeBusinessRole !== 'NONE' &&
        hasBusinessPermission(activeBusinessRole, 'business:issue_refund'),
      canManageTeam:
        user.accountType === 'BUSINESS' &&
        activeBusinessRole !== 'NONE' &&
        hasBusinessPermission(activeBusinessRole, 'business:manage_team'),
      canChangePayoutDestination:
        user.accountType === 'BUSINESS' &&
        activeBusinessRole !== 'NONE' &&
        hasBusinessPermission(activeBusinessRole, 'business:change_payout_destination'),
      canAccessAdmin: user.adminRole !== 'NONE',
      canReviewKyc: hasAdminPermission(user.adminRole, 'admin:review_kyc') || user.adminRole === 'ADMIN_FINANCE',
      canReconcileSettlement: hasAdminPermission(user.adminRole, 'admin:reconcile_settlement'),
      canManageRiskCases: hasAdminPermission(user.adminRole, 'admin:manage_risk_cases'),
    };

    const orders = scopeForUser
      ? user.accountType === 'BUSINESS' && activeBiz
        ? Array.from(this.orders.values()).filter((o) => o.merchantBusinessId === activeBiz.id)
        : []
      : Array.from(this.orders.values());

    const carts = scopeForUser
      ? user.accountType === 'BUSINESS' && activeBiz
        ? Array.from(this.carts.values()).filter((c) => c.merchantBusinessId === activeBiz.id)
        : []
      : Array.from(this.carts.values());

    return {
      user,
      users: scopeForUser ? [user] : Array.from(this.users.values()),
      transferRecipients,
      activeBusinessRole,
      activePermissions,
      financialProfile,
      accounts,
      transactions,
      businesses,
      orders,
      carts,
      paymentIntents,
      paymentLinks,
      payouts,
      paymentMethods: Array.from(this.paymentMethods.values()).filter((m) => m.userId === user.id),
      subscriptions: Array.from(this.subscriptions.values()).filter((s) => s.userId === user.id),
      creatorEarnings: scopeForUser ? [] : this.creatorEarnings,
      creatorTiers: scopeForUser ? [] : this.creatorTiers,
      developerApps: scopeForUser
        ? user.accountType === 'BUSINESS' && activeBiz
          ? Array.from(this.developerApps.values()).filter((a) => a.businessId === activeBiz.id)
          : []
        : Array.from(this.developerApps.values()),
      apiKeys: scopeForUser
        ? user.accountType === 'BUSINESS' && activeBiz
          ? Array.from(this.apiKeys.values()).filter((k) => k.businessId === activeBiz.id)
          : []
        : Array.from(this.apiKeys.values()),
      products: scopeForUser
        ? user.accountType === 'BUSINESS' && activeBiz
          ? Array.from(this.products.values()).filter((p) => p.merchantBusinessId === activeBiz.id)
          : []
        : Array.from(this.products.values()),
      webhookEndpoints: scopeForUser
        ? user.accountType === 'BUSINESS' && activeBiz
          ? Array.from(this.webhookEndpoints.values()).filter((ep) => ep.businessId === activeBiz.id)
          : []
        : Array.from(this.webhookEndpoints.values()),
      webhookDeliveries: scopeForUser
        ? user.accountType === 'BUSINESS' && activeBiz
          ? (() => {
              const epIds = new Set(
                Array.from(this.webhookEndpoints.values())
                  .filter((ep) => ep.businessId === activeBiz.id)
                  .map((ep) => ep.id)
              );
              return this.webhookDeliveries.filter((d) => epIds.has(d.endpointId));
            })()
          : []
        : this.webhookDeliveries,
      kycCases: scopeForUser
        ? Array.from(this.kycCases.values()).filter((k) => k.userId === user.id)
        : Array.from(this.kycCases.values()),
      kybCases: scopeForUser
        ? user.accountType === 'BUSINESS' && activeBiz
          ? Array.from(this.kybCases.values()).filter((k) => k.businessId === activeBiz.id)
          : []
        : Array.from(this.kybCases.values()),
      riskAlerts: scopeForUser ? [] : Array.from(this.riskAlerts.values()),
      auditLogs: scopeForUser ? [] : this.auditLogs,
      ledgerAccounts,
      journalEntries,
      ledgerIntegrity: this.ledger.verifyLedgerIntegrity(),
      providers: this.getProviderCapabilities(),
      countries: Object.values(COUNTRY_REGISTRY).map((c) => {
        const override = this.marketOverrides.get(c.countryCode);
        return {
          ...c,
          launchStatus: override?.launchStatus ?? c.launchStatus,
          singleTxLimitMinor: override?.singleTxLimitMinor ?? c.singleTxLimitMinor.toString(),
          dailyLimitMinor: override?.dailyLimitMinor ?? c.dailyLimitMinor.toString(),
        };
      }),
      oauthClients: scopeForUser
        ? user.accountType === 'BUSINESS' && activeBiz
          ? Array.from(this.oauthClients.values()).filter(
              (c) => c.ownerBusinessId === activeBiz.id || c.isPlatformVerified
            )
          : []
        : Array.from(this.oauthClients.values()),
      oauthConnections: scopeForUser
        ? user.accountType === 'BUSINESS' && activeBiz
          ? Array.from(this.oauthConnections.values()).filter((c) => c.businessId === activeBiz.id)
          : []
        : Array.from(this.oauthConnections.values()),
    };
  }

  /**
   * Marks a payment intent as PROCESSING or REQUIRES_ACTION while waiting for a verified
   * asynchronous provider webhook or authoritative provider status confirmation.
   * Never credits merchant balances in this state.
   */
  public markPaymentIntentPendingProvider(params: {
    paymentIntentId: string;
    providerId: string;
    providerTransactionId?: string | null;
    providerRawStatus?: string;
    checkoutUrl?: string | null;
    paymentMethod?: string;
    customerAmountMinor?: bigint;
    customerName?: string;
    customerEmail?: string;
    customerPhone?: string;
    evidence?: Record<string, unknown>;
  }): PaymentIntentRecord {
    const intent = this.paymentIntents.get(params.paymentIntentId);
    if (!intent) {
      throw new Error(`Payment intent '${params.paymentIntentId}' not found.`);
    }
    if (intent.status === 'SUCCEEDED' || intent.status === 'CANCELLED' || intent.status === 'REVERSED') {
      throw new Error(`Payment intent '${intent.id}' cannot move to pending from status '${intent.status}'.`);
    }
    if (params.customerAmountMinor !== undefined && intent.checkoutMode !== 'FIXED_AMOUNT') {
      intent.amountMinor = params.customerAmountMinor.toString();
      intent.formattedAmount = formatMoney({
        amountMinor: params.customerAmountMinor,
        currency: intent.currency,
      });
    }
    intent.status = params.checkoutUrl ? 'REQUIRES_ACTION' : 'PROCESSING';
    intent.isSimulated = false;
    intent.providerId = params.providerId;
    intent.selectedProvider = params.providerId;
    if (params.paymentMethod) intent.paymentMethod = params.paymentMethod;
    if (params.providerTransactionId) intent.providerTransactionId = params.providerTransactionId;
    if (params.customerName) intent.customerName = params.customerName;
    if (params.customerEmail) intent.customerEmail = params.customerEmail;
    if (params.customerPhone) intent.customerPhone = params.customerPhone;
    const evidenceEntry: Record<string, unknown> = {
      recordedAt: new Date().toISOString(),
      providerId: params.providerId,
      providerTransactionId: params.providerTransactionId || null,
      rawStatus: params.providerRawStatus || 'pending',
      checkoutUrl: params.checkoutUrl || null,
      ...(params.evidence || {}),
    };
    intent.providerEvidence = [...(intent.providerEvidence || []), evidenceEntry];

    this.emitWebhookEvent('payment.processing', {
      paymentIntentId: intent.id,
      providerId: params.providerId,
      providerTransactionId: params.providerTransactionId || null,
      status: intent.status,
      amountMinor: intent.amountMinor,
      currency: intent.currency,
    }, intent.merchantBusinessId);
    return intent;
  }

  /**
   * Authorizes a payment intent (places a hold without final capture) for two-step authorize/capture flows.
   */
  public authorizePaymentIntent(params: {
    paymentIntentId: string;
    paymentMethod: string;
    payerIdentifier: string;
    providerId?: string;
    providerTransactionId?: string;
  }): PaymentIntentRecord {
    const intent = this.paymentIntents.get(params.paymentIntentId);
    if (!intent) throw new Error(`Payment intent '${params.paymentIntentId}' not found.`);
    if (intent.status !== 'CREATED' && intent.status !== 'REQUIRES_ACTION' && intent.status !== 'PROCESSING') {
      throw new Error(`Payment intent '${intent.id}' cannot be authorized from status '${intent.status}'.`);
    }
    if (!intent.amountMinor || BigInt(intent.amountMinor) <= 0n) {
      throw new Error('Authorization requires a positive payment amount.');
    }
    intent.status = 'AUTHORIZED';
    intent.authorizedAt = new Date().toISOString();
    intent.paymentMethod = params.paymentMethod;
    if (params.providerId) intent.providerId = params.providerId;
    if (params.providerTransactionId) intent.providerTransactionId = params.providerTransactionId;
    intent.providerEvidence = [
      ...(intent.providerEvidence || []),
      {
        recordedAt: intent.authorizedAt,
        event: 'AUTHORIZED',
        paymentMethod: params.paymentMethod,
        payerIdentifier: `****${String(params.payerIdentifier || '').replace(/\D/g, '').slice(-4) || '0000'}`,
      },
    ];
    this.emitWebhookEvent('payment.authorized', {
      paymentIntentId: intent.id,
      amountMinor: intent.amountMinor,
      currency: intent.currency,
      authorizedAt: intent.authorizedAt,
    }, intent.merchantBusinessId);
    return intent;
  }

  /**
   * Captures a previously AUTHORIZED payment intent (full or partial capture <= authorized amount)
   * and posts the double-entry settlement ledger entry.
   */
  public captureAuthorizedPaymentIntent(params: {
    paymentIntentId: string;
    captureAmountMinor?: bigint;
  }): { intent: PaymentIntentRecord; transaction?: TransactionRecord } {
    const intent = this.paymentIntents.get(params.paymentIntentId);
    if (!intent) throw new Error(`Payment intent '${params.paymentIntentId}' not found.`);
    if (intent.status !== 'AUTHORIZED') {
      throw new Error(`Only AUTHORIZED payment intents can be captured (current status: '${intent.status}').`);
    }
    const authorizedMinor = BigInt(intent.amountMinor || '0');
    const captureMinor = params.captureAmountMinor ?? authorizedMinor;
    if (captureMinor <= 0n || captureMinor > authorizedMinor) {
      throw new Error('Capture amount must be > 0 and <= authorized amount.');
    }
    intent.amountMinor = captureMinor.toString();
    intent.formattedAmount = formatMoney({ amountMinor: captureMinor, currency: intent.currency });
    intent.capturedMinor = captureMinor.toString();
    // Temporarily transition to PROCESSING so confirmPaymentIntent posts the authoritative double-entry journal.
    intent.status = 'PROCESSING';
    const result = this.confirmPaymentIntent({
      paymentIntentId: intent.id,
      paymentMethod: (intent.paymentMethod || 'CARD_3DS') as
        | 'CARD_3DS'
        | 'LOOMA_WALLET'
        | 'MTN_MOMO_GH'
        | 'TELECEL_CASH_GH',
      payerIdentifier: intent.providerTransactionId || intent.id,
      customerName: intent.customerName || 'Authorized Customer',
      customerEmail: intent.customerEmail,
      customerPhone: intent.customerPhone,
      simulateOutcome: 'SUCCEED',
      useExternalClearing: true,
    });
    result.intent.capturedMinor = captureMinor.toString();
    return result;
  }

  /**
   * Voids an AUTHORIZED or CREATED/PROCESSING payment intent before capture.
   */
  public voidPaymentIntent(paymentIntentId: string, reason?: string): PaymentIntentRecord {
    const intent = this.paymentIntents.get(paymentIntentId);
    if (!intent) throw new Error(`Payment intent '${paymentIntentId}' not found.`);
    if (intent.status === 'SUCCEEDED' || intent.status === 'REVERSED') {
      throw new Error(`Settled payment intent '${intent.id}' cannot be voided; issue a refund instead.`);
    }
    intent.status = 'CANCELLED';
    intent.providerEvidence = [
      ...(intent.providerEvidence || []),
      { recordedAt: new Date().toISOString(), event: 'VOIDED', reason: reason || 'Merchant voided authorization' },
    ];
    this.emitWebhookEvent('payment.cancelled', {
      paymentIntentId: intent.id,
      reason: reason || 'Voided',
    }, intent.merchantBusinessId);
    return intent;
  }

  /**
   * Issues a full or partial refund against a SUCCEEDED payment intent, posting an exact
   * balanced contra-entry in the double-entry ledger and preventing over-refunding.
   */
  public issuePartialOrFullRefund(params: {
    paymentIntentId: string;
    refundAmountMinor?: bigint;
    reason: string;
    actorId?: string;
    ipAddress?: string;
  }): {
    intent: PaymentIntentRecord;
    refundTransaction: TransactionRecord;
    refundedMinor: string;
    remainingRefundableMinor: string;
  } {
    const intent = this.paymentIntents.get(params.paymentIntentId);
    if (!intent) throw new Error(`Payment intent '${params.paymentIntentId}' not found.`);
    if (intent.status !== 'SUCCEEDED') {
      throw new Error(`Refund requires a SUCCEEDED payment intent (current status: '${intent.status}').`);
    }
    const settledMinor = BigInt(intent.capturedMinor || intent.amountMinor || '0');
    const alreadyRefunded = BigInt(intent.refundedMinor || '0');
    const remaining = settledMinor - alreadyRefunded;
    const requestedMinor = params.refundAmountMinor ?? remaining;
    if (requestedMinor <= 0n) {
      throw new Error('Refund amount must be strictly positive.');
    }
    if (requestedMinor > remaining) {
      throw new Error(
        `Refund amount (${requestedMinor.toString()}) exceeds remaining refundable balance (${remaining.toString()}).`
      );
    }

    const merchantAccount = this.accounts.get(intent.merchantAccountId);
    if (!merchantAccount) {
      throw new Error('Merchant settlement account not found for refund.');
    }
    const clearingLedgerId = this.getSystemLedgerAccount('CLEARING_SIM', intent.currency);
    const txId = crypto.randomUUID();
    const entry = this.ledger.postJournalEntry({
      transactionId: txId,
      currency: intent.currency,
      description: `Refund (${requestedMinor === settledMinor ? 'FULL' : 'PARTIAL'}) for ${intent.id}: ${params.reason}`,
      lines: [
        {
          ledgerAccountId: merchantAccount.ledgerAccountId,
          direction: 'DEBIT',
          amountMinor: requestedMinor,
          currency: intent.currency,
          lineMemo: `Merchant refund debit for ${intent.id}`,
        },
        {
          ledgerAccountId: clearingLedgerId,
          direction: 'CREDIT',
          amountMinor: requestedMinor,
          currency: intent.currency,
          lineMemo: `Customer refund clearing credit for ${intent.id}`,
        },
      ],
    });

    const newRefunded = alreadyRefunded + requestedMinor;
    intent.refundedMinor = newRefunded.toString();
    intent.refundedAt = new Date().toISOString();
    intent.refundTransactionId = txId;
    if (newRefunded === settledMinor) {
      intent.status = 'REVERSED';
    }

    const nowIso = new Date().toISOString();
    const formattedRefund = formatMoney({ amountMinor: requestedMinor, currency: intent.currency });
    const refundTx: TransactionRecord = {
      id: txId,
      reference: `REF-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
      idempotencyKey: `ref_${intent.id}_${txId}`,
      transactionType: 'REFUND',
      status: 'SUCCEEDED',
      currency: intent.currency,
      amountMinor: requestedMinor.toString(),
      feeMinor: '0',
      netAmountMinor: requestedMinor.toString(),
      formattedAmount: formattedRefund,
      formattedFee: formatMoney({ amountMinor: 0n, currency: intent.currency }),
      formattedNet: formattedRefund,
      sourceAccountId: merchantAccount.id,
      sourceAccountLabel: merchantAccount.label,
      destinationAccountLabel: intent.customerName || intent.customerEmail || 'Customer Refund',
      authorizationStatus: 'AUTHORIZED',
      ledgerPostingStatus: 'POSTED',
      settlementStatus: intent.isSimulated ? 'SIMULATED_ONLY' : 'UNSETTLED',
      reconciliationStatus: 'MATCHED',
      journalEntryId: entry.id,
      journalEntryNumber: entry.entryNumber,
      isSimulated: intent.isSimulated,
      description: `Refund for ${intent.orderReference || intent.id}: ${params.reason}`,
      channel: 'MERCHANT_REFUND_API',
      metadata: {
        paymentIntentId: intent.id,
        refundReason: params.reason,
        refundScope: newRefunded === settledMinor ? 'FULL' : 'PARTIAL',
      },
      createdBy: params.actorId || this.activeUserId || 'system',
      createdAt: nowIso,
    };
    this.transactions.set(refundTx.id, refundTx);

    this.recordAudit({
      actorId: params.actorId || this.activeUserId || 'system',
      actorName: 'Refund Engine',
      actorRole: 'BUSINESS_ADMIN',
      action: newRefunded === settledMinor ? 'PAYMENT_REFUNDED_FULL' : 'PAYMENT_REFUNDED_PARTIAL',
      resourceType: 'PAYMENT_INTENT',
      resourceId: intent.id,
      ipAddress: params.ipAddress,
      details: {
        refundTransactionId: refundTx.id,
        refundedMinor: requestedMinor.toString(),
        cumulativeRefundedMinor: newRefunded.toString(),
        reason: params.reason,
      },
    });

    this.emitWebhookEvent(
      'refund.succeeded',
      {
        paymentIntentId: intent.id,
        refundTransactionId: refundTx.id,
        refundedMinor: requestedMinor.toString(),
        cumulativeRefundedMinor: newRefunded.toString(),
        fullyRefunded: newRefunded === settledMinor,
        currency: intent.currency,
      },
      intent.merchantBusinessId
    );

    return {
      intent,
      refundTransaction: refundTx,
      refundedMinor: requestedMinor.toString(),
      remainingRefundableMinor: (settledMinor - newRefunded).toString(),
    };
  }

  /**
   * Records a verified inbound provider webhook event and enforces strict deduplication
   * and replay-window protection. Returns `{ duplicate: true }` if already processed.
   */
  public recordInboundProviderWebhookEvent(params: {
    providerId: string;
    eventId: string;
    referenceId?: string;
    status: string;
    eventTimestampMs?: number;
    maxReplayAgeMs?: number;
  }): { duplicate: boolean; key: string } {
    const maxAgeMs = params.maxReplayAgeMs ?? 5 * 60 * 1000;
    if (params.eventTimestampMs !== undefined) {
      const skew = Math.abs(Date.now() - params.eventTimestampMs);
      if (skew > maxAgeMs) {
        throw new Error(
          `Provider webhook timestamp outside allowed replay window (${Math.round(skew / 1000)}s > ${Math.round(maxAgeMs / 1000)}s).`
        );
      }
    }
    const key = `${params.providerId}:${params.eventId}`;
    if (this.processedProviderEvents.has(key)) {
      return { duplicate: true, key };
    }
    this.processedProviderEvents.set(key, {
      providerId: params.providerId,
      eventId: params.eventId,
      referenceId: params.referenceId,
      status: params.status,
      receivedAt: new Date().toISOString(),
    });
    return { duplicate: false, key };
  }

  /**
   * Replays a historical outbound webhook delivery by ID for developer debugging & retry recovery.
   */
  public replayWebhookDelivery(deliveryId: string, businessId?: string): WebhookDeliveryRecord {
    const original = this.webhookDeliveries.find((d) => d.id === deliveryId);
    if (!original) {
      throw new Error(`Webhook delivery '${deliveryId}' not found.`);
    }
    const ep = this.webhookEndpoints.get(original.endpointId);
    if (!ep) {
      throw new Error(`Webhook endpoint '${original.endpointId}' no longer exists.`);
    }
    if (businessId && ep.businessId && ep.businessId !== businessId) {
      throw new Error('Unauthorized webhook delivery replay request.');
    }
    const timestampHeader = Math.floor(Date.now() / 1000);
    const payloadJson = JSON.stringify(original.payload);
    const secret = this.resolveWebhookSigningSecret(ep.id);
    const signature = signWebhookPayload({
      payloadJson,
      secret,
      timestampSeconds: timestampHeader,
    });
    const rawBodySignature = signRawWebhookBodyHmacSha256(payloadJson, secret);

    const replayed: WebhookDeliveryRecord = {
      id: `whd_${crypto.randomBytes(6).toString('hex')}`,
      endpointId: ep.id,
      url: ep.url,
      eventId: original.eventId,
      eventType: original.eventType,
      payload: original.payload,
      hmacSignature: signature,
      rawBodyHmacSha256: rawBodySignature,
      timestampHeader,
      httpStatus: 0,
      deliveryStatus: 'RETRY_SCHEDULED',
      outboundAttempted: false,
      deliveredAt: new Date().toISOString(),
    };
    this.webhookDeliveries.unshift(replayed);
    this.dispatchOutboundWebhook({
      delivery: replayed,
      payloadJson,
      signatureHeader: signature,
      rawBodySignature,
      timestampHeader,
      eventType: original.eventType,
    });
    return replayed;
  }

  public exportState(): SerializedPlatformState {
    const encryptedWebhookSecrets: [string, string][] = Array.from(this.webhookSecrets.entries()).map(
      ([epId, secret]) => [
        epId,
        isEncryptedSecret(secret) ? secret : encryptSecret(secret, { aad: `webhook:${epId}` }),
      ]
    );
    return {
      schemaVersion: 1,
      activeUserId: this.activeUserId,
      ledger: this.ledger.exportState(),
      users: Array.from(this.users.entries()),
      profiles: Array.from(this.profiles.entries()),
      accounts: Array.from(this.accounts.entries()),
      transactions: Array.from(this.transactions.entries()),
      businesses: Array.from(this.businesses.entries()),
      orders: Array.from(this.orders.entries()),
      carts: Array.from(this.carts.entries()),
      paymentIntents: Array.from(this.paymentIntents.entries()),
      paymentLinks: Array.from(this.paymentLinks.entries()),
      payouts: Array.from(this.payouts.entries()),
      paymentMethods: Array.from(this.paymentMethods.entries()),
      subscriptions: Array.from(this.subscriptions.entries()),
      creatorEarnings: [...this.creatorEarnings],
      creatorTiers: [...this.creatorTiers],
      developerApps: Array.from(this.developerApps.entries()),
      apiKeys: Array.from(this.apiKeys.entries()),
      apiKeySecrets: Array.from(this.apiKeySecrets.entries()),
      products: Array.from(this.products.entries()),
      webhookEndpoints: Array.from(this.webhookEndpoints.entries()),
      webhookSecrets: encryptedWebhookSecrets,
      webhookDeliveries: [...this.webhookDeliveries],
      oauthClients: Array.from(this.oauthClients.entries()),
      oauthAuthCodes: Array.from(this.oauthAuthCodes.entries()),
      oauthConnections: Array.from(this.oauthConnections.entries()),
      oauthTokens: Array.from(this.oauthTokens.entries()),
      oauthAccessTokenIndex: Array.from(this.oauthAccessTokenIndex.entries()),
      oauthRefreshTokenIndex: Array.from(this.oauthRefreshTokenIndex.entries()),
      kycCases: Array.from(this.kycCases.entries()),
      kybCases: Array.from(this.kybCases.entries()),
      riskAlerts: Array.from(this.riskAlerts.entries()),
      auditLogs: [...this.auditLogs],
      idempotencyStore: Array.from(this.idempotencyStore.entries()),
      processedProviderEvents: Array.from(this.processedProviderEvents.entries()),
      marketOverrides: Array.from(this.marketOverrides.entries()),
      systemLedgerAccounts: Array.from(this.systemLedgerAccounts.entries()),
      passwordHashes: Array.from(this.passwordHashes.entries()),
      sessions: Array.from(this.sessions.entries()),
      revokedTokens: Array.from(this.revokedTokens.values()),
      accessPolicies: [
        ...Object.entries(BUSINESS_ROLE_PERMISSIONS).map(([roleCode, permissions]) => ({
          roleCode,
          domain: 'BUSINESS' as const,
          permissions,
        })),
        ...Object.entries(ADMIN_ROLE_PERMISSIONS)
          .filter(([roleCode]) => roleCode !== 'NONE')
          .map(([roleCode, permissions]) => ({
            roleCode,
            domain: 'ADMIN' as const,
            permissions,
          })),
      ],
    };
  }

  public hydrateState(state: SerializedPlatformState): void {
    if (!state || state.schemaVersion !== 1) {
      throw new Error('Unsupported or invalid serialized platform state.');
    }
    this.ledger.hydrateState(state.ledger);

    this.users = new Map(state.users || []);
    this.profiles = new Map(state.profiles || []);
    this.accounts = new Map(state.accounts || []);
    this.transactions = new Map(state.transactions || []);
    this.businesses = new Map(state.businesses || []);
    this.orders = new Map(state.orders || []);
    this.carts = new Map(state.carts || []);
    this.paymentIntents = new Map(state.paymentIntents || []);
    this.paymentLinks = new Map(state.paymentLinks || []);
    this.payouts = new Map(state.payouts || []);
    this.paymentMethods = new Map(state.paymentMethods || []);
    this.subscriptions = new Map(state.subscriptions || []);
    this.creatorEarnings = [...(state.creatorEarnings || [])];
    this.creatorTiers = [...(state.creatorTiers || [])];
    this.developerApps = new Map(state.developerApps || []);
    this.apiKeys = new Map(state.apiKeys || []);
    this.apiKeySecrets = new Map(state.apiKeySecrets || []);
    this.products = new Map(state.products || []);
    this.webhookEndpoints = new Map(state.webhookEndpoints || []);
    this.webhookSecrets = new Map(state.webhookSecrets || []);
    this.webhookDeliveries = [...(state.webhookDeliveries || [])];
    this.oauthClients = new Map(state.oauthClients || []);
    this.oauthAuthCodes = new Map(state.oauthAuthCodes || []);
    this.oauthConnections = new Map(state.oauthConnections || []);
    this.oauthTokens = new Map(state.oauthTokens || []);
    this.oauthAccessTokenIndex = new Map(state.oauthAccessTokenIndex || []);
    this.oauthRefreshTokenIndex = new Map(state.oauthRefreshTokenIndex || []);
    this.kycCases = new Map(state.kycCases || []);
    this.kybCases = new Map(state.kybCases || []);
    this.riskAlerts = new Map(state.riskAlerts || []);
    this.auditLogs = [...(state.auditLogs || [])];
    this.idempotencyStore = new Map(state.idempotencyStore || []);
    this.processedProviderEvents = new Map(state.processedProviderEvents || []);
    this.marketOverrides = new Map(state.marketOverrides || []);
    this.systemLedgerAccounts = new Map(state.systemLedgerAccounts || []);
    this.passwordHashes = new Map(state.passwordHashes || []);
    this.sessions = new Map(state.sessions || []);
    this.revokedTokens = new Set(state.revokedTokens || []);
    if (Array.isArray(state.accessPolicies) && state.accessPolicies.length > 0) {
      hydrateAccessPolicies(state.accessPolicies);
    }
    this.activeUserId = state.activeUserId || '';
  }
}

export interface SerializedPlatformState {
  schemaVersion: 1;
  activeUserId: string;
  ledger: SerializedLedgerState;
  users: [string, PayUser][];
  profiles: [string, FinancialProfile][];
  accounts: [string, FinancialAccount][];
  transactions: [string, TransactionRecord][];
  businesses: [string, BusinessProfile][];
  orders: [string, MerchantOrderRecord][];
  carts: [string, ShoppingCartRecord][];
  paymentIntents: [string, PaymentIntentRecord][];
  paymentLinks: [string, PaymentLinkRecord][];
  payouts: [string, PayoutRecord][];
  paymentMethods: [string, PaymentMethodRecord][];
  subscriptions: [string, SubscriptionRecord][];
  creatorEarnings: CreatorEarningRecord[];
  creatorTiers: CreatorSubscriptionTier[];
  developerApps: [string, DeveloperAppRecord][];
  apiKeys: [string, ApiKeyRecord][];
  apiKeySecrets: [string, { secretKeyHash: string; encryptedKeyCiphertext: string; businessId: string; appId: string }][];
  products: [string, MerchantProductRecord][];
  webhookEndpoints: [string, WebhookEndpointRecord][];
  webhookSecrets: [string, string][];
  webhookDeliveries: WebhookDeliveryRecord[];
  oauthClients: [string, OAuthConnectClientRecord][];
  oauthAuthCodes: [string, StoredOAuthAuthorizationCode][];
  oauthConnections: [string, OAuthConnectConnectionRecord][];
  oauthTokens: [string, StoredOAuthTokenRecord][];
  oauthAccessTokenIndex: [string, string][];
  oauthRefreshTokenIndex: [string, string][];
  kycCases: [string, KycCaseRecord][];
  kybCases?: [string, KybCaseRecord][];
  riskAlerts: [string, RiskAlertRecord][];
  auditLogs: AuditLogRecord[];
  idempotencyStore: [string, { status: number; body: unknown }][];
  processedProviderEvents?: [
    string,
    { providerId: string; eventId: string; referenceId?: string; status: string; receivedAt: string },
  ][];
  marketOverrides?: [
    string,
    {
      launchStatus?: CountryMarketConfig['launchStatus'];
      singleTxLimitMinor?: string;
      dailyLimitMinor?: string;
    },
  ][];
  systemLedgerAccounts: [string, string][];
  passwordHashes: [string, string][];
  sessions: [string, { userId: string; createdAt: number }][];
  revokedTokens: string[];
  accessPolicies?: { roleCode: string; domain: 'BUSINESS' | 'ADMIN'; permissions: PermissionAction[] }[];
}

export const loomaPayPlatform = new LoomaPayPlatformService({ seedDemoData: false });
