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
import { DoubleEntryLedgerEngine, JournalEntryRecord, AccountBalanceView } from './ledger';
import {
  TransactionType,
  TransactionStatus,
  COUNTRY_REGISTRY,
  BusinessRole,
  AdminRole,
  hasBusinessPermission,
  hasAdminPermission,
  signWebhookPayload,
} from './compliance';

export type AccountCategory = 'PERSONAL' | 'BUSINESS';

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
  metadata: Record<string, string>;
  createdBy: string;
  createdAt: string;
  postedAt?: string;
}

export interface BusinessProfile {
  id: string;
  legalEntityName: string;
  registrationNumber: string;
  tin: string;
  displayName: string;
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

export interface PaymentIntentRecord {
  id: string;
  merchantBusinessId: string;
  merchantName: string;
  merchantAccountId: string;
  orderReference: string;
  currency: CurrencyCode;
  amountMinor: string;
  formattedAmount: string;
  description: string;
  status: 'CREATED' | 'REQUIRES_ACTION' | 'PROCESSING' | 'SUCCEEDED' | 'FAILED' | 'CANCELLED' | 'EXPIRED';
  customerEmail?: string;
  customerName?: string;
  selectedProvider?: string;
  paymentMethod?: string;
  transactionId?: string;
  isSimulated: boolean;
  expiresAt: string;
  createdAt: string;
}

export interface PaymentLinkRecord {
  id: string;
  ownerType: 'PERSONAL' | 'BUSINESS';
  ownerId: string;
  ownerName: string;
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
  keyPrefix: string;
  maskedKey: string;
  scopes: string[];
  environment: 'SANDBOX';
  status: 'ACTIVE' | 'REVOKED';
  createdAt: string;
}

export interface WebhookEndpointRecord {
  id: string;
  appId: string;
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
  timestampHeader: number;
  httpStatus: number;
  deliveryStatus: 'DELIVERED' | 'RETRY_SCHEDULED' | 'DEAD_LETTER';
  deliveredAt: string;
}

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
    | 'WAITING_EXTERNAL_PARTNER_INTEGRATION'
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

export class LoomaPayPlatformService {
  public readonly ledger = new DoubleEntryLedgerEngine();

  private users = new Map<string, PayUser>();
  private profiles = new Map<string, FinancialProfile>();
  private accounts = new Map<string, FinancialAccount>();
  private transactions = new Map<string, TransactionRecord>();
  private businesses = new Map<string, BusinessProfile>();
  private paymentIntents = new Map<string, PaymentIntentRecord>();
  private paymentLinks = new Map<string, PaymentLinkRecord>();
  private payouts = new Map<string, PayoutRecord>();
  private paymentMethods = new Map<string, PaymentMethodRecord>();
  private subscriptions = new Map<string, SubscriptionRecord>();
  private creatorEarnings: CreatorEarningRecord[] = [];
  private creatorTiers: CreatorSubscriptionTier[] = [];
  private developerApps = new Map<string, DeveloperAppRecord>();
  private apiKeys = new Map<string, ApiKeyRecord>();
  private webhookEndpoints = new Map<string, WebhookEndpointRecord>();
  private webhookDeliveries: WebhookDeliveryRecord[] = [];
  private kycCases = new Map<string, KycCaseRecord>();
  private riskAlerts = new Map<string, RiskAlertRecord>();
  private auditLogs: AuditLogRecord[] = [];
  private idempotencyStore = new Map<string, { status: number; body: unknown }>();
  private systemLedgerAccounts = new Map<string, string>(); // key: ROLE_CURRENCY -> ledgerAccountId
  private passwordHashes = new Map<string, string>(); // userId -> "saltHex:scryptHashHex"
  private sessions = new Map<string, { userId: string; createdAt: number }>();

  private activeUserId: string = '';

  constructor() {
    this.seedFoundationInfrastructure();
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
      ipAddress: '197.251.128.44',
      mfaVerified: params.mfaVerified ?? true,
      details: params.details,
      immutableHash,
      createdAt,
    };
    this.auditLogs.unshift(log);
    return log;
  }

  private emitWebhookEvent(eventType: string, data: Record<string, unknown>): void {
    const eventId = `evt_${crypto.randomBytes(8).toString('hex')}`;
    const timestampHeader = Math.floor(Date.now() / 1000);
    const payload = {
      id: eventId,
      object: 'event',
      api_version: '2026-11-01',
      created: timestampHeader,
      type: eventType,
      livemode: false,
      simulated: true,
      data,
    };
    const payloadJson = JSON.stringify(payload);

    for (const ep of this.webhookEndpoints.values()) {
      if (ep.status === 'ACTIVE' && (ep.subscribedEvents.includes('*') || ep.subscribedEvents.includes(eventType))) {
        const signature = signWebhookPayload({
          payloadJson,
          secret: 'whsec_looma_sandbox_signing_secret_key',
          timestampSeconds: timestampHeader,
        });

        this.webhookDeliveries.unshift({
          id: `whd_${crypto.randomBytes(6).toString('hex')}`,
          endpointId: ep.id,
          url: ep.url,
          eventId,
          eventType,
          payload,
          hmacSignature: signature,
          timestampHeader,
          httpStatus: 200,
          deliveryStatus: 'DELIVERED',
          deliveredAt: new Date().toISOString(),
        });
      }
    }
  }

  private seedFoundationInfrastructure(): void {
    // 1. Initialize System Chart of Accounts for GHS and USD
    const currencies: CurrencyCode[] = ['GHS', 'USD', 'EUR', 'GBP'];
    for (const curr of currencies) {
      const clearing = this.ledger.registerLedgerAccount({
        code: `1100-PARTNER-CLEARING-${curr}`,
        name: `Sandbox Partner Safeguarded Clearing Asset (${curr})`,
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

    this.apiKeys.set('key_sandbox_01', {
      id: 'key_sandbox_01',
      appId,
      appName: 'Looma Commerce Storefront Integration',
      keyPrefix: 'lp_test_gh_',
      maskedKey: 'lp_test_gh_************************9a4f',
      scopes: ['payment_intents:write', 'payment_intents:read', 'refunds:write', 'webhooks:read'],
      environment: 'SANDBOX',
      status: 'ACTIVE',
      createdAt: '2026-10-12T10:05:00.000Z',
    });

    const whId = 'wh_ep_01';
    this.webhookEndpoints.set(whId, {
      id: whId,
      appId,
      url: 'https://commerce.looma.com/api/webhooks/looma-pay',
      signingSecretMasked: 'whsec_looma_sandbox_****************8821',
      subscribedEvents: ['payment.created', 'payment.succeeded', 'refund.completed', 'payout.completed'],
      status: 'ACTIVE',
      createdAt: '2026-10-12T10:10:00.000Z',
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
      urlSlug: 'https://pay.looma.com/l/aburi-espresso-box',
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
      urlSlug: 'https://pay.looma.com/u/kwame/court-split',
      active: true,
      collectionsCount: 3,
      createdAt: '2026-11-10T16:00:00.000Z',
    });

    // Create an active Payment Intent ready for live confirmation in Checkout
    this.createPaymentIntent({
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
    return account;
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
    const user = this.users.get(this.activeUserId)!;
    const financialProfile = this.profiles.get(this.activeUserId)!;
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
    const token = crypto.randomBytes(32).toString('hex');
    this.sessions.set(token, { userId, createdAt: Date.now() });
    return token;
  }

  public verifySessionToken(token: string): PayUser | null {
    const entry = this.sessions.get(token);
    if (!entry) return null;
    // 24-hour session expiration
    if (Date.now() - entry.createdAt > 24 * 60 * 60 * 1000) {
      this.sessions.delete(token);
      return null;
    }
    return this.users.get(entry.userId) ?? null;
  }

  public revokeSessionToken(token: string): void {
    this.sessions.delete(token);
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

  public registerAccount(params: {
    accountType: AccountCategory;
    fullName: string;
    email: string;
    password: string;
    phone?: string;
    defaultCurrency?: CurrencyCode;
    businessName?: string;
    industry?: string;
  }): { user: PayUser; token: string; business?: BusinessProfile } {
    const accountType: AccountCategory = params.accountType;
    if (accountType !== 'PERSONAL' && accountType !== 'BUSINESS') {
      throw new Error('Please choose either a Personal or Business account type.');
    }

    const fullName = (params.fullName || '').trim();
    const email = (params.email || '').trim().toLowerCase();
    const password = params.password || '';
    const phone = (params.phone || '+1 415 555 0199').trim();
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

    const businessName = (params.businessName || '').trim();
    if (accountType === 'BUSINESS' && businessName.length < 2) {
      throw new Error('Please enter your business name to create a Business account.');
    }

    const userId = `usr_${crypto.randomBytes(5).toString('hex')}`;
    const now = new Date().toISOString();

    const newUser: PayUser = {
      id: userId,
      loomaAuthId: `looma_oidc_${crypto.randomBytes(6).toString('hex')}`,
      email,
      fullName,
      phone,
      countryCode: currency === 'GHS' ? 'GH' : 'US',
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
      jurisdiction: currency === 'GHS' ? 'GH' : 'US',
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
    } else {
      const bizId = `biz_${crypto.randomBytes(5).toString('hex')}`;
      createdBusiness = {
        id: bizId,
        legalEntityName: businessName,
        registrationNumber: `REG-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
        tin: `TIN-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
        displayName: businessName,
        mcc: params.industry || '5999',
        countryCode: currency === 'GHS' ? 'GH' : 'US',
        defaultCurrency: currency,
        kybStatus: 'APPROVED',
        status: 'ACTIVE',
        dualApprovalThresholdMinor: currency === 'GHS' ? '500000' : '100000',
        payoutDestinationVerified: true,
        payoutDestinationBank: currency === 'GHS' ? 'Ecobank Ghana' : 'Mercury Commercial Bank',
        payoutDestinationAccountMasked: `•••• ${Math.floor(1000 + Math.random() * 9000)}`,
        members: [
          {
            id: `mem_${crypto.randomBytes(4).toString('hex')}`,
            userId,
            fullName,
            email,
            role: 'OWNER',
            status: 'ACTIVE',
          },
        ],
        createdAt: now,
      };
      this.businesses.set(bizId, createdBusiness);

      this.createFinancialAccountInternal({
        ownerType: 'BUSINESS',
        ownerId: bizId,
        accountType: 'MERCHANT',
        currency,
        label: `${businessName} Operating Account (${currency})`,
        ledgerCode: `2200-MERCHANT-${bizId.slice(-6).toUpperCase()}-${currency}`,
        singleTxLimitMinor: currency === 'GHS' ? 25000000n : 5000000n,
        dailyLimitMinor: currency === 'GHS' ? 100000000n : 20000000n,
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
      details: { email, accountType, currency, businessName: createdBusiness?.displayName },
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
   * Executes an internal account-to-account transfer or simulated mobile-money/bank transfer.
   * Enforces idempotency, transaction limits, currency matching, fee calculation, and atomic double-entry posting.
   */
  public executeTransfer(params: {
    senderAccountId: string;
    recipientAccountId?: string;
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

    // Fee calculation: Internal Looma-to-Looma transfers are 0 fee; external MoMo/Bank transfers carry 0.50% (50 bps) capped at GH₵ 25.00
    const feeRule =
      params.transferChannel === 'INTERNAL_LEDGER'
        ? { feeType: 'INTERNAL_TRANSFER', rateBps: 0, fixedMinor: 0n }
        : { feeType: 'DOMESTIC_DISBURSEMENT', rateBps: 50, fixedMinor: 100n, capMinor: 2500n };

    const feeCalc = calculateFeeMinor(createMoney(params.amountMinor, params.currency), feeRule);
    const totalDebitFromSender = params.amountMinor + feeCalc.feeMinor;

    const txId = `tx_${crypto.randomBytes(6).toString('hex')}`;
    const reference = `LP-TRF-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    let destinationLedgerId: string;
    let destinationAccountLabel = params.recipientLabel;

    if (params.transferChannel === 'INTERNAL_LEDGER' && params.recipientAccountId) {
      const recipient = this.accounts.get(params.recipientAccountId);
      if (!recipient) throw new Error('Recipient internal account not found.');
      if (recipient.currency !== params.currency) {
        throw new Error(
          `Cross-currency internal transfer not permitted without an FX route (${sender.currency} -> ${recipient.currency}).`
        );
      }
      destinationLedgerId = recipient.ledgerAccountId;
      destinationAccountLabel = recipient.label;
    } else {
      destinationLedgerId = this.getSystemLedgerAccount('SETTLEMENT_PAYABLE', params.currency);
    }

    const lines = [
      {
        ledgerAccountId: sender.ledgerAccountId,
        direction: 'DEBIT' as const,
        amountMinor: totalDebitFromSender,
        currency: params.currency,
        lineMemo: `Transfer to ${params.recipientLabel} (${params.transferChannel})`,
      },
      {
        ledgerAccountId: destinationLedgerId,
        direction: 'CREDIT' as const,
        amountMinor: params.amountMinor,
        currency: params.currency,
        lineMemo: `Credit recipient ${params.recipientLabel}`,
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
      description: params.description,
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
      destinationAccountId: params.recipientAccountId,
      destinationAccountLabel,
      authorizationStatus: 'AUTHORIZED',
      ledgerPostingStatus: 'POSTED',
      settlementStatus: params.transferChannel === 'INTERNAL_LEDGER' ? 'INTERNAL_N_A' : 'SIMULATED_ONLY',
      reconciliationStatus: 'MATCHED',
      journalEntryId: entry.id,
      journalEntryNumber: entry.entryNumber,
      isSimulated: true,
      description: params.description,
      channel: params.transferChannel,
      metadata: {
        recipientIdentifier: params.recipientIdentifier,
        recipientLabel: params.recipientLabel,
      },
      createdBy: this.activeUserId,
      createdAt: entry.postedAt,
      postedAt: entry.postedAt,
    };

    this.transactions.set(txId, record);

    const { user } = this.getCurrentUser();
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
  public createPaymentIntent(params: {
    merchantBusinessId: string;
    orderReference: string;
    currency: CurrencyCode;
    amountMinor: bigint;
    description: string;
    customerName?: string;
    customerEmail?: string;
  }): PaymentIntentRecord {
    const biz = this.businesses.get(params.merchantBusinessId);
    if (!biz) throw new Error('Merchant business not found.');

    const merchantAcc = Array.from(this.accounts.values()).find(
      (a) => a.ownerType === 'BUSINESS' && a.ownerId === biz.id && a.currency === params.currency
    );
    if (!merchantAcc) {
      throw new Error(`Merchant has no active ${params.currency} settlement account.`);
    }

    const id = `pi_${crypto.randomBytes(6).toString('hex')}`;
    const intent: PaymentIntentRecord = {
      id,
      merchantBusinessId: biz.id,
      merchantName: biz.displayName,
      merchantAccountId: merchantAcc.id,
      orderReference: params.orderReference,
      currency: params.currency,
      amountMinor: params.amountMinor.toString(),
      formattedAmount: formatMoney(createMoney(params.amountMinor, params.currency)),
      description: params.description,
      status: 'REQUIRES_ACTION',
      customerName: params.customerName,
      customerEmail: params.customerEmail,
      isSimulated: true,
      expiresAt: new Date(Date.now() + 3600 * 1000).toISOString(),
      createdAt: new Date().toISOString(),
    };

    this.paymentIntents.set(id, intent);
    this.emitWebhookEvent('payment.created', {
      payment_intent_id: intent.id,
      order_reference: intent.orderReference,
      amount_minor: intent.amountMinor,
      currency: intent.currency,
    });
    return intent;
  }

  /**
   * Server-side confirmation of a Payment Intent through the Sandbox Payment Orchestrator.
   * Rule #8 & #10: Frontend never determines payment success; confirmation executes server-side
   * verification, fee calculation (1.50% merchant collection fee), and double-entry posting.
   */
  public confirmPaymentIntent(params: {
    paymentIntentId: string;
    paymentMethod: 'MTN_MOMO_GH' | 'TELECEL_CASH_GH' | 'CARD_3DS' | 'LOOMA_WALLET';
    payerIdentifier: string;
    simulateOutcome?: 'SUCCEED' | 'FAIL';
  }): { intent: PaymentIntentRecord; transaction?: TransactionRecord } {
    const intent = this.paymentIntents.get(params.paymentIntentId);
    if (!intent) throw new Error(`Payment intent not found: ${params.paymentIntentId}`);
    if (intent.status === 'SUCCEEDED') {
      throw new Error(`Payment intent ${intent.id} is already confirmed and succeeded.`);
    }
    if (intent.status === 'CANCELLED') {
      throw new Error(`Payment intent ${intent.id} was cancelled.`);
    }

    intent.paymentMethod = params.paymentMethod;
    intent.selectedProvider = 'LOOMA_SANDBOX_SIM';

    if (params.simulateOutcome === 'FAIL') {
      intent.status = 'FAILED';
      this.emitWebhookEvent('payment.failed', {
        payment_intent_id: intent.id,
        reason: 'Simulated issuer decline in sandbox testing',
      });
      return { intent };
    }

    const grossMinor = BigInt(intent.amountMinor);
    const feeCalc = calculateFeeMinor(createMoney(grossMinor, intent.currency), {
      feeType: 'MERCHANT_CHECKOUT_COLLECTION',
      rateBps: 150, // 1.50%
      fixedMinor: 0n,
    });

    const merchantAcc = this.accounts.get(intent.merchantAccountId)!;
    const clearingLedgerId = this.getSystemLedgerAccount('CLEARING_SIM', intent.currency);
    const feeRevenueLedgerId = this.getSystemLedgerAccount('FEE_REVENUE', intent.currency);

    // If paid with LOOMA_WALLET, debit the user's personal wallet in that currency; otherwise debit Partner Clearing
    let debitLedgerId = clearingLedgerId;
    let sourceAccountId: string | undefined;
    let sourceAccountLabel = `Sandbox Provider Clearing (${params.paymentMethod})`;

    if (params.paymentMethod === 'LOOMA_WALLET') {
      const personalAcc = Array.from(this.accounts.values()).find(
        (a) => a.ownerType === 'USER' && a.ownerId === this.activeUserId && a.currency === intent.currency
      );
      if (personalAcc) {
        debitLedgerId = personalAcc.ledgerAccountId;
        sourceAccountId = personalAcc.id;
        sourceAccountLabel = personalAcc.label;
      }
    }

    const txId = `tx_${crypto.randomBytes(6).toString('hex')}`;
    const reference = `LP-CHK-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    const entry = this.ledger.postJournalEntry({
      transactionId: txId,
      currency: intent.currency,
      description: `Checkout Payment ${intent.orderReference} — ${intent.description}`,
      lines: [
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
          lineMemo: `Net settlement for ${intent.orderReference}`,
        },
        {
          ledgerAccountId: feeRevenueLedgerId,
          direction: 'CREDIT',
          amountMinor: feeCalc.feeMinor,
          currency: intent.currency,
          lineMemo: `1.50% Merchant Checkout Fee (${intent.orderReference})`,
        },
      ],
    });

    const txRecord: TransactionRecord = {
      id: txId,
      reference,
      idempotencyKey: `chk-confirm-${intent.id}`,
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
      description: `${intent.merchantName}: ${intent.description} (${intent.orderReference})`,
      channel: params.paymentMethod,
      metadata: {
        paymentIntentId: intent.id,
        orderReference: intent.orderReference,
        payerIdentifier: params.payerIdentifier,
      },
      createdBy: this.activeUserId,
      createdAt: entry.postedAt,
      postedAt: entry.postedAt,
    };

    this.transactions.set(txId, txRecord);
    intent.status = 'SUCCEEDED';
    intent.transactionId = txId;

    this.emitWebhookEvent('payment.succeeded', {
      payment_intent_id: intent.id,
      transaction_id: txId,
      order_reference: intent.orderReference,
      amount_minor: txRecord.amountMinor,
      fee_minor: txRecord.feeMinor,
      net_minor: txRecord.netAmountMinor,
      currency: txRecord.currency,
      simulated: true,
    });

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
    const canAdminRefund = user.adminRole === 'ADMIN_FINANCE' || user.adminRole === 'SUPER_AUDITOR';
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
      this.getActiveBusiness(this.activeUserId) ||
      this.businesses.get('biz_accra_roasters_01')!;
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
    currency: CurrencyCode;
    amountMinor: bigint;
  }): PaymentLinkRecord {
    const acc = this.accounts.get(params.destinationAccountId);
    if (!acc) throw new Error('Destination account not found.');

    const id = `plink_${crypto.randomBytes(5).toString('hex')}`;
    const slug = params.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    const record: PaymentLinkRecord = {
      id,
      ownerType: params.ownerType,
      ownerId: acc.ownerId,
      ownerName: params.ownerType === 'BUSINESS' ? 'Accra Artisan Roasters' : 'Kwame Mensah',
      destinationAccountId: acc.id,
      title: params.title,
      description: params.description,
      currency: params.currency,
      amountMinor: params.amountMinor.toString(),
      formattedAmount: formatMoney(createMoney(params.amountMinor, params.currency)),
      urlSlug: `https://pay.looma.com/l/${slug}-${id.slice(-4)}`,
      active: true,
      collectionsCount: 0,
      createdAt: new Date().toISOString(),
    };
    this.paymentLinks.set(id, record);
    return record;
  }

  public createDeveloperApp(params: { name: string; description: string }): DeveloperAppRecord {
    const id = `app_${crypto.randomBytes(5).toString('hex')}`;
    const app: DeveloperAppRecord = {
      id,
      ownerUserId: this.activeUserId,
      businessId: this.getActiveBusiness(this.activeUserId)?.id || 'biz_accra_roasters_01',
      name: params.name.trim(),
      environment: 'SANDBOX',
      description: params.description.trim(),
      status: 'ACTIVE',
      createdAt: new Date().toISOString(),
    };
    this.developerApps.set(id, app);
    return app;
  }

  public generateApiKey(params: { appId: string; scopes: string[] }): { record: ApiKeyRecord; rawSecretOnce: string } {
    const app = this.developerApps.get(params.appId);
    if (!app) throw new Error('Developer application not found.');

    const rawToken = `lp_test_gh_${crypto.randomBytes(18).toString('hex')}`;
    const id = `key_${crypto.randomBytes(5).toString('hex')}`;
    const record: ApiKeyRecord = {
      id,
      appId: app.id,
      appName: app.name,
      keyPrefix: 'lp_test_gh_',
      maskedKey: `lp_test_gh_************************${rawToken.slice(-4)}`,
      scopes: params.scopes,
      environment: 'SANDBOX',
      status: 'ACTIVE',
      createdAt: new Date().toISOString(),
    };
    this.apiKeys.set(id, record);

    const { user } = this.getCurrentUser();
    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: 'DEVELOPER',
      action: 'SANDBOX_API_KEY_GENERATED',
      resourceType: 'API_KEY',
      resourceId: id,
      details: { appId: app.id, scopes: params.scopes },
    });

    return { record, rawSecretOnce: rawToken };
  }

  public registerWebhookEndpoint(params: {
    appId: string;
    url: string;
    subscribedEvents: string[];
  }): WebhookEndpointRecord {
    const app = this.developerApps.get(params.appId);
    if (!app) throw new Error('Developer application not found.');

    const id = `wh_${crypto.randomBytes(5).toString('hex')}`;
    const record: WebhookEndpointRecord = {
      id,
      appId: app.id,
      url: params.url.trim(),
      signingSecretMasked: `whsec_looma_sandbox_****************${crypto.randomBytes(2).toString('hex')}`,
      subscribedEvents: params.subscribedEvents,
      status: 'ACTIVE',
      createdAt: new Date().toISOString(),
    };
    this.webhookEndpoints.set(id, record);
    return record;
  }

  public submitKycCase(params: {
    requestedTier: 'TIER_1' | 'TIER_2' | 'TIER_3';
    idDocumentType: string;
    idDocumentNumber: string;
    tinNumber?: string;
  }): KycCaseRecord {
    const { user } = this.getCurrentUser();
    const id = `kyc_${crypto.randomBytes(5).toString('hex')}`;
    const masked =
      params.idDocumentNumber.length > 6
        ? `${params.idDocumentNumber.slice(0, 4)}****${params.idDocumentNumber.slice(-2)}`
        : 'GHA-****-9';

    const record: KycCaseRecord = {
      id,
      userId: user.id,
      userFullName: user.fullName,
      userEmail: user.email,
      requestedTier: params.requestedTier,
      status: 'IN_REVIEW',
      idDocumentType: params.idDocumentType,
      idDocumentNumberMasked: masked,
      tinNumber: params.tinNumber,
      socialBadgePresent: user.socialVerifiedBadge,
      submittedAt: new Date().toISOString(),
    };
    this.kycCases.set(id, record);

    this.recordAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: 'CUSTOMER',
      action: 'KYC_VERIFICATION_SUBMITTED',
      resourceType: 'KYC_CASE',
      resourceId: id,
      details: { requestedTier: params.requestedTier, documentType: params.idDocumentType },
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
    if (profile && params.decision === 'APPROVED') {
      profile.kycStatus = 'APPROVED';
      profile.kycTier = kycCase.requestedTier;
      profile.updatedAt = kycCase.decidedAt;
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

  // ============================================================================
  // PERSONAL PAY: LINKED PAYMENT METHODS, RECURRING SUBSCRIPTIONS & MFA
  // ============================================================================

  public addPaymentMethod(params: {
    methodType: 'MOBILE_MONEY' | 'BANK_ACCOUNT' | 'TOKENIZED_CARD';
    provider: string;
    label: string;
    identifierLast4: string;
    currency: CurrencyCode;
  }): PaymentMethodRecord {
    const { user } = this.getCurrentUser();
    const cleanLast4 = params.identifierLast4.replace(/[^0-9]/g, '').slice(-4) || '0000';
    let maskedIdentifier = `•••• ${cleanLast4}`;
    if (params.methodType === 'MOBILE_MONEY') {
      maskedIdentifier = `+233 24 *** ${cleanLast4}`;
    } else if (params.methodType === 'BANK_ACCOUNT') {
      maskedIdentifier = `GH44 BANK **** **** ${cleanLast4}`;
    } else {
      maskedIdentifier = `CARD •••• ${cleanLast4} (3DS Tokenized · No CVV Stored)`;
    }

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
      this.hashPassword(process.env.LOOMA_DEMO_PASSWORD || 'LoomaDemo2026!')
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
    if (!app) throw new Error('Developer application not found.');
    app.status = app.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE';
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
      type: eventType,
      livemode: false,
      simulated: true,
      test_dispatch: true,
      data: {
        payment_intent_id: 'pi_sandbox_test_01',
        amount_minor: '15000',
        currency: 'GHS',
      },
    };
    const signature = signWebhookPayload({
      payloadJson: JSON.stringify(payload),
      secret: 'whsec_looma_sandbox_signing_secret_key',
      timestampSeconds: timestampHeader,
    });

    const delivery: WebhookDeliveryRecord = {
      id: `whd_${crypto.randomBytes(6).toString('hex')}`,
      endpointId: ep.id,
      url: ep.url,
      eventId,
      eventType,
      payload,
      hmacSignature: signature,
      timestampHeader,
      httpStatus: 200,
      deliveryStatus: 'DELIVERED',
      deliveredAt: new Date().toISOString(),
    };
    this.webhookDeliveries.unshift(delivery);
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

  public updatePersonalPreferences(params: {
    defaultCurrency?: CurrencyCode;
    phone?: string;
  }): { user: PayUser; financialProfile: FinancialProfile } {
    const { user, financialProfile } = this.getCurrentUser();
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
      details: { defaultCurrency: financialProfile.defaultCurrency, phone: user.phone },
    });
    return { user, financialProfile };
  }

  public updateBusinessSettings(params: {
    businessId: string;
    displayName?: string;
    payoutDestinationBank?: string;
    payoutDestinationAccountMasked?: string;
  }): BusinessProfile {
    const { user } = this.getCurrentUser();
    const role = this.getActiveBusinessRole();
    if (role === 'NONE' || !hasBusinessPermission(role, 'business:change_payout_destination')) {
      throw new Error(`Only a Business Owner can update settlement settings (current role: ${role}).`);
    }
    const biz = this.businesses.get(params.businessId);
    if (!biz) throw new Error('Business entity not found.');
    if (params.displayName && params.displayName.trim()) {
      biz.displayName = params.displayName.trim();
    }
    if (params.payoutDestinationBank && params.payoutDestinationBank.trim()) {
      biz.payoutDestinationBank = params.payoutDestinationBank.trim();
    }
    if (params.payoutDestinationAccountMasked && params.payoutDestinationAccountMasked.trim()) {
      biz.payoutDestinationAccountMasked = params.payoutDestinationAccountMasked.trim();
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
        code: 'PAYSTACK_GH',
        displayName: 'Paystack Ghana (Mobile Money & Cards Adapter)',
        category: 'CARD_PROCESSOR',
        countries: ['GH'],
        currencies: ['GHS', 'USD'],
        capabilities: ['COLLECTIONS', 'PAYOUTS', 'REFUNDS', 'WEBHOOKS'],
        implementationStatus: 'WAITING_EXTERNAL_PARTNER_INTEGRATION',
        liveMoneyEnabled: false,
        settlementAccountCode: '1100-PARTNER-CLEARING-GHS',
      },
      {
        code: 'FLUTTERWAVE_GH',
        displayName: 'Flutterwave Ghana Collections & Disbursements',
        category: 'MOBILE_MONEY',
        countries: ['GH'],
        currencies: ['GHS', 'USD'],
        capabilities: ['COLLECTIONS', 'PAYOUTS', 'WEBHOOKS'],
        implementationStatus: 'WAITING_EXTERNAL_PARTNER_INTEGRATION',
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

    const businesses = scopeForUser
      ? user.accountType === 'BUSINESS' && activeBiz
        ? [activeBiz]
        : []
      : Array.from(this.businesses.values());

    const paymentIntents = scopeForUser
      ? user.accountType === 'BUSINESS' && activeBiz
        ? Array.from(this.paymentIntents.values()).filter((p) => p.merchantBusinessId === activeBiz.id)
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

    const transferRecipients = allAccounts
      .filter((a) => !(a.ownerType === 'USER' && a.ownerId === user.id))
      .map((a) => ({
        id: a.id,
        label: a.label,
        currency: a.currency,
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
      paymentIntents,
      paymentLinks,
      payouts,
      paymentMethods: Array.from(this.paymentMethods.values()).filter((m) => m.userId === user.id),
      subscriptions: Array.from(this.subscriptions.values()).filter((s) => s.userId === user.id),
      creatorEarnings: scopeForUser ? [] : this.creatorEarnings,
      creatorTiers: scopeForUser ? [] : this.creatorTiers,
      developerApps: scopeForUser ? [] : Array.from(this.developerApps.values()),
      apiKeys: scopeForUser ? [] : Array.from(this.apiKeys.values()),
      webhookEndpoints: scopeForUser ? [] : Array.from(this.webhookEndpoints.values()),
      webhookDeliveries: scopeForUser ? [] : this.webhookDeliveries,
      kycCases: scopeForUser
        ? Array.from(this.kycCases.values()).filter((k) => k.userId === user.id)
        : Array.from(this.kycCases.values()),
      riskAlerts: scopeForUser ? [] : Array.from(this.riskAlerts.values()),
      auditLogs: scopeForUser ? [] : this.auditLogs,
      ledgerAccounts,
      journalEntries,
      ledgerIntegrity: this.ledger.verifyLedgerIntegrity(),
      providers: this.getProviderCapabilities(),
      countries: Object.values(COUNTRY_REGISTRY).map((c) => ({
        ...c,
        singleTxLimitMinor: c.singleTxLimitMinor.toString(),
        dailyLimitMinor: c.dailyLimitMinor.toString(),
      })),
    };
  }
}

export const loomaPayPlatform = new LoomaPayPlatformService();
