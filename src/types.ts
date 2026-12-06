// LOOMA PAY — Shared Frontend API & Snapshot Types

export type ProjectAppId = 'core-pay' | 'developer-portal' | 'admin-console';
export type WorkspaceId = 'personal' | 'business' | 'developers' | 'admin';

export type AccountCategory = 'PERSONAL' | 'BUSINESS';
export type CheckoutPaymentRail = 'MTN_MOMO_GH' | 'TELECEL_CASH_GH' | 'CARD_3DS' | 'LOOMA_WALLET';
export type CheckoutCustomerField =
  | 'FULL_NAME'
  | 'EMAIL'
  | 'PHONE'
  | 'DELIVERY_ADDRESS'
  | 'BILLING_ADDRESS'
  | 'COMPANY_TAX_ID'
  | 'ORDER_NOTE';
export type MobileCheckoutLayout = '3in1' | '2in1';
export type CheckoutSource = 'looma_commerce' | 'external_checkout';
export type CustomerIdentityModel = 'looma_account' | 'guest_checkout';

export interface CheckoutAddress {
  name?: string;
  phone?: string;
  address: string;
  city: string;
  state?: string;
  postalCode?: string;
  country: string;
  countryCode?: string;
}

export interface CustomerIdentityRecord {
  model: CustomerIdentityModel;
  loomaUserId: string | null;
  customerId: string | null;
  businessProfileId: string | null;
}
export type OAuthConnectScope =
  | 'account:read'
  | 'payments:write'
  | 'payments:read'
  | 'refunds:write'
  | 'payouts:read'
  | 'webhooks:write';

export interface OAuthConnectClient {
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

export interface OAuthConnectConnection {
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

export interface PlatformSnapshot {
  user: {
    id: string;
    loomaAuthId: string;
    email: string;
    fullName: string;
    phone: string;
    countryCode: string;
    accountType: AccountCategory;
    mfaEnabled: boolean;
    passkeyRegistered: boolean;
    socialVerifiedBadge: boolean;
    adminRole: string;
    status: string;
    createdAt: string;
  };
  users: {
    id: string;
    loomaAuthId: string;
    email: string;
    fullName: string;
    phone: string;
    countryCode: string;
    accountType: AccountCategory;
    mfaEnabled: boolean;
    passkeyRegistered: boolean;
    socialVerifiedBadge: boolean;
    adminRole: string;
    status: string;
    createdAt: string;
  }[];
  transferRecipients?: {
    id: string;
    label: string;
    displayName: string;
    email: string;
    recipientType: 'PERSONAL' | 'BUSINESS';
    currency: 'GHS' | 'USD' | 'EUR' | 'GBP';
  }[];
  activeBusinessRole: 'OWNER' | 'ADMIN' | 'FINANCE_STAFF' | 'VIEWER' | 'NONE';
  activePermissions: {
    canAccessBusiness: boolean;
    canInitiatePayout: boolean;
    canApprovePayout: boolean;
    canIssueRefund: boolean;
    canManageTeam: boolean;
    canChangePayoutDestination: boolean;
    canAccessAdmin: boolean;
    canReviewKyc: boolean;
    canReconcileSettlement: boolean;
    canManageRiskCases: boolean;
  };
  financialProfile: {
    id: string;
    userId: string;
    kycTier: string;
    kycStatus: string;
    riskRating: string;
    pepStatus: boolean;
    sanctionsClear: boolean;
    defaultCurrency: string;
    jurisdiction: string;
    updatedAt: string;
  };
  accounts: {
    id: string;
    ownerType: 'USER' | 'BUSINESS' | 'CREATOR' | 'PLATFORM';
    ownerId: string;
    accountType: string;
    currency: 'GHS' | 'USD' | 'EUR' | 'GBP';
    status: string;
    jurisdiction: string;
    complianceStatus: string;
    label: string;
    ledgerAccountId: string;
    defaultCheckoutId?: string;
    singleTxLimitMinor: string;
    dailyLimitMinor: string;
    createdAt: string;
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
  }[];
  transactions: {
    id: string;
    reference: string;
    idempotencyKey: string;
    transactionType: string;
    status: string;
    currency: string;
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
    authorizationStatus: string;
    ledgerPostingStatus: string;
    settlementStatus: string;
    reconciliationStatus: string;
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
  }[];
  businesses: {
    id: string;
    ownerUserId?: string;
    legalEntityName: string;
    registrationNumber: string;
    tin: string;
    displayName: string;
    industry?: string;
    annualRevenue?: string;
    employeeCount?: string;
    websiteUrl?: string;
    socialLinks?: {
      platform: 'Facebook' | 'Instagram' | 'LinkedIn' | 'TikTok' | 'X';
      url: string;
    }[];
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
    defaultCurrency: string;
    kybStatus: string;
    status: string;
    dualApprovalThresholdMinor: string;
    payoutDestinationVerified: boolean;
    payoutDestinationBank: string;
    payoutDestinationAccountMasked: string;
    connectMerchantId?: string;
    members: {
      id: string;
      userId: string;
      fullName: string;
      email: string;
      role: string;
      status: string;
    }[];
    createdAt: string;
  }[];
  orders: {
    id: string;
    merchantBusinessId: string;
    orderReference: string;
    currency: string;
    subtotalMinor: string;
    taxMinor: string;
    discountMinor: string;
    feeMinor: string;
    totalMinor: string;
    formattedTotal: string;
    lineItems: {
      id: string;
      name: string;
      quantity: number;
      unitPriceMinor: string;
      lineTotalMinor: string;
      sku?: string;
    }[];
    description: string;
    customerName?: string;
    customerEmail?: string;
    status: 'OPEN' | 'PAID' | 'CANCELLED';
    createdAt: string;
  }[];
  carts: {
    id: string;
    merchantBusinessId: string;
    label: string;
    currency: string;
    subtotalMinor: string;
    taxMinor: string;
    taxRateBps: number;
    discountMinor: string;
    feeMinor: string;
    totalMinor: string;
    formattedTotal: string;
    lineItems: {
      id: string;
      name: string;
      quantity: number;
      unitPriceMinor: string;
      lineTotalMinor: string;
      sku?: string;
    }[];
    customerName?: string;
    customerEmail?: string;
    status: 'ACTIVE' | 'CHECKED_OUT';
    createdAt: string;
  }[];
  paymentIntents: {
    id: string;
    ownerType: 'BUSINESS' | 'PERSONAL';
    ownerId: string;
    merchantBusinessId: string;
    merchantName: string;
    merchantAccountId: string;
    accountLabel?: string;
    checkoutMode: 'FIXED_AMOUNT' | 'CUSTOMER_ENTERS_AMOUNT';
    pricingSource: 'MERCHANT_FIXED' | 'ORDER' | 'CART' | 'CUSTOMER_ENTERED';
    orderId?: string;
    cartId?: string;
    productId?: string;
    orderReference: string;
    transactionReference: string;
    linkedInvoiceNumber?: string;
    generatedInvoiceNumber?: string;
    currency: string;
    amountMinor: string | null;
    formattedAmount: string;
    minAmountMinor?: string;
    maxAmountMinor?: string;
    subtotalMinor?: string;
    taxMinor?: string;
    discountMinor?: string;
    shippingMinor?: string;
    feeMinor?: string;
    lineItems?: {
      id: string;
      name: string;
      quantity: number;
      unitPriceMinor: string;
      lineTotalMinor: string;
      unitAmountMinor?: string;
      totalAmountMinor?: string;
      productId?: string;
      sku?: string;
    }[];
    description: string;
    status: string;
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
    checkoutSource?: CheckoutSource;
    skipCustomerForm?: boolean;
    checkoutCustomerFields?: CheckoutCustomerField[];
    customerIdentity?: CustomerIdentityRecord;
    selectedProvider?: string;
    paymentMethod?: string;
    transactionId?: string;
    paidAt?: string;
    successUrl?: string;
    cancelUrl?: string;
    isSimulated: boolean;
    expiresAt: string;
    createdAt: string;
  }[];
  paymentLinks: {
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
    currency: string;
    amountMinor: string;
    formattedAmount: string;
    urlSlug: string;
    active: boolean;
    collectionsCount: number;
    createdAt: string;
  }[];
  payouts: {
    id: string;
    businessId?: string;
    creatorId?: string;
    sourceAccountId: string;
    transactionId?: string;
    destinationType: string;
    destinationProvider: string;
    destinationAccountMasked: string;
    destinationName: string;
    currency: string;
    amountMinor: string;
    feeMinor: string;
    formattedAmount: string;
    requiresDualApproval: boolean;
    approvalStatus: string;
    initiatedBy: string;
    approvedBy?: string;
    status: string;
    isSimulated: boolean;
    createdAt: string;
  }[];
  paymentMethods: {
    id: string;
    userId: string;
    methodType: 'MOBILE_MONEY' | 'BANK_ACCOUNT' | 'TOKENIZED_CARD';
    provider: string;
    label: string;
    maskedIdentifier: string;
    currency: string;
    isDefault: boolean;
    verified: boolean;
    createdAt: string;
  }[];
  subscriptions: {
    id: string;
    userId: string;
    merchantName: string;
    planName: string;
    currency: string;
    amountMinor: string;
    formattedAmount: string;
    interval: 'MONTHLY' | 'ANNUAL';
    status: 'ACTIVE' | 'PAUSED' | 'CANCELLED';
    nextBillingDate: string;
    sourceAccountId: string;
    lastChargedAt?: string;
  }[];
  creatorEarnings: {
    id: string;
    creatorUserId: string;
    sourceType: string;
    supporterName: string;
    currency: string;
    grossMinor: string;
    platformShareMinor: string;
    netCreatorMinor: string;
    formattedGross: string;
    formattedNet: string;
    transactionId: string;
    message?: string;
    isSimulated: boolean;
    createdAt: string;
  }[];
  creatorTiers: {
    id: string;
    creatorUserId: string;
    name: string;
    currency: string;
    priceMinor: string;
    formattedPrice: string;
    activeSubscribers: number;
    monthlyRecurringMinor: string;
    formattedMrr: string;
  }[];
  developerApps: {
    id: string;
    ownerUserId: string;
    businessId: string;
    name: string;
    environment: string;
    description: string;
    status: string;
    createdAt: string;
  }[];
  apiKeys: {
    id: string;
    appId: string;
    appName: string;
    businessId?: string;
    label?: string;
    keyPrefix: string;
    maskedKey: string;
    publishableKey?: string;
    secretKeyMasked?: string;
    encryptedKeyMasked?: string;
    scopes: string[];
    environment: string;
    status: string;
    createdAt: string;
    rotatedAt?: string;
  }[];
  products: {
    id: string;
    merchantBusinessId: string;
    name: string;
    description: string;
    billingType: 'RECURRING' | 'ONE_TIME';
    billingInterval?: 'WEEKLY' | 'MONTHLY' | 'ANNUAL';
    currency: string;
    unitAmountMinor: string;
    formattedPrice: string;
    active: boolean;
    createdAt: string;
    updatedAt: string;
  }[];
  webhookEndpoints: {
    id: string;
    appId: string;
    businessId?: string;
    url: string;
    signingSecretMasked: string;
    subscribedEvents: string[];
    status: string;
    createdAt: string;
  }[];
  webhookDeliveries: {
    id: string;
    endpointId: string;
    url: string;
    eventId: string;
    eventType: string;
    payload: Record<string, unknown>;
    hmacSignature: string;
    timestampHeader: number;
    httpStatus: number;
    deliveryStatus: string;
    deliveredAt: string;
  }[];
  kycCases: {
    id: string;
    userId: string;
    userFullName: string;
    userEmail: string;
    requestedTier: string;
    status: string;
    idDocumentType: string;
    idDocumentNumberMasked: string;
    tinNumber?: string;
    socialBadgePresent: boolean;
    reviewerNotes?: string;
    submittedAt: string;
    decidedAt?: string;
  }[];
  kybCases: {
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
    status: string;
    reviewerNotes?: string;
    submittedAt: string;
    decidedAt?: string;
  }[];
  riskAlerts: {
    id: string;
    subjectType: string;
    subjectId: string;
    subjectLabel: string;
    ruleCode: string;
    severity: string;
    status: string;
    summary: string;
    createdAt: string;
  }[];
  auditLogs: {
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
  }[];
  ledgerAccounts: {
    id: string;
    code: string;
    name: string;
    accountClass: string;
    normalBalance: string;
    currency: string;
    financialAccountId?: string;
    isSystemAccount: boolean;
    status: string;
    totalDebitsMinor: string;
    totalCreditsMinor: string;
    postedBalanceMinor: string;
    availableBalanceMinor: string;
    formattedPosted: string;
    formattedDebits: string;
    formattedCredits: string;
  }[];
  journalEntries: {
    id: string;
    entryNumber: string;
    transactionId: string;
    accountingPeriodCode: string;
    currency: string;
    totalDebitMinor: string;
    totalCreditMinor: string;
    formattedTotal: string;
    description: string;
    isReversal: boolean;
    reversesEntryId?: string;
    immutableHash: string;
    postedAt: string;
    lines: {
      id: string;
      ledgerAccountId: string;
      accountCode: string;
      accountName: string;
      direction: 'DEBIT' | 'CREDIT';
      currency: string;
      amountMinor: string;
      formattedAmount: string;
      lineMemo: string;
    }[];
  }[];
  ledgerIntegrity: {
    valid: boolean;
    totalEntriesChecked: number;
    currenciesVerified: Record<string, { totalDebits: string; totalCredits: string; balanced: boolean }>;
    errors: string[];
  };
  providers: {
    code: string;
    displayName: string;
    category: string;
    countries: string[];
    currencies: string[];
    capabilities: string[];
    implementationStatus: string;
    liveMoneyEnabled: boolean;
    settlementAccountCode: string;
  }[];
  countries: {
    countryCode: string;
    countryName: string;
    launchStatus: string;
    supportedCurrencies: string[];
    defaultCurrency: string;
    permittedProducts: string[];
    availablePaymentMethods: string[];
    kycRequirements: string[];
    singleTxLimitMinor: string;
    dailyLimitMinor: string;
    operatingEntity: string;
    regulatoryConfiguration: string;
    supportedPayoutDestinations: string[];
  }[];
  oauthClients?: OAuthConnectClient[];
  oauthConnections?: OAuthConnectConnection[];
}

export interface LedgerReconciliationSummary {
  matched: boolean;
  checkedAt: string;
  source: string;
  snapshotAccountCount: number;
  relationalAccountCount: number;
  snapshotEntryCount: number;
  relationalEntryCount: number;
  snapshotLineCount: number;
  relationalLineCount: number;
  allCurrenciesBalanced: boolean;
  currencyTotals: Record<
    string,
    {
      currency: string;
      totalDebitsMinor: string;
      totalCreditsMinor: string;
      balanced: boolean;
      entryCount: number;
      lineCount: number;
    }
  >;
  discrepancies: {
    scope: string;
    id: string;
    reason: string;
  }[];
}

export interface AdminRelationalLedgerData {
  source: 'postgres_relational' | 'memory';
  verifiedAt: string;
  ledgerAccounts: PlatformSnapshot['ledgerAccounts'];
  journalEntries: PlatformSnapshot['journalEntries'];
  ledgerIntegrity: PlatformSnapshot['ledgerIntegrity'] & {
    totalAccountsChecked?: number;
    totalLinesChecked?: number;
  };
  currencyTotals: LedgerReconciliationSummary['currencyTotals'];
  reconciliation: LedgerReconciliationSummary;
}
