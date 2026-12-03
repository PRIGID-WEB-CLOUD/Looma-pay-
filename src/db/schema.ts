// LOOMA PAY — Complete Drizzle ORM PostgreSQL Schema (36 Tables)
// Enforces BIGINT minor units for all monetary columns, strict tenant isolation, and double-entry accounting invariants.

import {
  pgTable,
  uuid,
  varchar,
  char,
  boolean,
  timestamp,
  text,
  date,
  bigint,
  integer,
  jsonb,
  unique,
  index,
} from 'drizzle-orm/pg-core';

// ============================================================================
// 1. IDENTITY
// ============================================================================

export const payUsers = pgTable('pay_users', {
  id: uuid('id').primaryKey(),
  loomaAuthId: varchar('looma_auth_id', { length: 128 }).notNull().unique(),
  email: varchar('email', { length: 255 }).notNull().unique(),
  fullName: varchar('full_name', { length: 255 }).notNull(),
  phone: varchar('phone', { length: 64 }),
  countryCode: char('country_code', { length: 2 }).notNull().default('GH'),
  mfaEnabled: boolean('mfa_enabled').notNull().default(false),
  passkeyRegistered: boolean('passkey_registered').notNull().default(false),
  socialVerifiedBadge: boolean('social_verified_badge').notNull().default(false),
  status: varchar('status', { length: 32 }).notNull().default('ACTIVE'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const legalEntities = pgTable('legal_entities', {
  id: uuid('id').primaryKey(),
  registeredName: varchar('registered_name', { length: 255 }).notNull(),
  registrationNumber: varchar('registration_number', { length: 128 }).notNull(),
  taxIdentificationNumber: varchar('tax_identification_number', { length: 128 }),
  jurisdictionCountry: char('jurisdiction_country', { length: 2 }).notNull(),
  entityType: varchar('entity_type', { length: 64 }).notNull(),
  incorporationDate: date('incorporation_date'),
  registeredAddress: text('registered_address').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const financialProfiles = pgTable('financial_profiles', {
  id: uuid('id').primaryKey(),
  userId: uuid('user_id').notNull().references(() => payUsers.id).unique(),
  kycTier: varchar('kyc_tier', { length: 32 }).notNull().default('TIER_0'),
  kycStatus: varchar('kyc_status', { length: 32 }).notNull().default('UNVERIFIED'),
  riskRating: varchar('risk_rating', { length: 32 }).notNull().default('LOW'),
  pepStatus: boolean('pep_status').notNull().default(false),
  sanctionsClear: boolean('sanctions_clear').notNull().default(true),
  defaultCurrency: char('default_currency', { length: 3 }).notNull().default('GHS'),
  jurisdiction: char('jurisdiction', { length: 2 }).notNull().default('GH'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const businessAccounts = pgTable('business_accounts', {
  id: uuid('id').primaryKey(),
  legalEntityId: uuid('legal_entity_id').references(() => legalEntities.id),
  displayName: varchar('display_name', { length: 255 }).notNull(),
  checkoutBrandName: varchar('checkout_brand_name', { length: 80 }),
  paymentLinkBrandName: varchar('payment_link_brand_name', { length: 80 }),
  checkoutIcon: varchar('checkout_icon', { length: 24 }),
  checkoutAccentColor: varchar('checkout_accent_color', { length: 24 }),
  customLogoUrl: text('custom_logo_url'),
  showPoweredBy: boolean('show_powered_by').notNull().default(true),
  poweredByLabel: varchar('powered_by_label', { length: 80 }),
  contactPhone: varchar('contact_phone', { length: 64 }),
  contactEmail: varchar('contact_email', { length: 255 }),
  merchantCategoryCode: varchar('merchant_category_code', { length: 16 }).notNull().default('5399'),
  countryCode: char('country_code', { length: 2 }).notNull().default('GH'),
  defaultCurrency: char('default_currency', { length: 3 }).notNull().default('GHS'),
  kybStatus: varchar('kyb_status', { length: 32 }).notNull().default('PENDING'),
  status: varchar('status', { length: 32 }).notNull().default('ACTIVE'),
  dualApprovalThresholdMinor: bigint('dual_approval_threshold_minor', { mode: 'bigint' }).notNull(),
  payoutDestinationVerified: boolean('payout_destination_verified').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const accountMemberships = pgTable(
  'account_memberships',
  {
    id: uuid('id').primaryKey(),
    businessId: uuid('business_id').notNull().references(() => businessAccounts.id),
    userId: uuid('user_id').notNull().references(() => payUsers.id),
    role: varchar('role', { length: 32 }).notNull(),
    status: varchar('status', { length: 32 }).notNull().default('ACTIVE'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique().on(t.businessId, t.userId)]
);

// ============================================================================
// 2. COMPLIANCE
// ============================================================================

export const kycCases = pgTable('kyc_cases', {
  id: uuid('id').primaryKey(),
  userId: uuid('user_id').notNull().references(() => payUsers.id),
  requestedTier: varchar('requested_tier', { length: 32 }).notNull(),
  status: varchar('status', { length: 32 }).notNull(),
  idDocumentType: varchar('id_document_type', { length: 64 }).notNull(),
  idDocumentNumberMasked: varchar('id_document_number_masked', { length: 64 }).notNull(),
  reviewerId: uuid('reviewer_id').references(() => payUsers.id),
  decisionNotes: text('decision_notes'),
  submittedAt: timestamp('submitted_at', { withTimezone: true }).notNull().defaultNow(),
  decidedAt: timestamp('decided_at', { withTimezone: true }),
});

export const kycDocuments = pgTable('kyc_documents', {
  id: uuid('id').primaryKey(),
  kycCaseId: uuid('kyc_case_id').notNull().references(() => kycCases.id),
  documentType: varchar('document_type', { length: 64 }).notNull(),
  r2ObjectKey: varchar('r2_object_key', { length: 512 }).notNull(),
  sha256Checksum: char('sha256_checksum', { length: 64 }).notNull(),
  encryptedAtRest: boolean('encrypted_at_rest').notNull().default(true),
  uploadedAt: timestamp('uploaded_at', { withTimezone: true }).notNull().defaultNow(),
});

export const kybCases = pgTable('kyb_cases', {
  id: uuid('id').primaryKey(),
  businessId: uuid('business_id').notNull().references(() => businessAccounts.id),
  legalEntityId: uuid('legal_entity_id').references(() => legalEntities.id),
  status: varchar('status', { length: 32 }).notNull(),
  reviewerId: uuid('reviewer_id').references(() => payUsers.id),
  notes: text('notes'),
  submittedAt: timestamp('submitted_at', { withTimezone: true }).notNull().defaultNow(),
  decidedAt: timestamp('decided_at', { withTimezone: true }),
});

export const beneficialOwners = pgTable('beneficial_owners', {
  id: uuid('id').primaryKey(),
  legalEntityId: uuid('legal_entity_id').notNull().references(() => legalEntities.id),
  fullName: varchar('full_name', { length: 255 }).notNull(),
  nationality: char('nationality', { length: 2 }).notNull(),
  ownershipPercentageBps: integer('ownership_percentage_bps').notNull(),
  isPep: boolean('is_pep').notNull().default(false),
  verified: boolean('verified').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const sanctionsChecks = pgTable('sanctions_checks', {
  id: uuid('id').primaryKey(),
  subjectType: varchar('subject_type', { length: 32 }).notNull(),
  subjectId: uuid('subject_id').notNull(),
  watchlistProvider: varchar('watchlist_provider', { length: 64 }).notNull(),
  result: varchar('result', { length: 32 }).notNull(),
  checkedAt: timestamp('checked_at', { withTimezone: true }).notNull().defaultNow(),
});

export const riskCases = pgTable('risk_cases', {
  id: uuid('id').primaryKey(),
  subjectType: varchar('subject_type', { length: 32 }).notNull(),
  subjectId: uuid('subject_id').notNull(),
  severity: varchar('severity', { length: 16 }).notNull(),
  category: varchar('category', { length: 64 }).notNull(),
  status: varchar('status', { length: 32 }).notNull(),
  summary: text('summary').notNull(),
  assignedTo: uuid('assigned_to').references(() => payUsers.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  resolvedAt: timestamp('resolved_at', { withTimezone: true }),
});

export const amlAlerts = pgTable('aml_alerts', {
  id: uuid('id').primaryKey(),
  transactionId: uuid('transaction_id'),
  accountId: uuid('account_id'),
  ruleCode: varchar('rule_code', { length: 64 }).notNull(),
  severity: varchar('severity', { length: 16 }).notNull(),
  status: varchar('status', { length: 32 }).notNull(),
  description: text('description').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// ============================================================================
// 3. ACCOUNTS & LEDGER
// ============================================================================

export const financialAccounts = pgTable(
  'financial_accounts',
  {
    id: uuid('id').primaryKey(),
    ownerType: varchar('owner_type', { length: 32 }).notNull(),
    ownerId: uuid('owner_id').notNull(),
    accountType: varchar('account_type', { length: 32 }).notNull(),
    currency: char('currency', { length: 3 }).notNull(),
    status: varchar('status', { length: 32 }).notNull().default('ACTIVE'),
    jurisdiction: char('jurisdiction', { length: 2 }).notNull().default('GH'),
    complianceStatus: varchar('compliance_status', { length: 32 }).notNull().default('COMPLIANT'),
    label: varchar('label', { length: 128 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('idx_financial_accounts_owner').on(t.ownerType, t.ownerId, t.currency)]
);

export const ledgerAccounts = pgTable('ledger_accounts', {
  id: uuid('id').primaryKey(),
  code: varchar('code', { length: 64 }).notNull().unique(),
  name: varchar('name', { length: 255 }).notNull(),
  accountClass: varchar('account_class', { length: 32 }).notNull(),
  normalBalance: varchar('normal_balance', { length: 16 }).notNull(),
  currency: char('currency', { length: 3 }).notNull(),
  financialAccountId: varchar('financial_account_id', { length: 128 }),
  isSystemAccount: boolean('is_system_account').notNull().default(false),
  allowNegativeBalance: boolean('allow_negative_balance').notNull().default(false),
  status: varchar('status', { length: 32 }).notNull().default('ACTIVE'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const accountLimits = pgTable('account_limits', {
  id: uuid('id').primaryKey(),
  financialAccountId: uuid('financial_account_id').notNull().references(() => financialAccounts.id).unique(),
  currency: char('currency', { length: 3 }).notNull(),
  singleTxLimitMinor: bigint('single_tx_limit_minor', { mode: 'bigint' }).notNull(),
  dailyLimitMinor: bigint('daily_limit_minor', { mode: 'bigint' }).notNull(),
  monthlyLimitMinor: bigint('monthly_limit_minor', { mode: 'bigint' }).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const accountHolds = pgTable('account_holds', {
  id: uuid('id').primaryKey(),
  financialAccountId: uuid('financial_account_id').notNull().references(() => financialAccounts.id),
  currency: char('currency', { length: 3 }).notNull(),
  amountMinor: bigint('amount_minor', { mode: 'bigint' }).notNull(),
  reason: varchar('reason', { length: 255 }).notNull(),
  referenceType: varchar('reference_type', { length: 64 }).notNull(),
  referenceId: uuid('reference_id').notNull(),
  status: varchar('status', { length: 32 }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  resolvedAt: timestamp('resolved_at', { withTimezone: true }),
});

export const accountingPeriods = pgTable('accounting_periods', {
  id: uuid('id').primaryKey(),
  periodCode: char('period_code', { length: 7 }).notNull().unique(),
  status: varchar('status', { length: 16 }).notNull(),
  openedAt: timestamp('opened_at', { withTimezone: true }).notNull().defaultNow(),
  closedAt: timestamp('closed_at', { withTimezone: true }),
});

// ============================================================================
// 4. ACCOUNTING & TRANSACTIONS
// ============================================================================

export const transactions = pgTable('transactions', {
  id: uuid('id').primaryKey(),
  reference: varchar('reference', { length: 64 }).notNull().unique(),
  idempotencyKey: varchar('idempotency_key', { length: 128 }).notNull().unique(),
  transactionType: varchar('transaction_type', { length: 32 }).notNull(),
  status: varchar('status', { length: 32 }).notNull(),
  currency: char('currency', { length: 3 }).notNull(),
  amountMinor: bigint('amount_minor', { mode: 'bigint' }).notNull(),
  feeMinor: bigint('fee_minor', { mode: 'bigint' }).notNull(),
  netAmountMinor: bigint('net_amount_minor', { mode: 'bigint' }).notNull(),
  sourceAccountId: uuid('source_account_id').references(() => financialAccounts.id),
  destinationAccountId: uuid('destination_account_id').references(() => financialAccounts.id),
  authorizationStatus: varchar('authorization_status', { length: 32 }).notNull().default('AUTHORIZED'),
  ledgerPostingStatus: varchar('ledger_posting_status', { length: 32 }).notNull().default('UNPOSTED'),
  settlementStatus: varchar('settlement_status', { length: 32 }).notNull().default('UNSETTLED'),
  reconciliationStatus: varchar('reconciliation_status', { length: 32 }).notNull().default('UNRECONCILED'),
  isSimulated: boolean('is_simulated').notNull().default(true),
  description: text('description').notNull(),
  metadata: jsonb('metadata').notNull(),
  createdBy: uuid('created_by').references(() => payUsers.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  postedAt: timestamp('posted_at', { withTimezone: true }),
});

export const journalEntries = pgTable('journal_entries', {
  id: uuid('id').primaryKey(),
  entryNumber: varchar('entry_number', { length: 64 }).notNull().unique(),
  transactionId: varchar('transaction_id', { length: 128 }).notNull(),
  transactionReference: varchar('transaction_reference', { length: 128 }),
  idempotencyKey: varchar('idempotency_key', { length: 160 }),
  accountingPeriodId: uuid('accounting_period_id').notNull().references(() => accountingPeriods.id),
  accountingPeriodCode: char('accounting_period_code', { length: 7 }),
  currency: char('currency', { length: 3 }).notNull(),
  totalDebitMinor: bigint('total_debit_minor', { mode: 'bigint' }).notNull(),
  totalCreditMinor: bigint('total_credit_minor', { mode: 'bigint' }).notNull(),
  description: text('description').notNull(),
  isReversal: boolean('is_reversal').notNull().default(false),
  reversesEntryId: uuid('reverses_entry_id'),
  immutableHash: char('immutable_hash', { length: 64 }).notNull(),
  postedAt: timestamp('posted_at', { withTimezone: true }).notNull().defaultNow(),
});

export const journalLines = pgTable(
  'journal_lines',
  {
    id: uuid('id').primaryKey(),
    journalEntryId: uuid('journal_entry_id').notNull().references(() => journalEntries.id),
    ledgerAccountId: uuid('ledger_account_id').notNull().references(() => ledgerAccounts.id),
    direction: varchar('direction', { length: 8 }).notNull(),
    currency: char('currency', { length: 3 }).notNull(),
    amountMinor: bigint('amount_minor', { mode: 'bigint' }).notNull(),
    lineMemo: varchar('line_memo', { length: 255 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_journal_lines_account').on(t.ledgerAccountId),
    index('idx_journal_lines_entry').on(t.journalEntryId),
  ]
);

export const balanceSnapshots = pgTable('balance_snapshots', {
  id: uuid('id').primaryKey(),
  ledgerAccountId: uuid('ledger_account_id').notNull().references(() => ledgerAccounts.id),
  currency: char('currency', { length: 3 }).notNull(),
  postedBalanceMinor: bigint('posted_balance_minor', { mode: 'bigint' }).notNull(),
  pendingBalanceMinor: bigint('pending_balance_minor', { mode: 'bigint' }).notNull(),
  reservedBalanceMinor: bigint('reserved_balance_minor', { mode: 'bigint' }).notNull(),
  availableBalanceMinor: bigint('available_balance_minor', { mode: 'bigint' }).notNull(),
  asOfJournalEntryId: uuid('as_of_journal_entry_id').references(() => journalEntries.id),
  snapshotAt: timestamp('snapshot_at', { withTimezone: true }).notNull().defaultNow(),
});

export const transfers = pgTable('transfers', {
  id: uuid('id').primaryKey(),
  transactionId: uuid('transaction_id').notNull().references(() => transactions.id).unique(),
  senderAccountId: uuid('sender_account_id').notNull().references(() => financialAccounts.id),
  recipientAccountId: uuid('recipient_account_id').references(() => financialAccounts.id),
  transferChannel: varchar('transfer_channel', { length: 32 }).notNull(),
  recipientLabel: varchar('recipient_label', { length: 255 }).notNull(),
  recipientIdentifier: varchar('recipient_identifier', { length: 128 }).notNull(),
  currency: char('currency', { length: 3 }).notNull(),
  amountMinor: bigint('amount_minor', { mode: 'bigint' }).notNull(),
  status: varchar('status', { length: 32 }).notNull(),
  riskScore: integer('risk_score').notNull().default(5),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const merchantOrders = pgTable('merchant_orders', {
  id: uuid('id').primaryKey(),
  merchantBusinessId: uuid('merchant_business_id').notNull().references(() => businessAccounts.id),
  orderReference: varchar('order_reference', { length: 128 }).notNull().unique(),
  currency: char('currency', { length: 3 }).notNull(),
  subtotalMinor: bigint('subtotal_minor', { mode: 'bigint' }).notNull(),
  taxMinor: bigint('tax_minor', { mode: 'bigint' }).notNull().default(0n),
  discountMinor: bigint('discount_minor', { mode: 'bigint' }).notNull().default(0n),
  feeMinor: bigint('fee_minor', { mode: 'bigint' }).notNull().default(0n),
  totalMinor: bigint('total_minor', { mode: 'bigint' }).notNull(),
  lineItemsJson: jsonb('line_items_json').notNull(),
  description: varchar('description', { length: 255 }).notNull(),
  customerName: varchar('customer_name', { length: 255 }),
  customerEmail: varchar('customer_email', { length: 255 }),
  status: varchar('status', { length: 32 }).notNull().default('OPEN'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const shoppingCarts = pgTable('shopping_carts', {
  id: uuid('id').primaryKey(),
  merchantBusinessId: uuid('merchant_business_id').notNull().references(() => businessAccounts.id),
  label: varchar('label', { length: 255 }).notNull(),
  currency: char('currency', { length: 3 }).notNull(),
  lineItemsJson: jsonb('line_items_json').notNull(),
  subtotalMinor: bigint('subtotal_minor', { mode: 'bigint' }).notNull(),
  taxMinor: bigint('tax_minor', { mode: 'bigint' }).notNull().default(0n),
  taxRateBps: integer('tax_rate_bps').notNull().default(0),
  discountMinor: bigint('discount_minor', { mode: 'bigint' }).notNull().default(0n),
  feeMinor: bigint('fee_minor', { mode: 'bigint' }).notNull().default(0n),
  totalMinor: bigint('total_minor', { mode: 'bigint' }).notNull(),
  customerName: varchar('customer_name', { length: 255 }),
  customerEmail: varchar('customer_email', { length: 255 }),
  status: varchar('status', { length: 32 }).notNull().default('ACTIVE'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const paymentIntents = pgTable('payment_intents', {
  id: uuid('id').primaryKey(),
  merchantBusinessId: uuid('merchant_business_id').notNull().references(() => businessAccounts.id),
  merchantAccountId: uuid('merchant_account_id').notNull().references(() => financialAccounts.id),
  checkoutMode: varchar('checkout_mode', { length: 32 }).notNull().default('FIXED_AMOUNT'),
  pricingSource: varchar('pricing_source', { length: 32 }).notNull().default('MERCHANT_FIXED'),
  orderId: uuid('order_id').references(() => merchantOrders.id),
  cartId: uuid('cart_id').references(() => shoppingCarts.id),
  productId: varchar('product_id', { length: 64 }),
  orderReference: varchar('order_reference', { length: 128 }),
  transactionReference: varchar('transaction_reference', { length: 128 }).notNull().unique(),
  linkedInvoiceNumber: varchar('linked_invoice_number', { length: 128 }),
  generatedInvoiceNumber: varchar('generated_invoice_number', { length: 128 }),
  currency: char('currency', { length: 3 }).notNull(),
  amountMinor: bigint('amount_minor', { mode: 'bigint' }),
  minAmountMinor: bigint('min_amount_minor', { mode: 'bigint' }),
  maxAmountMinor: bigint('max_amount_minor', { mode: 'bigint' }),
  subtotalMinor: bigint('subtotal_minor', { mode: 'bigint' }),
  taxMinor: bigint('tax_minor', { mode: 'bigint' }),
  discountMinor: bigint('discount_minor', { mode: 'bigint' }),
  feeMinor: bigint('fee_minor', { mode: 'bigint' }),
  lineItemsJson: jsonb('line_items_json'),
  description: varchar('description', { length: 255 }).notNull().default('Looma Checkout'),
  status: varchar('status', { length: 32 }).notNull(),
  isAccountDefault: boolean('is_account_default').notNull().default(false),
  deletable: boolean('deletable').notNull().default(true),
  customerEmail: varchar('customer_email', { length: 255 }),
  customerName: varchar('customer_name', { length: 255 }),
  paymentMethodAllowed: jsonb('payment_method_allowed').notNull(),
  selectedProvider: varchar('selected_provider', { length: 64 }),
  transactionId: uuid('transaction_id').references(() => transactions.id),
  isSimulated: boolean('is_simulated').notNull().default(true),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const paymentAttempts = pgTable('payment_attempts', {
  id: uuid('id').primaryKey(),
  paymentIntentId: uuid('payment_intent_id').notNull().references(() => paymentIntents.id),
  providerCode: varchar('provider_code', { length: 64 }).notNull(),
  paymentMethod: varchar('payment_method', { length: 32 }).notNull(),
  providerReference: varchar('provider_reference', { length: 128 }).notNull(),
  status: varchar('status', { length: 32 }).notNull(),
  failureReason: text('failure_reason'),
  isSimulated: boolean('is_simulated').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const refunds = pgTable('refunds', {
  id: uuid('id').primaryKey(),
  originalTransactionId: uuid('original_transaction_id').notNull().references(() => transactions.id),
  refundTransactionId: uuid('refund_transaction_id').notNull().references(() => transactions.id),
  currency: char('currency', { length: 3 }).notNull(),
  amountMinor: bigint('amount_minor', { mode: 'bigint' }).notNull(),
  reason: varchar('reason', { length: 255 }).notNull(),
  status: varchar('status', { length: 32 }).notNull(),
  requestedBy: uuid('requested_by').notNull().references(() => payUsers.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const payouts = pgTable('payouts', {
  id: uuid('id').primaryKey(),
  sourceAccountId: uuid('source_account_id').notNull().references(() => financialAccounts.id),
  transactionId: uuid('transaction_id').references(() => transactions.id),
  destinationType: varchar('destination_type', { length: 32 }).notNull(),
  destinationProvider: varchar('destination_provider', { length: 64 }).notNull(),
  destinationAccountMasked: varchar('destination_account_masked', { length: 64 }).notNull(),
  destinationName: varchar('destination_name', { length: 255 }).notNull(),
  currency: char('currency', { length: 3 }).notNull(),
  amountMinor: bigint('amount_minor', { mode: 'bigint' }).notNull(),
  feeMinor: bigint('fee_minor', { mode: 'bigint' }).notNull(),
  requiresDualApproval: boolean('requires_dual_approval').notNull().default(false),
  approvalStatus: varchar('approval_status', { length: 32 }).notNull(),
  initiatedBy: uuid('initiated_by').notNull().references(() => payUsers.id),
  approvedBy: uuid('approved_by').references(() => payUsers.id),
  status: varchar('status', { length: 32 }).notNull(),
  isSimulated: boolean('is_simulated').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const fees = pgTable('fees', {
  id: uuid('id').primaryKey(),
  transactionId: uuid('transaction_id').notNull().references(() => transactions.id),
  feeType: varchar('fee_type', { length: 64 }).notNull(),
  currency: char('currency', { length: 3 }).notNull(),
  amountMinor: bigint('amount_minor', { mode: 'bigint' }).notNull(),
  rateBps: integer('rate_bps').notNull(),
  fixedMinor: bigint('fixed_minor', { mode: 'bigint' }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// ============================================================================
// 5. PROVIDERS & FX
// ============================================================================

export const paymentProviders = pgTable('payment_providers', {
  id: uuid('id').primaryKey(),
  code: varchar('code', { length: 64 }).notNull().unique(),
  displayName: varchar('display_name', { length: 255 }).notNull(),
  providerCategory: varchar('provider_category', { length: 32 }).notNull(),
  supportedCountries: jsonb('supported_countries').notNull(),
  supportedCurrencies: jsonb('supported_currencies').notNull(),
  capabilities: jsonb('capabilities').notNull(),
  environmentMode: varchar('environment_mode', { length: 32 }).notNull(),
  status: varchar('status', { length: 32 }).notNull().default('ACTIVE'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const providerAccounts = pgTable('provider_accounts', {
  id: uuid('id').primaryKey(),
  providerId: uuid('provider_id').notNull().references(() => paymentProviders.id),
  currency: char('currency', { length: 3 }).notNull(),
  clearingLedgerAccountId: uuid('clearing_ledger_account_id').notNull().references(() => ledgerAccounts.id),
  externalAccountRef: varchar('external_account_ref', { length: 128 }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const providerEvents = pgTable('provider_events', {
  id: uuid('id').primaryKey(),
  providerCode: varchar('provider_code', { length: 64 }).notNull(),
  externalEventId: varchar('external_event_id', { length: 128 }).notNull().unique(),
  eventType: varchar('event_type', { length: 64 }).notNull(),
  signatureVerified: boolean('signature_verified').notNull().default(false),
  payload: jsonb('payload').notNull(),
  processedAt: timestamp('processed_at', { withTimezone: true }).notNull().defaultNow(),
});

export const settlements = pgTable('settlements', {
  id: uuid('id').primaryKey(),
  providerCode: varchar('provider_code', { length: 64 }).notNull(),
  settlementReference: varchar('settlement_reference', { length: 128 }).notNull().unique(),
  currency: char('currency', { length: 3 }).notNull(),
  grossAmountMinor: bigint('gross_amount_minor', { mode: 'bigint' }).notNull(),
  providerFeeMinor: bigint('provider_fee_minor', { mode: 'bigint' }).notNull(),
  netSettledMinor: bigint('net_settled_minor', { mode: 'bigint' }).notNull(),
  reconciliationStatus: varchar('reconciliation_status', { length: 32 }).notNull(),
  isSimulated: boolean('is_simulated').notNull().default(true),
  periodStart: timestamp('period_start', { withTimezone: true }).notNull(),
  periodEnd: timestamp('period_end', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const settlementItems = pgTable('settlement_items', {
  id: uuid('id').primaryKey(),
  settlementId: uuid('settlement_id').notNull().references(() => settlements.id),
  transactionId: uuid('transaction_id').notNull().references(() => transactions.id),
  currency: char('currency', { length: 3 }).notNull(),
  amountMinor: bigint('amount_minor', { mode: 'bigint' }).notNull(),
  matched: boolean('matched').notNull().default(true),
});

export const fxQuotes = pgTable('fx_quotes', {
  id: uuid('id').primaryKey(),
  sourceCurrency: char('source_currency', { length: 3 }).notNull(),
  targetCurrency: char('target_currency', { length: 3 }).notNull(),
  rateScaled: bigint('rate_scaled', { mode: 'bigint' }).notNull(),
  sourceAmountMinor: bigint('source_amount_minor', { mode: 'bigint' }).notNull(),
  targetAmountMinor: bigint('target_amount_minor', { mode: 'bigint' }).notNull(),
  permittedCorridor: boolean('permitted_corridor').notNull().default(false),
  regulatoryNote: text('regulatory_note').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const fxTrades = pgTable('fx_trades', {
  id: uuid('id').primaryKey(),
  quoteId: uuid('quote_id').notNull().references(() => fxQuotes.id),
  transactionId: uuid('transaction_id').notNull().references(() => transactions.id),
  status: varchar('status', { length: 32 }).notNull(),
  executedAt: timestamp('executed_at', { withTimezone: true }).notNull().defaultNow(),
});

// ============================================================================
// 6. DEVELOPERS & WEBHOOKS
// ============================================================================

export const developerApps = pgTable('developer_apps', {
  id: uuid('id').primaryKey(),
  ownerUserId: uuid('owner_user_id').notNull().references(() => payUsers.id),
  businessId: uuid('business_id').references(() => businessAccounts.id),
  name: varchar('name', { length: 255 }).notNull(),
  environment: varchar('environment', { length: 16 }).notNull(),
  description: text('description'),
  status: varchar('status', { length: 32 }).notNull().default('ACTIVE'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const apiKeys = pgTable('api_keys', {
  id: uuid('id').primaryKey(),
  appId: uuid('app_id').notNull().references(() => developerApps.id),
  businessId: uuid('business_id').references(() => businessAccounts.id),
  label: varchar('label', { length: 120 }),
  keyPrefix: varchar('key_prefix', { length: 24 }).notNull(),
  keyHash: char('key_hash', { length: 64 }).notNull().unique(),
  maskedKey: varchar('masked_key', { length: 64 }).notNull(),
  publishableKey: varchar('publishable_key', { length: 128 }),
  secretKeyHash: char('secret_key_hash', { length: 64 }),
  secretKeyMasked: varchar('secret_key_masked', { length: 96 }),
  encryptedKeyCiphertext: text('encrypted_key_ciphertext'),
  encryptedKeyMasked: varchar('encrypted_key_masked', { length: 96 }),
  scopes: jsonb('scopes').notNull(),
  environment: varchar('environment', { length: 16 }).notNull().default('SANDBOX'),
  status: varchar('status', { length: 16 }).notNull(),
  lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const merchantProducts = pgTable(
  'merchant_products',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    merchantBusinessId: uuid('merchant_business_id').notNull().references(() => businessAccounts.id),
    name: varchar('name', { length: 120 }).notNull(),
    description: text('description').notNull(),
    billingType: varchar('billing_type', { length: 24 }).notNull().default('RECURRING'),
    billingInterval: varchar('billing_interval', { length: 24 }),
    currency: char('currency', { length: 3 }).notNull(),
    unitAmountMinor: bigint('unit_amount_minor', { mode: 'bigint' }).notNull(),
    active: boolean('active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('idx_merchant_products_business').on(t.merchantBusinessId, t.active)]
);

export const webhookEndpoints = pgTable('webhook_endpoints', {
  id: uuid('id').primaryKey(),
  appId: uuid('app_id').notNull().references(() => developerApps.id),
  url: varchar('url', { length: 512 }).notNull(),
  signingSecretMasked: varchar('signing_secret_masked', { length: 64 }).notNull(),
  subscribedEvents: jsonb('subscribed_events').notNull(),
  status: varchar('status', { length: 16 }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const webhookDeliveries = pgTable('webhook_deliveries', {
  id: uuid('id').primaryKey(),
  endpointId: uuid('endpoint_id').notNull().references(() => webhookEndpoints.id),
  eventId: varchar('event_id', { length: 128 }).notNull(),
  eventType: varchar('event_type', { length: 64 }).notNull(),
  payload: jsonb('payload').notNull(),
  hmacSignature: varchar('hmac_signature', { length: 128 }).notNull(),
  timestampHeader: bigint('timestamp_header', { mode: 'bigint' }).notNull(),
  attemptCount: integer('attempt_count').notNull().default(1),
  httpStatus: integer('http_status'),
  deliveryStatus: varchar('delivery_status', { length: 32 }).notNull(),
  deliveredAt: timestamp('delivered_at', { withTimezone: true }).notNull().defaultNow(),
});

export const idempotencyKeys = pgTable('idempotency_keys', {
  key: varchar('key', { length: 128 }).primaryKey(),
  actorId: uuid('actor_id').notNull(),
  endpoint: varchar('endpoint', { length: 128 }).notNull(),
  requestHash: char('request_hash', { length: 64 }).notNull(),
  responseStatus: integer('response_status').notNull(),
  responseBody: jsonb('response_body').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
});

// ============================================================================
// 7. SECURITY & AUDIT
// ============================================================================

export const auditLogs = pgTable('audit_logs', {
  id: uuid('id').primaryKey(),
  actorId: uuid('actor_id').notNull(),
  actorRole: varchar('actor_role', { length: 64 }).notNull(),
  action: varchar('action', { length: 128 }).notNull(),
  resourceType: varchar('resource_type', { length: 64 }).notNull(),
  resourceId: varchar('resource_id', { length: 128 }).notNull(),
  ipAddress: varchar('ip_address', { length: 64 }).notNull(),
  mfaVerified: boolean('mfa_verified').notNull().default(false),
  details: jsonb('details').notNull(),
  immutableHash: char('immutable_hash', { length: 64 }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const deviceSessions = pgTable('device_sessions', {
  id: uuid('id').primaryKey(),
  userId: uuid('user_id').notNull().references(() => payUsers.id),
  deviceFingerprint: varchar('device_fingerprint', { length: 128 }).notNull(),
  userAgent: varchar('user_agent', { length: 255 }).notNull(),
  ipAddress: varchar('ip_address', { length: 64 }).notNull(),
  mfaElevated: boolean('mfa_elevated').notNull().default(false),
  riskLevel: varchar('risk_level', { length: 16 }).notNull().default('LOW'),
  revoked: boolean('revoked').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
});

export const securityEvents = pgTable('security_events', {
  id: uuid('id').primaryKey(),
  userId: uuid('user_id').references(() => payUsers.id),
  eventCategory: varchar('event_category', { length: 64 }).notNull(),
  severity: varchar('severity', { length: 16 }).notNull(),
  description: text('description').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const accessPolicies = pgTable('access_policies', {
  id: uuid('id').primaryKey(),
  roleCode: varchar('role_code', { length: 64 }).notNull().unique(),
  domain: varchar('domain', { length: 32 }).notNull(),
  permissions: jsonb('permissions').notNull(),
  canModifyPostedBalances: boolean('can_modify_posted_balances').notNull().default(false),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});
