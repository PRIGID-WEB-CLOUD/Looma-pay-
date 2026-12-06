// LOOMA PAY — Looma Tax Engine (3-Level × 12-Module Global Tax Infrastructure)
// Level 1 (Looma Developers): Platform tax configuration, provider credential env-var bindings, rules & webhooks.
// Level 2 (Looma Admin): Jurisdiction activation, calculation/failure monitoring, exemption approval, audit, filing oversight.
// Level 3 (Business Users): Automatic quotes/commits, inclusive/exclusive math, invoices/credit notes/PDF, WHT, reports/CSV.
// Strict Zero-Fallback & Zero-Hardcoded-Data Policy: No static tax rate tables, no raw secrets in state, no fake deadlines/filings.

import crypto from 'crypto';
import { formatExtendedMoney, isTransferCurrencySupported } from './currencies.ts';
import { getSupportedCountries } from '../connect/directoryService.ts';

export type TaxType = 'VAT' | 'SALES_TAX' | 'GST' | 'WHT' | 'DST' | 'LEVY';
export type TaxProductCategory =
  | 'GENERAL'
  | 'DIGITAL_SERVICES'
  | 'SAAS'
  | 'PHYSICAL_GOODS'
  | 'FINANCIAL_FEES';
export type TaxBehavior = 'EXCLUSIVE' | 'INCLUSIVE';
export type TaxRoundingMode = 'HALF_UP' | 'HALF_EVEN';
export type TaxProviderCode =
  | 'MANUAL_RULE'
  | 'STRIPE_TAX'
  | 'AVALARA'
  | 'TAXJAR'
  | 'GRA_EVAT'
  | 'FIRS_NG'
  | 'KRA_ETIMS'
  | 'EU_VIES';

export type ExternalTaxProviderCode = Exclude<TaxProviderCode, 'MANUAL_RULE'>;

export type TaxGovernanceLevel =
  | 'LEVEL_1_DEV'
  | 'LEVEL_2_ADMIN'
  | 'LEVEL_3_BUSINESS'
  | 'SYSTEM';

export type TaxReportPeriod = 'DAILY' | 'MONTHLY' | 'QUARTERLY' | 'ANNUAL';

export type WhtIncomeType =
  | 'SERVICES'
  | 'CONTRACTOR'
  | 'CONSULTING'
  | 'ROYALTIES'
  | 'DIVIDENDS'
  | 'RENT';

export type TaxFilingType =
  | 'MONTHLY_VAT_RETURN'
  | 'QUARTERLY_WHT_REMITTANCE'
  | 'SALES_TAX_RETURN'
  | 'ANNUAL_TAX_FILING'
  | 'GST_RETURN';

export interface TaxJurisdictionOption {
  code: string;
  name: string;
  regionGroup: 'AFRICA' | 'AMERICA' | 'EUROPE';
  defaultCurrency: string;
}

// Module 1 & 2 & 3: Jurisdiction Tax Rules
export interface TaxRuleRecord {
  id: string;
  countryCode: string;
  subdivisionCode: string | null; // State / province / region
  localJurisdictionCode?: string | null; // City / county / municipal code
  taxName: string;
  taxType: TaxType;
  rateBps: number; // integer 0..10000 (e.g. 1500 = 15.00%)
  productCategory: TaxProductCategory;
  reverseChargeB2B: boolean;
  taxAuthority: string;
  providerCode: TaxProviderCode;
  active: boolean;
  version?: number;
  createdAt: string;
  updatedAt: string;
}

// Level 1 & 2 Platform-Wide Calculation Policies
export interface TaxCalculationPolicy {
  roundingMode: TaxRoundingMode;
  defaultTaxBehavior: TaxBehavior;
  enforceStrictZeroFallback: boolean;
  requireVerifiedTaxIdForReverseCharge: boolean;
  autoApplyApprovedExemptions: boolean;
  autoRecordWhtLiability: boolean;
  updatedAt: string;
  updatedByUserId?: string;
}

export interface TaxCalculationInput {
  countryCode: string;
  subdivisionCode?: string;
  localJurisdictionCode?: string;
  currency: string;
  amountMinor: bigint;
  productCategory?: TaxProductCategory;
  taxBehavior?: TaxBehavior;
  customerTaxId?: string;
  businessId?: string;
}

export interface TaxCalculationResult {
  jurisdictionCode: string;
  subdivisionCode: string | null;
  localJurisdictionCode?: string | null;
  currency: string;
  ruleId: string | null;
  ruleVersion?: number;
  taxName: string;
  taxType: TaxType;
  providerCode: TaxProviderCode;
  taxAuthority: string;
  taxBehavior: TaxBehavior;
  appliedRateBps: number;
  reverseChargeApplied: boolean;
  exemptionApplied?: boolean;
  exemptionId?: string;
  exemptionCertificateNumber?: string;
  subtotalMinor: string;
  taxMinor: string;
  totalMinor: string;
  formattedSubtotal: string;
  formattedTax: string;
  formattedTotal: string;
  externalReference?: string;
}

export interface TaxTransactionRecord extends TaxCalculationResult {
  id: string;
  reference: string;
  businessId: string;
  customerTaxId: string | null;
  status: 'COMMITTED' | 'REVERSED';
  reversalReason?: string;
  createdAt: string;
  reversedAt?: string;
}

// Failed calculation telemetry (Module 1 + Level 2 Admin Oversight)
export interface FailedTaxCalculationRecord {
  id: string;
  countryCode: string;
  subdivisionCode: string | null;
  currency: string;
  amountMinor: string;
  productCategory: TaxProductCategory;
  businessId: string | null;
  errorCode: string;
  errorMessage: string;
  createdAt: string;
}

// Module 4: Tax Invoice Engine & Credit Notes
export interface TaxInvoiceLineItem {
  description: string;
  quantity: number;
  unitAmountMinor: string;
  productCategory: TaxProductCategory;
  lineSubtotalMinor: string;
  lineTaxMinor: string;
  lineTotalMinor: string;
  appliedRateBps: number;
}

export interface TaxInvoiceRecord {
  id: string;
  invoiceNumber: string;
  businessId: string;
  transactionId: string | null;
  issuerName: string;
  issuerTaxId: string | null;
  customerName: string;
  customerEmail: string | null;
  customerTaxId: string | null;
  countryCode: string;
  subdivisionCode: string | null;
  currency: string;
  taxBehavior: TaxBehavior;
  taxName: string;
  taxType: TaxType;
  taxAuthority: string;
  appliedRateBps: number;
  ruleVersion: number;
  reverseChargeApplied: boolean;
  exemptionCertificateNumber: string | null;
  subtotalMinor: string;
  taxMinor: string;
  totalMinor: string;
  formattedSubtotal: string;
  formattedTax: string;
  formattedTotal: string;
  items: TaxInvoiceLineItem[];
  notes: string | null;
  status: 'ISSUED' | 'CREDITED';
  issuedAt: string;
}

export interface TaxCreditNoteRecord {
  id: string;
  creditNoteNumber: string;
  taxInvoiceId: string;
  invoiceNumber: string;
  businessId: string;
  countryCode: string;
  currency: string;
  subtotalCreditedMinor: string;
  taxCreditedMinor: string;
  totalCreditedMinor: string;
  formattedTotalCredited: string;
  reason: string;
  issuedAt: string;
}

// Module 6: Tax Provider Integration (Centralized Env-Var References Only — Zero Hardcoded Secrets)
export interface TaxProviderIntegrationRecord {
  providerCode: ExternalTaxProviderCode;
  displayName: string;
  environment: 'SANDBOX' | 'PRODUCTION';
  endpointUrl: string;
  credentialEnvVarName: string; // e.g. 'STRIPE_TAX_API_KEY' (name only, never secret value)
  webhookSecretEnvVarName: string | null;
  supportedRegions: ('AFRICA' | 'AMERICA' | 'EUROPE')[];
  enabled: boolean;
  lastCheckedAt: string | null;
  lastCheckStatus: 'UNVERIFIED' | 'VERIFIED' | 'BLOCKED_BY_PROVIDER' | null;
  lastCheckMessage: string | null;
  updatedAt: string;
  updatedByUserId: string;
}

// Module 7: Tax Audit Trail
export interface TaxAuditEventRecord {
  id: string;
  eventType:
    | 'POLICY_UPDATED'
    | 'PROVIDER_CONFIGURED'
    | 'PROVIDER_TOGGLED'
    | 'PROVIDER_VERIFIED'
    | 'RULE_UPSERTED'
    | 'RULE_TOGGLED'
    | 'CALCULATION_FAILED'
    | 'TRANSACTION_COMMITTED'
    | 'TRANSACTION_REVERSED'
    | 'INVOICE_ISSUED'
    | 'CREDIT_NOTE_ISSUED'
    | 'EXEMPTION_SUBMITTED'
    | 'EXEMPTION_REVIEWED'
    | 'WHT_RULE_UPSERTED'
    | 'WHT_RULE_TOGGLED'
    | 'WHT_CERTIFICATE_ISSUED'
    | 'RECONCILIATION_RUN'
    | 'CALENDAR_DEADLINE_UPSERTED'
    | 'FILING_SUBMITTED'
    | 'WEBHOOK_CONFIGURED';
  level: TaxGovernanceLevel;
  actorUserId: string;
  businessId: string | null;
  jurisdictionCode: string | null;
  ruleVersion: number | null;
  referenceId: string | null;
  summary: string;
  createdAt: string;
}

// Module 8: Tax Exemption Management
export interface TaxExemptionRecord {
  id: string;
  businessId: string;
  countryCode: string;
  customerTaxId: string | null;
  productCategory: TaxProductCategory | 'ALL';
  exemptionReason: string;
  certificateNumber: string;
  evidenceReference: string;
  expiresAt: string | null; // ISO YYYY-MM-DD
  status: 'PENDING' | 'APPROVED' | 'REVOKED';
  submittedByUserId: string;
  reviewedByUserId: string | null;
  reviewNotes: string | null;
  createdAt: string;
  updatedAt: string;
}

// Module 9: Withholding Tax (WHT) Engine
export interface WhtRuleRecord {
  id: string;
  countryCode: string;
  incomeType: WhtIncomeType;
  taxName: string;
  rateBps: number;
  taxAuthority: string;
  active: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface WhtCertificateRecord {
  id: string;
  certificateNumber: string;
  businessId: string;
  vendorName: string;
  vendorTaxId: string;
  countryCode: string;
  incomeType: WhtIncomeType;
  currency: string;
  grossAmountMinor: string;
  whtRateBps: number;
  whtAmountMinor: string;
  netPayableMinor: string;
  formattedGross: string;
  formattedWht: string;
  formattedNetPayable: string;
  taxAuthority: string;
  ruleId: string;
  ruleVersion: number;
  paymentReference: string | null;
  issuedAt: string;
}

// Module 10: Tax Reconciliation
export interface TaxReconciliationItem {
  reference: string;
  currency: string;
  paymentAmountMinor: string;
  committedTaxMinor: string;
  status: 'MATCHED' | 'UNCOMMITTED_TAX' | 'TAX_WITHOUT_PAYMENT' | 'REVERSED_VARIANCE';
  detail: string;
}

export interface TaxReconciliationRunRecord {
  id: string;
  businessId: string | null;
  ranByUserId: string;
  ranAt: string;
  paymentCountChecked: number;
  taxTransactionsChecked: number;
  whtCertificatesCount: number;
  matchedCount: number;
  varianceCount: number;
  status: 'RECONCILED' | 'VARIANCES_FOUND';
  items: TaxReconciliationItem[];
}

// Module 11: Tax Calendar & Notifications
export interface TaxCalendarDeadlineRecord {
  id: string;
  countryCode: string;
  jurisdictionName: string;
  filingType: TaxFilingType;
  frequency: TaxReportPeriod;
  dueDate: string; // YYYY-MM-DD
  authority: string;
  businessId: string | null;
  status: 'UPCOMING' | 'FILED';
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TaxNotificationRecord {
  deadlineId: string;
  countryCode: string;
  filingType: TaxFilingType;
  dueDate: string;
  daysUntilDue: number;
  severity: 'OVERDUE' | 'DUE_SOON' | 'UPCOMING';
  message: string;
  authority: string;
}

// Module 12: Tax Filing Integration
export interface TaxFilingPartnerAdapter {
  readonly providerCode: ExternalTaxProviderCode;
  submitFiling(params: {
    countryCode: string;
    filingType: TaxFilingType;
    periodLabel: string;
    taxAuthority: string;
    currency: string;
    taxPayableMinor: bigint;
    whtPayableMinor: bigint;
  }): Promise<{
    externalFilingId: string;
    acceptedAt: string;
    receiptReference?: string;
  }>;
}

export interface TaxFilingSubmissionRecord {
  id: string;
  businessId: string;
  countryCode: string;
  filingType: TaxFilingType;
  periodLabel: string;
  taxAuthority: string;
  currency: string;
  taxPayableMinor: string;
  whtPayableMinor: string;
  formattedTotalPayable: string;
  status: 'SUBMITTED' | 'BLOCKED_BY_PROVIDER';
  externalFilingId: string | null;
  errorMessage: string | null;
  submittedByUserId: string;
  submittedAt: string;
}

// Level 1 Developer Tax Webhook Configurations
export interface TaxWebhookConfigRecord {
  id: string;
  url: string;
  subscribedEvents: string[];
  secretEnvVarName: string | null;
  active: boolean;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
}

export interface TaxEnginePartnerAdapter {
  readonly providerCode: ExternalTaxProviderCode;
  calculateTax(params: TaxCalculationInput): Promise<{
    taxName: string;
    taxType: TaxType;
    rateBps: number;
    taxAuthority: string;
    reverseChargeApplied: boolean;
    externalReference?: string;
  }>;
}

export interface SerializedLoomaTaxState {
  rules: [string, TaxRuleRecord][];
  transactions: [string, TaxTransactionRecord][];
  policy?: TaxCalculationPolicy;
  providerIntegrations?: [string, TaxProviderIntegrationRecord][];
  exemptions?: [string, TaxExemptionRecord][];
  whtRules?: [string, WhtRuleRecord][];
  whtCertificates?: [string, WhtCertificateRecord][];
  taxInvoices?: [string, TaxInvoiceRecord][];
  taxCreditNotes?: [string, TaxCreditNoteRecord][];
  calendarDeadlines?: [string, TaxCalendarDeadlineRecord][];
  filingSubmissions?: [string, TaxFilingSubmissionRecord][];
  reconciliationRuns?: TaxReconciliationRunRecord[];
  failedCalculations?: FailedTaxCalculationRecord[];
  auditTrail?: TaxAuditEventRecord[];
  webhookConfigs?: [string, TaxWebhookConfigRecord][];
}

const GLOBAL_CROSS_BORDER_JURISDICTIONS: readonly TaxJurisdictionOption[] = [
  { code: 'US', name: 'United States (America)', regionGroup: 'AMERICA', defaultCurrency: 'USD' },
  { code: 'EU', name: 'European Union (Cross-Border OSS)', regionGroup: 'EUROPE', defaultCurrency: 'EUR' },
  { code: 'GB', name: 'United Kingdom', regionGroup: 'EUROPE', defaultCurrency: 'GBP' },
];

export const LOOMA_TAX_MODULES = [
  { id: 1, key: 'calculation_engine', name: 'Tax Calculation Engine' },
  { id: 2, key: 'jurisdiction_engine', name: 'Global Tax Jurisdiction Engine' },
  { id: 3, key: 'consumption_taxes', name: 'VAT, GST and Sales Tax' },
  { id: 4, key: 'tax_invoice_engine', name: 'Tax Invoice Engine' },
  { id: 5, key: 'tax_reporting_engine', name: 'Tax Reporting Engine' },
  { id: 6, key: 'tax_provider_integration', name: 'Tax Provider Integration' },
  { id: 7, key: 'tax_audit_trail', name: 'Tax Audit Trail' },
  { id: 8, key: 'tax_exemption_management', name: 'Tax Exemption Management' },
  { id: 9, key: 'withholding_tax_engine', name: 'Withholding Tax Engine' },
  { id: 10, key: 'tax_reconciliation', name: 'Tax Reconciliation' },
  { id: 11, key: 'tax_calendar_notifications', name: 'Tax Calendar & Notifications' },
  { id: 12, key: 'tax_filing_integration', name: 'Tax Filing Integration' },
] as const;

export const LOOMA_TAX_LEVEL_RESPONSIBILITIES = [
  {
    level: 'LEVEL_1_DEV',
    title: 'Looma Developers',
    role: 'Platform Configuration',
    route: '/developers/tax',
    items: [
      'Tax engine development',
      'Tax provider API credentials',
      'Country and jurisdiction rules',
      'Tax rates and tax categories',
      'Tax calculation policies',
      'Webhooks and integrations',
      'Tax reporting infrastructure',
    ],
  },
  {
    level: 'LEVEL_2_ADMIN',
    title: 'Looma Admin',
    role: 'Administration & Oversight',
    route: '/admin/platform/tax',
    items: [
      'Enable or disable supported jurisdictions',
      'Monitor tax calculations',
      'Review tax transactions',
      'Manage tax integrations',
      'Review failed calculations',
      'Monitor tax reports',
      'Manage platform-wide policies',
    ],
  },
  {
    level: 'LEVEL_3_BUSINESS',
    title: 'Business Users',
    role: 'Tax Services',
    route: '/business/platform/tax',
    items: [
      'Automatic tax calculations',
      'Tax breakdown on transactions',
      'Tax-inclusive and tax-exclusive pricing',
      'Tax transaction history',
      'Tax summaries and reports',
      'Downloadable tax documents',
    ],
  },
] as const;

export function listSupportedTaxJurisdictions(): TaxJurisdictionOption[] {
  const africaCountries: TaxJurisdictionOption[] = getSupportedCountries().map((c) => ({
    code: c.code,
    name: c.name,
    regionGroup: 'AFRICA',
    defaultCurrency: c.currency,
  }));

  const seen = new Set(africaCountries.map((j) => j.code));
  const combined = [...africaCountries];
  for (const globalJur of GLOBAL_CROSS_BORDER_JURISDICTIONS) {
    if (!seen.has(globalJur.code)) {
      combined.push(globalJur);
      seen.add(globalJur.code);
    }
  }
  return combined.sort((a, b) => a.name.localeCompare(b.name));
}

function defaultPolicy(): TaxCalculationPolicy {
  return {
    roundingMode: 'HALF_UP',
    defaultTaxBehavior: 'EXCLUSIVE',
    enforceStrictZeroFallback: true,
    requireVerifiedTaxIdForReverseCharge: true,
    autoApplyApprovedExemptions: true,
    autoRecordWhtLiability: true,
    updatedAt: new Date(0).toISOString(),
  };
}

function normalizeCountryCode(raw: string): string {
  const clean = raw.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(clean)) {
    throw new Error(`Invalid 2-letter jurisdiction code '${raw}'.`);
  }
  return clean;
}

function assertSupportedJurisdiction(countryCode: string): string {
  const clean = normalizeCountryCode(countryCode);
  const validJurisdictions = new Set(listSupportedTaxJurisdictions().map((j) => j.code));
  if (!validJurisdictions.has(clean)) {
    throw new Error(
      `Jurisdiction '${clean}' is outside supported Looma Tax scope (54 African countries, America US, and Europe EU/GB).`
    );
  }
  return clean;
}

function normalizeSubdivisionCode(raw?: string | null): string | null {
  if (!raw || !raw.trim()) return null;
  const clean = raw.trim().toUpperCase();
  if (!/^[A-Z0-9-]{1,12}$/.test(clean)) {
    throw new Error(`Invalid subdivision or local jurisdiction code '${raw}'.`);
  }
  return clean;
}

function validateTaxIdFormat(taxId: string): boolean {
  const clean = taxId.trim().toUpperCase();
  return /^[A-Z0-9-]{6,24}$/.test(clean);
}

function validateEnvVarName(raw: string, fieldLabel = 'Environment variable name'): string {
  const trimmed = raw.trim();
  if (
    !trimmed ||
    !/^[A-Z][A-Z0-9_]{2,63}$/.test(trimmed) ||
    /^(SK_|PK_|RK_|CFUT_|GHP_|AIZA)/i.test(trimmed)
  ) {
    throw new Error(
      `${fieldLabel} must be an uppercase environment variable identifier (e.g. GRA_EVAT_API_KEY), never a raw secret key.`
    );
  }
  return trimmed;
}

function validateSafeExternalHttpsUrl(rawUrl: string, label = 'URL'): string {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 512 || /[\s\u0000-\u001F]/.test(trimmed)) {
    throw new Error(`${label} must be a valid https:// URL.`);
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`${label} is not a valid URL.`);
  }
  if (parsed.protocol !== 'https:') {
    throw new Error(`${label} must use https://.`);
  }
  const host = parsed.hostname.toLowerCase();
  const isPrivateOrLoopback =
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host === '[::1]' ||
    host === '0.0.0.0' ||
    host === '169.254.169.254' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
    /^169\.254\./.test(host);
  if (isPrivateOrLoopback) {
    throw new Error(`${label} cannot target private, loopback, or link-local metadata hosts.`);
  }
  return parsed.toString();
}

function validateIsoDate(raw: string, fieldLabel = 'date'): string {
  const clean = raw.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    throw new Error(`${fieldLabel} must use YYYY-MM-DD format.`);
  }
  const d = new Date(`${clean}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) {
    throw new Error(`${fieldLabel} '${raw}' is not a valid calendar date.`);
  }
  return clean;
}

function computeRoundedDivision(numerator: bigint, denominator: bigint, mode: TaxRoundingMode): bigint {
  const q = numerator / denominator;
  const r = numerator % denominator;
  const twiceR = r * 2n;
  if (twiceR > denominator) return q + 1n;
  if (twiceR < denominator) return q;
  // Exact tie (0.5):
  if (mode === 'HALF_UP') return q + 1n;
  // HALF_EVEN: round to nearest even integer
  return q % 2n === 0n ? q : q + 1n;
}

function computeTaxSplit(
  amountMinor: bigint,
  appliedRateBps: number,
  taxBehavior: TaxBehavior,
  roundingMode: TaxRoundingMode
): { subtotalMinor: bigint; taxMinor: bigint; totalMinor: bigint } {
  if (taxBehavior === 'EXCLUSIVE') {
    const subtotalMinor = amountMinor;
    const taxMinor = computeRoundedDivision(
      subtotalMinor * BigInt(appliedRateBps),
      10000n,
      roundingMode
    );
    return { subtotalMinor, taxMinor, totalMinor: subtotalMinor + taxMinor };
  }
  const totalMinor = amountMinor;
  const denom = 10000n + BigInt(appliedRateBps);
  const subtotalMinor = computeRoundedDivision(totalMinor * 10000n, denom, roundingMode);
  const taxMinor = totalMinor - subtotalMinor;
  return { subtotalMinor, taxMinor, totalMinor };
}

function formatPeriodBucket(isoTimestamp: string, period: TaxReportPeriod): string {
  const date = isoTimestamp.slice(0, 10);
  if (period === 'DAILY') return date;
  if (period === 'MONTHLY') return date.slice(0, 7);
  if (period === 'ANNUAL') return date.slice(0, 4);
  const month = Number(date.slice(5, 7)) || 1;
  const quarter = Math.ceil(month / 3);
  return `${date.slice(0, 4)}-Q${quarter}`;
}

function escapePdfText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .replace(/[^\x20-\x7E]/g, ' ');
}

function buildSimplePdfBuffer(lines: string[]): Buffer {
  let contentStream = 'BT\n/F1 10.5 Tf\n48 760 Td\n15 TL\n';
  for (let i = 0; i < lines.length; i++) {
    contentStream += `${i === 0 ? '' : 'T* '}(${escapePdfText(lines[i])}) Tj\n`;
  }
  contentStream += 'ET\n';

  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${Buffer.byteLength(contentStream, 'utf8')} >>\nstream\n${contentStream}endstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }
  const xrefPos = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8');
}

function escapeCsvCell(raw: string | number | boolean | null | undefined): string {
  let str = String(raw ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function renderTaxInvoicePdfBuffer(invoice: TaxInvoiceRecord): Buffer {
  const lines: string[] = [
    `LOOMA TAX INVOICE - ${invoice.invoiceNumber}`,
    `Issuer: ${invoice.issuerName}${invoice.issuerTaxId ? ` (TIN: ${invoice.issuerTaxId})` : ''}`,
    `Status: ${invoice.status}  |  Issued: ${invoice.issuedAt}`,
    `Jurisdiction: ${invoice.countryCode}${invoice.subdivisionCode ? `-${invoice.subdivisionCode}` : ''}  |  Authority: ${invoice.taxAuthority}`,
    `Customer: ${invoice.customerName}${invoice.customerEmail ? ` <${invoice.customerEmail}>` : ''}`,
    `Customer Tax/VAT ID: ${invoice.customerTaxId || 'Not supplied'}`,
    `Tax Scheme: ${invoice.taxName} (${invoice.taxType}) @ ${(invoice.appliedRateBps / 100).toFixed(2)}% [Rule v${invoice.ruleVersion}]`,
    `Pricing Mode: ${invoice.taxBehavior}${invoice.reverseChargeApplied ? ' | B2B REVERSE CHARGE (0%)' : ''}`,
    ...(invoice.exemptionCertificateNumber
      ? [`Tax Exemption Certificate: ${invoice.exemptionCertificateNumber}`]
      : []),
    '------------------------------------------------------------------------',
    'LINE ITEMS:',
    ...invoice.items.map(
      (item, idx) =>
        `${idx + 1}. ${item.description} [${item.productCategory}] x${item.quantity} | Net: ${formatExtendedMoney(
          BigInt(item.lineSubtotalMinor),
          invoice.currency
        )} | Tax: ${formatExtendedMoney(BigInt(item.lineTaxMinor), invoice.currency)}`
    ),
    '------------------------------------------------------------------------',
    `Subtotal: ${invoice.formattedSubtotal} ${invoice.currency}`,
    `Tax:      ${invoice.formattedTax} ${invoice.currency}`,
    `Total:    ${invoice.formattedTotal} ${invoice.currency}`,
    ...(invoice.notes ? [`Notes: ${invoice.notes}`] : []),
  ];
  return buildSimplePdfBuffer(lines);
}

export function renderWhtCertificatePdfBuffer(cert: WhtCertificateRecord): Buffer {
  const lines: string[] = [
    `LOOMA WITHHOLDING TAX (WHT) CERTIFICATE - ${cert.certificateNumber}`,
    `Issued At: ${cert.issuedAt}`,
    `Jurisdiction: ${cert.countryCode}  |  Tax Authority: ${cert.taxAuthority}`,
    `Business Account ID: ${cert.businessId}`,
    `Payee / Vendor: ${cert.vendorName} (Tax ID: ${cert.vendorTaxId})`,
    `Income Category: ${cert.incomeType}  |  Rule Version: v${cert.ruleVersion}`,
    ...(cert.paymentReference ? [`Payment Reference: ${cert.paymentReference}`] : []),
    '------------------------------------------------------------------------',
    `Gross Payment Amount: ${cert.formattedGross} ${cert.currency}`,
    `Withholding Rate:     ${(cert.whtRateBps / 100).toFixed(2)}%`,
    `Tax Withheld (WHT):   ${cert.formattedWht} ${cert.currency}`,
    `Net Payable to Vendor:${cert.formattedNetPayable} ${cert.currency}`,
    '------------------------------------------------------------------------',
    'Issued under Looma Tax Withholding Tax Engine (Module 9).',
  ];
  return buildSimplePdfBuffer(lines);
}

export class LoomaTaxService {
  private partnerAdapter: TaxEnginePartnerAdapter | null = null;
  private filingAdapter: TaxFilingPartnerAdapter | null = null;
  private rules = new Map<string, TaxRuleRecord>();
  private transactions = new Map<string, TaxTransactionRecord>();
  private policy: TaxCalculationPolicy = defaultPolicy();
  private providerIntegrations = new Map<string, TaxProviderIntegrationRecord>();
  private exemptions = new Map<string, TaxExemptionRecord>();
  private whtRules = new Map<string, WhtRuleRecord>();
  private whtCertificates = new Map<string, WhtCertificateRecord>();
  private taxInvoices = new Map<string, TaxInvoiceRecord>();
  private taxCreditNotes = new Map<string, TaxCreditNoteRecord>();
  private calendarDeadlines = new Map<string, TaxCalendarDeadlineRecord>();
  private filingSubmissions = new Map<string, TaxFilingSubmissionRecord>();
  private reconciliationRuns: TaxReconciliationRunRecord[] = [];
  private failedCalculations: FailedTaxCalculationRecord[] = [];
  private auditTrail: TaxAuditEventRecord[] = [];
  private webhookConfigs = new Map<string, TaxWebhookConfigRecord>();

  private recordAudit(event: Omit<TaxAuditEventRecord, 'id' | 'createdAt'>): void {
    const entry: TaxAuditEventRecord = {
      ...event,
      id: `txaud_${crypto.randomBytes(5).toString('hex')}`,
      createdAt: new Date().toISOString(),
    };
    this.auditTrail.unshift(entry);
    if (this.auditTrail.length > 500) {
      this.auditTrail.length = 500;
    }
  }

  private recordFailedCalculation(
    params: TaxCalculationInput,
    errorCode: string,
    errorMessage: string
  ): void {
    const record: FailedTaxCalculationRecord = {
      id: `txfail_${crypto.randomBytes(5).toString('hex')}`,
      countryCode: (params.countryCode || 'UNKNOWN').trim().toUpperCase(),
      subdivisionCode: params.subdivisionCode?.trim().toUpperCase() || null,
      currency: (params.currency || 'UNKNOWN').trim().toUpperCase(),
      amountMinor: String(params.amountMinor ?? '0'),
      productCategory: params.productCategory || 'GENERAL',
      businessId: params.businessId?.trim() || null,
      errorCode,
      errorMessage,
      createdAt: new Date().toISOString(),
    };
    this.failedCalculations.unshift(record);
    if (this.failedCalculations.length > 250) {
      this.failedCalculations.length = 250;
    }
    this.recordAudit({
      eventType: 'CALCULATION_FAILED',
      level: 'SYSTEM',
      actorUserId: 'tax_engine',
      businessId: record.businessId,
      jurisdictionCode: record.countryCode,
      ruleVersion: null,
      referenceId: record.id,
      summary: `${errorCode}: ${errorMessage}`,
    });
  }

  public setPartnerAdapter(adapter: TaxEnginePartnerAdapter | null): void {
    this.partnerAdapter = adapter;
  }

  public setFilingAdapter(adapter: TaxFilingPartnerAdapter | null): void {
    this.filingAdapter = adapter;
  }

  public getPolicy(): TaxCalculationPolicy {
    return { ...this.policy };
  }

  public updatePolicy(
    patch: Partial<Omit<TaxCalculationPolicy, 'updatedAt' | 'updatedByUserId'>>,
    actorUserId: string,
    level: TaxGovernanceLevel = 'LEVEL_2_ADMIN'
  ): TaxCalculationPolicy {
    if (patch.roundingMode && patch.roundingMode !== 'HALF_UP' && patch.roundingMode !== 'HALF_EVEN') {
      throw new Error("roundingMode must be 'HALF_UP' or 'HALF_EVEN'.");
    }
    if (
      patch.defaultTaxBehavior &&
      patch.defaultTaxBehavior !== 'EXCLUSIVE' &&
      patch.defaultTaxBehavior !== 'INCLUSIVE'
    ) {
      throw new Error("defaultTaxBehavior must be 'EXCLUSIVE' or 'INCLUSIVE'.");
    }
    this.policy = {
      ...this.policy,
      ...patch,
      updatedAt: new Date().toISOString(),
      updatedByUserId: actorUserId,
    };
    this.recordAudit({
      eventType: 'POLICY_UPDATED',
      level,
      actorUserId,
      businessId: null,
      jurisdictionCode: null,
      ruleVersion: null,
      referenceId: 'policy',
      summary: `Policy updated (rounding=${this.policy.roundingMode}, default=${this.policy.defaultTaxBehavior}, strictZeroFallback=${this.policy.enforceStrictZeroFallback})`,
    });
    return this.getPolicy();
  }

  public getProviderStatus() {
    const activeRulesCount = Array.from(this.rules.values()).filter((r) => r.active).length;
    const enabledIntegrationsCount = Array.from(this.providerIntegrations.values()).filter(
      (p) => p.enabled
    ).length;
    const pendingExemptionsCount = Array.from(this.exemptions.values()).filter(
      (e) => e.status === 'PENDING'
    ).length;

    if (!this.partnerAdapter) {
      return {
        externalAdapterConfigured: false,
        externalProviderCode: null,
        activeRulesCount,
        enabledIntegrationsCount,
        pendingExemptionsCount,
        failedCalculationsCount: this.failedCalculations.length,
        supportedJurisdictionCount: listSupportedTaxJurisdictions().length,
        mode: activeRulesCount > 0 ? ('CONFIGURED_RULES_ONLY' as const) : ('UNCONFIGURED' as const),
      };
    }
    return {
      externalAdapterConfigured: true,
      externalProviderCode: this.partnerAdapter.providerCode,
      activeRulesCount,
      enabledIntegrationsCount,
      pendingExemptionsCount,
      failedCalculationsCount: this.failedCalculations.length,
      supportedJurisdictionCount: listSupportedTaxJurisdictions().length,
      mode: 'EXTERNAL_ADAPTER_ACTIVE' as const,
    };
  }

  public getArchitectureOverview() {
    return {
      levels: LOOMA_TAX_LEVEL_RESPONSIBILITIES,
      modules: LOOMA_TAX_MODULES.map((m) => ({
        ...m,
        status: this.resolveModuleOperationalStatus(m.key),
      })),
      policy: this.getPolicy(),
      providerStatus: this.getProviderStatus(),
    };
  }

  private resolveModuleOperationalStatus(moduleKey: string): string {
    switch (moduleKey) {
      case 'calculation_engine':
      case 'jurisdiction_engine':
      case 'consumption_taxes':
        return this.rules.size > 0 || this.partnerAdapter ? 'CONFIGURED' : 'AWAITING_RULES';
      case 'tax_invoice_engine':
        return `${this.taxInvoices.size} ISSUED`;
      case 'tax_reporting_engine':
        return `${this.transactions.size} ENTRIES`;
      case 'tax_provider_integration':
        return this.partnerAdapter
          ? `LIVE (${this.partnerAdapter.providerCode})`
          : `${this.providerIntegrations.size} REGISTERED`;
      case 'tax_audit_trail':
        return `${this.auditTrail.length} EVENTS`;
      case 'tax_exemption_management':
        return `${this.exemptions.size} CERTIFICATES`;
      case 'withholding_tax_engine':
        return this.whtRules.size > 0 ? `${this.whtRules.size} WHT RULES` : 'AWAITING_WHT_RULES';
      case 'tax_reconciliation':
        return this.reconciliationRuns.length > 0 ? `${this.reconciliationRuns.length} RUNS` : 'READY';
      case 'tax_calendar_notifications':
        return `${this.calendarDeadlines.size} DEADLINES`;
      case 'tax_filing_integration':
        return this.filingAdapter ? `CONNECTED (${this.filingAdapter.providerCode})` : 'AWAITING_PROVIDER';
      default:
        return 'ACTIVE';
    }
  }

  // Module 6: Tax Provider Integration (Level 1 configures env-var binding, Level 2 toggles enabled)
  public configureProviderIntegration(params: {
    providerCode: ExternalTaxProviderCode;
    displayName: string;
    environment: 'SANDBOX' | 'PRODUCTION';
    endpointUrl: string;
    credentialEnvVarName: string;
    webhookSecretEnvVarName?: string;
    supportedRegions?: ('AFRICA' | 'AMERICA' | 'EUROPE')[];
    enabled?: boolean;
    actorUserId?: string;
  }): TaxProviderIntegrationRecord {
    const allowedCodes: ExternalTaxProviderCode[] = [
      'STRIPE_TAX',
      'AVALARA',
      'TAXJAR',
      'GRA_EVAT',
      'FIRS_NG',
      'KRA_ETIMS',
      'EU_VIES',
    ];
    if (!allowedCodes.includes(params.providerCode)) {
      throw new Error(`Unsupported external tax provider '${params.providerCode}'.`);
    }
    const displayName = params.displayName.trim();
    if (!displayName) throw new Error('displayName is required.');
    const endpointUrl = validateSafeExternalHttpsUrl(params.endpointUrl, 'Provider API endpoint URL');
    const credentialEnvVarName = validateEnvVarName(
      params.credentialEnvVarName,
      'credentialEnvVarName'
    );
    const webhookSecretEnvVarName = params.webhookSecretEnvVarName?.trim()
      ? validateEnvVarName(params.webhookSecretEnvVarName, 'webhookSecretEnvVarName')
      : null;

    const existing = this.providerIntegrations.get(params.providerCode);
    const record: TaxProviderIntegrationRecord = {
      providerCode: params.providerCode,
      displayName,
      environment: params.environment === 'PRODUCTION' ? 'PRODUCTION' : 'SANDBOX',
      endpointUrl,
      credentialEnvVarName,
      webhookSecretEnvVarName,
      supportedRegions:
        params.supportedRegions && params.supportedRegions.length > 0
          ? params.supportedRegions
          : ['AFRICA', 'AMERICA', 'EUROPE'],
      enabled: params.enabled !== false,
      lastCheckedAt: existing?.lastCheckedAt || null,
      lastCheckStatus: existing?.lastCheckStatus || 'UNVERIFIED',
      lastCheckMessage: existing?.lastCheckMessage || null,
      updatedAt: new Date().toISOString(),
      updatedByUserId: params.actorUserId || 'dev_system',
    };
    this.providerIntegrations.set(record.providerCode, record);
    this.recordAudit({
      eventType: 'PROVIDER_CONFIGURED',
      level: 'LEVEL_1_DEV',
      actorUserId: record.updatedByUserId,
      businessId: null,
      jurisdictionCode: null,
      ruleVersion: null,
      referenceId: record.providerCode,
      summary: `Configured provider ${record.providerCode} (${record.environment}, envRef=${record.credentialEnvVarName})`,
    });
    return record;
  }

  public setProviderIntegrationEnabled(
    providerCode: ExternalTaxProviderCode,
    enabled: boolean,
    actorUserId = 'admin'
  ): TaxProviderIntegrationRecord {
    const rec = this.providerIntegrations.get(providerCode);
    if (!rec) {
      throw new Error(`Tax provider '${providerCode}' has not been registered by Developers yet.`);
    }
    rec.enabled = enabled;
    rec.updatedAt = new Date().toISOString();
    rec.updatedByUserId = actorUserId;
    this.recordAudit({
      eventType: 'PROVIDER_TOGGLED',
      level: 'LEVEL_2_ADMIN',
      actorUserId,
      businessId: null,
      jurisdictionCode: null,
      ruleVersion: null,
      referenceId: providerCode,
      summary: `Tax provider ${providerCode} ${enabled ? 'enabled' : 'disabled'} by admin`,
    });
    return rec;
  }

  public verifyProviderIntegration(
    providerCode: ExternalTaxProviderCode,
    env: Record<string, string | undefined> = process.env,
    actorUserId = 'dev'
  ): TaxProviderIntegrationRecord {
    const rec = this.providerIntegrations.get(providerCode);
    if (!rec) {
      throw new Error(
        `BLOCKED_BY_PROVIDER: Tax provider '${providerCode}' is not configured. Register it in Level 1 Developer Configuration first.`
      );
    }
    const envSecret = env[rec.credentialEnvVarName];
    const hasRuntimeAdapter = this.partnerAdapter?.providerCode === providerCode;
    rec.lastCheckedAt = new Date().toISOString();

    if ((!envSecret || !envSecret.trim()) && !hasRuntimeAdapter) {
      rec.lastCheckStatus = 'BLOCKED_BY_PROVIDER';
      rec.lastCheckMessage = `Missing server credential env var '${rec.credentialEnvVarName}' and no live adapter mounted.`;
      this.recordAudit({
        eventType: 'PROVIDER_VERIFIED',
        level: 'LEVEL_1_DEV',
        actorUserId,
        businessId: null,
        jurisdictionCode: null,
        ruleVersion: null,
        referenceId: providerCode,
        summary: `Provider verification blocked: missing ${rec.credentialEnvVarName}`,
      });
      throw new Error(
        `BLOCKED_BY_PROVIDER: Server environment variable '${rec.credentialEnvVarName}' is not set for ${providerCode}. Configure credentials in server environment.`
      );
    }

    rec.lastCheckStatus = 'VERIFIED';
    rec.lastCheckMessage = hasRuntimeAdapter
      ? `Runtime adapter '${providerCode}' active.`
      : `Credential binding '${rec.credentialEnvVarName}' present in server environment.`;
    this.recordAudit({
      eventType: 'PROVIDER_VERIFIED',
      level: 'LEVEL_1_DEV',
      actorUserId,
      businessId: null,
      jurisdictionCode: null,
      ruleVersion: null,
      referenceId: providerCode,
      summary: `Provider ${providerCode} verified`,
    });
    return rec;
  }

  public listProviderIntegrations(): TaxProviderIntegrationRecord[] {
    return Array.from(this.providerIntegrations.values()).sort((a, b) =>
      a.providerCode.localeCompare(b.providerCode)
    );
  }

  // Level 1 Tax Webhooks
  public configureTaxWebhook(params: {
    id?: string;
    url: string;
    subscribedEvents: string[];
    secretEnvVarName?: string;
    active?: boolean;
    actorUserId: string;
  }): TaxWebhookConfigRecord {
    const url = validateSafeExternalHttpsUrl(params.url, 'Tax webhook URL');
    const events = params.subscribedEvents.map((e) => e.trim()).filter(Boolean);
    if (events.length === 0) {
      throw new Error('Select at least one tax webhook event.');
    }
    const secretEnvVarName = params.secretEnvVarName?.trim()
      ? validateEnvVarName(params.secretEnvVarName, 'secretEnvVarName')
      : null;
    const id = params.id?.trim() || `txwh_${crypto.randomBytes(5).toString('hex')}`;
    const existing = this.webhookConfigs.get(id);
    const now = new Date().toISOString();
    const record: TaxWebhookConfigRecord = {
      id,
      url,
      subscribedEvents: events,
      secretEnvVarName,
      active: params.active !== false,
      createdByUserId: existing?.createdByUserId || params.actorUserId,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };
    this.webhookConfigs.set(id, record);
    this.recordAudit({
      eventType: 'WEBHOOK_CONFIGURED',
      level: 'LEVEL_1_DEV',
      actorUserId: params.actorUserId,
      businessId: null,
      jurisdictionCode: null,
      ruleVersion: null,
      referenceId: id,
      summary: `Configured tax webhook ${url} (${events.join(', ')})`,
    });
    return record;
  }

  public listTaxWebhooks(): TaxWebhookConfigRecord[] {
    return Array.from(this.webhookConfigs.values()).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
  }

  // Module 1, 2, 3: Tax Rules
  public upsertTaxRule(params: {
    id?: string;
    countryCode: string;
    subdivisionCode?: string | null;
    localJurisdictionCode?: string | null;
    taxName: string;
    taxType: TaxType;
    rateBps: number;
    productCategory?: TaxProductCategory;
    reverseChargeB2B?: boolean;
    taxAuthority: string;
    providerCode?: TaxProviderCode;
    active?: boolean;
    actorUserId?: string;
    level?: TaxGovernanceLevel;
  }): TaxRuleRecord {
    const countryCode = assertSupportedJurisdiction(params.countryCode);
    const subdivisionCode = normalizeSubdivisionCode(params.subdivisionCode);
    const localJurisdictionCode = normalizeSubdivisionCode(params.localJurisdictionCode);
    const taxName = params.taxName.trim();
    if (!taxName) throw new Error('taxName is required (e.g. VAT, Sales Tax, GST).');
    const taxAuthority = params.taxAuthority.trim();
    if (!taxAuthority) throw new Error('taxAuthority is required (e.g. GRA, IRS/CDTFA, HMRC).');

    if (!Number.isInteger(params.rateBps) || params.rateBps < 0 || params.rateBps > 10000) {
      throw new Error('rateBps must be an integer between 0 and 10000 (0.00% to 100.00%).');
    }

    const now = new Date().toISOString();
    const id = params.id?.trim() || `txr_${crypto.randomBytes(6).toString('hex')}`;
    const existing = this.rules.get(id);
    const nextVersion = (existing?.version || 0) + 1;

    const record: TaxRuleRecord = {
      id,
      countryCode,
      subdivisionCode,
      ...(localJurisdictionCode ? { localJurisdictionCode } : { localJurisdictionCode: null }),
      taxName,
      taxType: params.taxType,
      rateBps: params.rateBps,
      productCategory: params.productCategory || 'GENERAL',
      reverseChargeB2B: Boolean(params.reverseChargeB2B),
      taxAuthority,
      providerCode: params.providerCode || 'MANUAL_RULE',
      active: params.active !== false,
      version: nextVersion,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };

    this.rules.set(id, record);
    this.recordAudit({
      eventType: 'RULE_UPSERTED',
      level: params.level || 'LEVEL_2_ADMIN',
      actorUserId: params.actorUserId || 'admin',
      businessId: null,
      jurisdictionCode: countryCode,
      ruleVersion: nextVersion,
      referenceId: id,
      summary: `Saved rule ${record.taxName} (${countryCode}${subdivisionCode ? `-${subdivisionCode}` : ''} @ ${(record.rateBps / 100).toFixed(2)}% v${nextVersion})`,
    });
    return record;
  }

  public setTaxRuleActive(
    ruleId: string,
    active: boolean,
    actorUserId = 'admin'
  ): TaxRuleRecord {
    const rule = this.rules.get(ruleId);
    if (!rule) throw new Error(`Tax rule '${ruleId}' not found.`);
    rule.active = active;
    rule.version = (rule.version || 1) + 1;
    rule.updatedAt = new Date().toISOString();
    this.recordAudit({
      eventType: 'RULE_TOGGLED',
      level: 'LEVEL_2_ADMIN',
      actorUserId,
      businessId: null,
      jurisdictionCode: rule.countryCode,
      ruleVersion: rule.version,
      referenceId: rule.id,
      summary: `Rule '${rule.taxName}' (${rule.countryCode}) set to ${active ? 'ACTIVE' : 'INACTIVE'}`,
    });
    return rule;
  }

  public listTaxRules(): TaxRuleRecord[] {
    return Array.from(this.rules.values()).sort((a, b) =>
      `${a.countryCode}:${a.subdivisionCode || ''}:${a.productCategory}`.localeCompare(
        `${b.countryCode}:${b.subdivisionCode || ''}:${b.productCategory}`
      )
    );
  }

  public findMatchingRule(params: {
    countryCode: string;
    subdivisionCode?: string | null;
    localJurisdictionCode?: string | null;
    productCategory: TaxProductCategory;
  }): TaxRuleRecord | null {
    const country = normalizeCountryCode(params.countryCode);
    const sub = normalizeSubdivisionCode(params.subdivisionCode);
    const local = normalizeSubdivisionCode(params.localJurisdictionCode);
    const active = Array.from(this.rules.values()).filter(
      (r) => r.active && r.countryCode === country
    );
    if (active.length === 0) return null;

    const candidates = [
      (r: TaxRuleRecord) =>
        local &&
        (r.localJurisdictionCode || null) === local &&
        r.subdivisionCode === sub &&
        r.productCategory === params.productCategory,
      (r: TaxRuleRecord) =>
        local &&
        (r.localJurisdictionCode || null) === local &&
        r.subdivisionCode === sub &&
        r.productCategory === 'GENERAL',
      (r: TaxRuleRecord) =>
        !(r.localJurisdictionCode || null) &&
        r.subdivisionCode === sub &&
        r.productCategory === params.productCategory,
      (r: TaxRuleRecord) =>
        !(r.localJurisdictionCode || null) &&
        r.subdivisionCode === sub &&
        r.productCategory === 'GENERAL',
      (r: TaxRuleRecord) =>
        !(r.localJurisdictionCode || null) &&
        r.subdivisionCode === null &&
        r.productCategory === params.productCategory,
      (r: TaxRuleRecord) =>
        !(r.localJurisdictionCode || null) &&
        r.subdivisionCode === null &&
        r.productCategory === 'GENERAL',
    ];
    for (const pred of candidates) {
      const match = active.find(pred);
      if (match) return match;
    }
    return null;
  }

  // Module 8: Tax Exemption Management
  public submitExemption(params: {
    businessId: string;
    countryCode: string;
    customerTaxId?: string;
    productCategory?: TaxProductCategory | 'ALL';
    exemptionReason: string;
    certificateNumber: string;
    evidenceReference: string;
    expiresAt?: string;
    submittedByUserId: string;
  }): TaxExemptionRecord {
    if (!params.businessId.trim()) throw new Error('businessId is required.');
    const countryCode = assertSupportedJurisdiction(params.countryCode);
    const exemptionReason = params.exemptionReason.trim();
    const certificateNumber = params.certificateNumber.trim().toUpperCase();
    const evidenceReference = params.evidenceReference.trim();
    if (!exemptionReason) throw new Error('exemptionReason is required.');
    if (!certificateNumber) throw new Error('certificateNumber is required.');
    if (!evidenceReference) throw new Error('evidenceReference (document ID or filing link) is required.');
    const cleanTaxId = params.customerTaxId?.trim().toUpperCase() || null;
    if (cleanTaxId && !validateTaxIdFormat(cleanTaxId)) {
      throw new Error('customerTaxId must be 6-24 alphanumeric characters.');
    }
    const expiresAt = params.expiresAt?.trim()
      ? validateIsoDate(params.expiresAt, 'expiresAt')
      : null;

    const now = new Date().toISOString();
    const record: TaxExemptionRecord = {
      id: `txex_${crypto.randomBytes(6).toString('hex')}`,
      businessId: params.businessId.trim(),
      countryCode,
      customerTaxId: cleanTaxId,
      productCategory: params.productCategory || 'ALL',
      exemptionReason,
      certificateNumber,
      evidenceReference,
      expiresAt,
      status: 'PENDING',
      submittedByUserId: params.submittedByUserId,
      reviewedByUserId: null,
      reviewNotes: null,
      createdAt: now,
      updatedAt: now,
    };
    this.exemptions.set(record.id, record);
    this.recordAudit({
      eventType: 'EXEMPTION_SUBMITTED',
      level: 'LEVEL_3_BUSINESS',
      actorUserId: params.submittedByUserId,
      businessId: record.businessId,
      jurisdictionCode: countryCode,
      ruleVersion: null,
      referenceId: record.id,
      summary: `Submitted tax exemption certificate ${certificateNumber} (${countryCode})`,
    });
    return record;
  }

  public reviewExemption(params: {
    exemptionId: string;
    decision: 'APPROVED' | 'REVOKED';
    reviewedByUserId: string;
    reviewNotes?: string;
  }): TaxExemptionRecord {
    const rec = this.exemptions.get(params.exemptionId);
    if (!rec) throw new Error(`Tax exemption '${params.exemptionId}' not found.`);
    rec.status = params.decision;
    rec.reviewedByUserId = params.reviewedByUserId;
    rec.reviewNotes = params.reviewNotes?.trim() || null;
    rec.updatedAt = new Date().toISOString();
    this.recordAudit({
      eventType: 'EXEMPTION_REVIEWED',
      level: 'LEVEL_2_ADMIN',
      actorUserId: params.reviewedByUserId,
      businessId: rec.businessId,
      jurisdictionCode: rec.countryCode,
      ruleVersion: null,
      referenceId: rec.id,
      summary: `Exemption ${rec.certificateNumber} marked ${params.decision}`,
    });
    return rec;
  }

  public listExemptions(businessId?: string): TaxExemptionRecord[] {
    const all = Array.from(this.exemptions.values());
    const filtered = businessId ? all.filter((e) => e.businessId === businessId) : all;
    return filtered.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  private findApplicableApprovedExemption(params: {
    businessId?: string;
    countryCode: string;
    productCategory: TaxProductCategory;
    customerTaxId: string | null;
  }): TaxExemptionRecord | null {
    if (!this.policy.autoApplyApprovedExemptions) return null;
    const today = new Date().toISOString().slice(0, 10);
    for (const ex of this.exemptions.values()) {
      if (ex.status !== 'APPROVED') continue;
      if (ex.countryCode !== params.countryCode) continue;
      if (ex.expiresAt && ex.expiresAt < today) continue;
      if (ex.productCategory !== 'ALL' && ex.productCategory !== params.productCategory) continue;
      const matchesCustomer =
        ex.customerTaxId && params.customerTaxId && ex.customerTaxId === params.customerTaxId.toUpperCase();
      const matchesBusiness =
        !ex.customerTaxId && params.businessId && ex.businessId === params.businessId;
      if (matchesCustomer || matchesBusiness) {
        return ex;
      }
    }
    return null;
  }

  // Module 1: Calculate Tax
  public async calculateTax(params: TaxCalculationInput): Promise<TaxCalculationResult> {
    let countryCode: string;
    let subdivisionCode: string | null;
    let localJurisdictionCode: string | null;
    try {
      countryCode = normalizeCountryCode(params.countryCode);
      subdivisionCode = normalizeSubdivisionCode(params.subdivisionCode);
      localJurisdictionCode = normalizeSubdivisionCode(params.localJurisdictionCode);
    } catch (err: any) {
      this.recordFailedCalculation(params, 'INVALID_JURISDICTION', err?.message || 'Invalid jurisdiction');
      throw err;
    }

    const currency = (params.currency || '').trim().toUpperCase();
    if (!isTransferCurrencySupported(currency)) {
      const msg = `Unsupported currency '${params.currency}' for tax calculation.`;
      this.recordFailedCalculation(params, 'UNSUPPORTED_CURRENCY', msg);
      throw new Error(msg);
    }
    if (params.amountMinor <= 0n) {
      const msg = 'Tax calculation amountMinor must be strictly positive.';
      this.recordFailedCalculation(params, 'INVALID_AMOUNT', msg);
      throw new Error(msg);
    }

    const productCategory: TaxProductCategory = params.productCategory || 'GENERAL';
    const taxBehavior: TaxBehavior = params.taxBehavior || this.policy.defaultTaxBehavior;
    const cleanTaxId = params.customerTaxId?.trim() || null;
    if (cleanTaxId && !validateTaxIdFormat(cleanTaxId)) {
      const msg =
        'Customer Tax / VAT ID format is invalid (expected 6-24 alphanumeric characters).';
      this.recordFailedCalculation(params, 'INVALID_TAX_ID', msg);
      throw new Error(msg);
    }

    let ruleId: string | null = null;
    let ruleVersion = 1;
    let taxName: string;
    let taxType: TaxType;
    let providerCode: TaxProviderCode;
    let taxAuthority: string;
    let appliedRateBps: number;
    let reverseChargeApplied = false;
    let externalReference: string | undefined;

    if (this.partnerAdapter) {
      try {
        const ext = await this.partnerAdapter.calculateTax({
          ...params,
          countryCode,
          subdivisionCode: subdivisionCode || undefined,
          localJurisdictionCode: localJurisdictionCode || undefined,
          currency,
          productCategory,
          taxBehavior,
        });
        taxName = ext.taxName;
        taxType = ext.taxType;
        providerCode = this.partnerAdapter.providerCode;
        taxAuthority = ext.taxAuthority;
        appliedRateBps = ext.reverseChargeApplied ? 0 : ext.rateBps;
        reverseChargeApplied = ext.reverseChargeApplied;
        externalReference = ext.externalReference;
      } catch (err: any) {
        this.recordFailedCalculation(
          params,
          'EXTERNAL_PROVIDER_ERROR',
          err?.message || 'External tax adapter failed'
        );
        throw err;
      }
    } else {
      const rule = this.findMatchingRule({
        countryCode,
        subdivisionCode,
        localJurisdictionCode,
        productCategory,
      });
      if (!rule) {
        const scope = [countryCode, subdivisionCode, localJurisdictionCode].filter(Boolean).join('-');
        const msg = `TAX_JURISDICTION_NOT_CONFIGURED: No active tax rule or external tax engine is configured for ${scope} (${productCategory}). Add a rule in Looma Tax or connect a tax provider adapter.`;
        this.recordFailedCalculation(params, 'TAX_JURISDICTION_NOT_CONFIGURED', msg);
        throw new Error(msg);
      }
      ruleId = rule.id;
      ruleVersion = rule.version || 1;
      taxName = rule.taxName;
      taxType = rule.taxType;
      providerCode = rule.providerCode;
      taxAuthority = rule.taxAuthority;
      reverseChargeApplied = Boolean(
        rule.reverseChargeB2B &&
          (this.policy.requireVerifiedTaxIdForReverseCharge ? cleanTaxId : true)
      );
      appliedRateBps = reverseChargeApplied ? 0 : rule.rateBps;
    }

    const exemption = this.findApplicableApprovedExemption({
      businessId: params.businessId,
      countryCode,
      productCategory,
      customerTaxId: cleanTaxId,
    });

    let exemptionApplied = false;
    let exemptionId: string | undefined;
    let exemptionCertificateNumber: string | undefined;
    if (exemption) {
      exemptionApplied = true;
      exemptionId = exemption.id;
      exemptionCertificateNumber = exemption.certificateNumber;
      appliedRateBps = 0;
    }

    const { subtotalMinor, taxMinor, totalMinor } = computeTaxSplit(
      params.amountMinor,
      appliedRateBps,
      taxBehavior,
      this.policy.roundingMode
    );

    return {
      jurisdictionCode: countryCode,
      subdivisionCode,
      ...(localJurisdictionCode ? { localJurisdictionCode } : {}),
      currency,
      ruleId,
      ruleVersion,
      taxName,
      taxType,
      providerCode,
      taxAuthority,
      taxBehavior,
      appliedRateBps,
      reverseChargeApplied,
      ...(exemptionApplied
        ? { exemptionApplied, exemptionId, exemptionCertificateNumber }
        : {}),
      subtotalMinor: subtotalMinor.toString(),
      taxMinor: taxMinor.toString(),
      totalMinor: totalMinor.toString(),
      formattedSubtotal: formatExtendedMoney(subtotalMinor, currency),
      formattedTax: formatExtendedMoney(taxMinor, currency),
      formattedTotal: formatExtendedMoney(totalMinor, currency),
      ...(externalReference ? { externalReference } : {}),
    };
  }

  public async commitTaxTransaction(
    params: TaxCalculationInput & {
      businessId: string;
      reference?: string;
      actorUserId?: string;
    }
  ): Promise<TaxTransactionRecord> {
    if (!params.businessId.trim()) {
      throw new Error('businessId is required to commit a tax transaction.');
    }
    const calc = await this.calculateTax(params);
    const id = `txlog_${crypto.randomBytes(6).toString('hex')}`;
    const reference =
      params.reference?.trim() ||
      `LTAX-${calc.jurisdictionCode}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const record: TaxTransactionRecord = {
      ...calc,
      id,
      reference,
      businessId: params.businessId.trim(),
      customerTaxId: params.customerTaxId?.trim().toUpperCase() || null,
      status: 'COMMITTED',
      createdAt: new Date().toISOString(),
    };
    this.transactions.set(record.id, record);
    this.recordAudit({
      eventType: 'TRANSACTION_COMMITTED',
      level: 'LEVEL_3_BUSINESS',
      actorUserId: params.actorUserId || record.businessId,
      businessId: record.businessId,
      jurisdictionCode: record.jurisdictionCode,
      ruleVersion: record.ruleVersion || 1,
      referenceId: record.id,
      summary: `Committed ${record.reference}: ${record.formattedTax} ${record.taxName} (${(record.appliedRateBps / 100).toFixed(2)}%)`,
    });
    return record;
  }

  public reverseTaxTransaction(params: {
    transactionId: string;
    reason: string;
    businessId?: string;
    actorUserId?: string;
  }): TaxTransactionRecord {
    const tx = this.transactions.get(params.transactionId);
    if (!tx) throw new Error(`Tax transaction '${params.transactionId}' not found.`);
    if (params.businessId && tx.businessId !== params.businessId) {
      throw new Error('Forbidden: tax transaction belongs to another business.');
    }
    if (tx.status === 'REVERSED') {
      throw new Error(`Tax transaction '${tx.id}' is already reversed.`);
    }
    tx.status = 'REVERSED';
    tx.reversalReason = params.reason.trim() || 'Refund / Credit note';
    tx.reversedAt = new Date().toISOString();
    this.recordAudit({
      eventType: 'TRANSACTION_REVERSED',
      level: params.businessId ? 'LEVEL_3_BUSINESS' : 'LEVEL_2_ADMIN',
      actorUserId: params.actorUserId || tx.businessId,
      businessId: tx.businessId,
      jurisdictionCode: tx.jurisdictionCode,
      ruleVersion: tx.ruleVersion || 1,
      referenceId: tx.id,
      summary: `Reversed ${tx.reference}: ${tx.reversalReason}`,
    });
    return tx;
  }

  public listTransactions(businessId?: string): TaxTransactionRecord[] {
    const all = Array.from(this.transactions.values());
    const filtered = businessId ? all.filter((t) => t.businessId === businessId) : all;
    return filtered.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  public listFailedCalculations(businessId?: string): FailedTaxCalculationRecord[] {
    if (!businessId) return [...this.failedCalculations];
    return this.failedCalculations.filter((f) => f.businessId === businessId);
  }

  public listAuditTrail(filter?: {
    businessId?: string;
    level?: TaxGovernanceLevel;
  }): TaxAuditEventRecord[] {
    return this.auditTrail.filter((a) => {
      if (filter?.businessId && a.businessId !== filter.businessId) return false;
      if (filter?.level && a.level !== filter.level) return false;
      return true;
    });
  }

  // Module 4: Tax Invoice Engine & Credit Notes
  public async createTaxInvoice(params: {
    businessId: string;
    issuerName: string;
    issuerTaxId?: string;
    customerName: string;
    customerEmail?: string;
    customerTaxId?: string;
    countryCode: string;
    subdivisionCode?: string;
    currency: string;
    taxBehavior?: TaxBehavior;
    notes?: string;
    items: Array<{
      description: string;
      quantity: number;
      unitAmountMinor: bigint;
      productCategory?: TaxProductCategory;
    }>;
    actorUserId?: string;
  }): Promise<TaxInvoiceRecord> {
    if (!params.businessId.trim()) throw new Error('businessId is required.');
    const issuerName = params.issuerName.trim();
    const customerName = params.customerName.trim();
    if (!issuerName) throw new Error('issuerName is required.');
    if (!customerName) throw new Error('customerName is required.');
    if (!Array.isArray(params.items) || params.items.length === 0) {
      throw new Error('At least one invoice line item is required.');
    }

    const taxBehavior: TaxBehavior = params.taxBehavior || this.policy.defaultTaxBehavior;
    const computedItems: TaxInvoiceLineItem[] = [];
    let totalSubtotalMinor = 0n;
    let totalTaxMinor = 0n;
    let totalGrossMinor = 0n;
    let lastCalc: TaxCalculationResult | null = null;

    for (const rawItem of params.items) {
      const desc = rawItem.description?.trim();
      if (!desc) throw new Error('Each invoice line item requires a description.');
      if (!Number.isInteger(rawItem.quantity) || rawItem.quantity <= 0) {
        throw new Error('Item quantity must be a positive integer.');
      }
      if (rawItem.unitAmountMinor <= 0n) {
        throw new Error('Item unitAmountMinor must be strictly positive.');
      }
      const lineInputMinor = rawItem.unitAmountMinor * BigInt(rawItem.quantity);
      const calc = await this.calculateTax({
        countryCode: params.countryCode,
        subdivisionCode: params.subdivisionCode,
        currency: params.currency,
        amountMinor: lineInputMinor,
        productCategory: rawItem.productCategory || 'GENERAL',
        taxBehavior,
        customerTaxId: params.customerTaxId,
        businessId: params.businessId,
      });
      lastCalc = calc;
      totalSubtotalMinor += BigInt(calc.subtotalMinor);
      totalTaxMinor += BigInt(calc.taxMinor);
      totalGrossMinor += BigInt(calc.totalMinor);
      computedItems.push({
        description: desc,
        quantity: rawItem.quantity,
        unitAmountMinor: rawItem.unitAmountMinor.toString(),
        productCategory: rawItem.productCategory || 'GENERAL',
        lineSubtotalMinor: calc.subtotalMinor,
        lineTaxMinor: calc.taxMinor,
        lineTotalMinor: calc.totalMinor,
        appliedRateBps: calc.appliedRateBps,
      });
    }

    const baseCalc = lastCalc!;
    const invoiceNumber = `TINV-${baseCalc.jurisdictionCode}-${Date.now().toString().slice(-6)}${crypto
      .randomBytes(1)
      .toString('hex')
      .toUpperCase()}`;

    const committedTx = await this.commitTaxTransaction({
      businessId: params.businessId,
      countryCode: params.countryCode,
      subdivisionCode: params.subdivisionCode,
      currency: params.currency,
      amountMinor: taxBehavior === 'EXCLUSIVE' ? totalSubtotalMinor : totalGrossMinor,
      productCategory: params.items[0].productCategory || 'GENERAL',
      taxBehavior,
      customerTaxId: params.customerTaxId,
      reference: invoiceNumber,
      actorUserId: params.actorUserId,
    });

    const record: TaxInvoiceRecord = {
      id: `txinv_${crypto.randomBytes(6).toString('hex')}`,
      invoiceNumber,
      businessId: params.businessId.trim(),
      transactionId: committedTx.id,
      issuerName,
      issuerTaxId: params.issuerTaxId?.trim().toUpperCase() || null,
      customerName,
      customerEmail: params.customerEmail?.trim().toLowerCase() || null,
      customerTaxId: params.customerTaxId?.trim().toUpperCase() || null,
      countryCode: baseCalc.jurisdictionCode,
      subdivisionCode: baseCalc.subdivisionCode,
      currency: baseCalc.currency,
      taxBehavior,
      taxName: baseCalc.taxName,
      taxType: baseCalc.taxType,
      taxAuthority: baseCalc.taxAuthority,
      appliedRateBps: baseCalc.appliedRateBps,
      ruleVersion: baseCalc.ruleVersion || 1,
      reverseChargeApplied: baseCalc.reverseChargeApplied,
      exemptionCertificateNumber: baseCalc.exemptionCertificateNumber || null,
      subtotalMinor: totalSubtotalMinor.toString(),
      taxMinor: totalTaxMinor.toString(),
      totalMinor: totalGrossMinor.toString(),
      formattedSubtotal: formatExtendedMoney(totalSubtotalMinor, baseCalc.currency),
      formattedTax: formatExtendedMoney(totalTaxMinor, baseCalc.currency),
      formattedTotal: formatExtendedMoney(totalGrossMinor, baseCalc.currency),
      items: computedItems,
      notes: params.notes?.trim() || null,
      status: 'ISSUED',
      issuedAt: new Date().toISOString(),
    };
    this.taxInvoices.set(record.id, record);
    this.recordAudit({
      eventType: 'INVOICE_ISSUED',
      level: 'LEVEL_3_BUSINESS',
      actorUserId: params.actorUserId || record.businessId,
      businessId: record.businessId,
      jurisdictionCode: record.countryCode,
      ruleVersion: record.ruleVersion,
      referenceId: record.id,
      summary: `Issued tax invoice ${record.invoiceNumber} (${record.formattedTotal}, tax ${record.formattedTax})`,
    });
    return record;
  }

  public issueTaxCreditNote(params: {
    invoiceId: string;
    businessId?: string;
    reason: string;
    actorUserId?: string;
  }): TaxCreditNoteRecord {
    const invoice = this.taxInvoices.get(params.invoiceId);
    if (!invoice) throw new Error(`Tax invoice '${params.invoiceId}' not found.`);
    if (params.businessId && invoice.businessId !== params.businessId) {
      throw new Error('Forbidden: tax invoice belongs to another business.');
    }
    if (invoice.status === 'CREDITED') {
      throw new Error(`Tax invoice '${invoice.invoiceNumber}' has already been credited.`);
    }
    const reason = params.reason.trim() || 'Full tax credit note';

    invoice.status = 'CREDITED';
    if (invoice.transactionId) {
      const linked = this.transactions.get(invoice.transactionId);
      if (linked && linked.status === 'COMMITTED') {
        this.reverseTaxTransaction({
          transactionId: linked.id,
          reason: `Credit Note for ${invoice.invoiceNumber}: ${reason}`,
          businessId: invoice.businessId,
          actorUserId: params.actorUserId,
        });
      }
    }

    const creditNote: TaxCreditNoteRecord = {
      id: `txcn_${crypto.randomBytes(6).toString('hex')}`,
      creditNoteNumber: `TCN-${invoice.countryCode}-${Date.now().toString().slice(-6)}`,
      taxInvoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      businessId: invoice.businessId,
      countryCode: invoice.countryCode,
      currency: invoice.currency,
      subtotalCreditedMinor: invoice.subtotalMinor,
      taxCreditedMinor: invoice.taxMinor,
      totalCreditedMinor: invoice.totalMinor,
      formattedTotalCredited: invoice.formattedTotal,
      reason,
      issuedAt: new Date().toISOString(),
    };
    this.taxCreditNotes.set(creditNote.id, creditNote);
    this.recordAudit({
      eventType: 'CREDIT_NOTE_ISSUED',
      level: 'LEVEL_3_BUSINESS',
      actorUserId: params.actorUserId || invoice.businessId,
      businessId: invoice.businessId,
      jurisdictionCode: invoice.countryCode,
      ruleVersion: invoice.ruleVersion,
      referenceId: creditNote.id,
      summary: `Issued tax credit note ${creditNote.creditNoteNumber} against ${invoice.invoiceNumber}`,
    });
    return creditNote;
  }

  public getTaxInvoice(invoiceId: string): TaxInvoiceRecord | undefined {
    return this.taxInvoices.get(invoiceId);
  }

  public listTaxInvoices(businessId?: string): TaxInvoiceRecord[] {
    const all = Array.from(this.taxInvoices.values());
    const filtered = businessId ? all.filter((i) => i.businessId === businessId) : all;
    return filtered.sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));
  }

  public listTaxCreditNotes(businessId?: string): TaxCreditNoteRecord[] {
    const all = Array.from(this.taxCreditNotes.values());
    const filtered = businessId ? all.filter((c) => c.businessId === businessId) : all;
    return filtered.sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));
  }

  // Module 9: Withholding Tax (WHT) Engine
  public upsertWhtRule(params: {
    id?: string;
    countryCode: string;
    incomeType: WhtIncomeType;
    taxName: string;
    rateBps: number;
    taxAuthority: string;
    active?: boolean;
    actorUserId?: string;
  }): WhtRuleRecord {
    const countryCode = assertSupportedJurisdiction(params.countryCode);
    const taxName = params.taxName.trim();
    const taxAuthority = params.taxAuthority.trim();
    if (!taxName) throw new Error('WHT taxName is required.');
    if (!taxAuthority) throw new Error('WHT taxAuthority is required.');
    if (!Number.isInteger(params.rateBps) || params.rateBps < 0 || params.rateBps > 5000) {
      throw new Error('WHT rateBps must be an integer between 0 and 5000 (0.00% to 50.00%).');
    }

    const now = new Date().toISOString();
    const id = params.id?.trim() || `whtr_${crypto.randomBytes(6).toString('hex')}`;
    const existing = this.whtRules.get(id);
    const version = (existing?.version || 0) + 1;

    const record: WhtRuleRecord = {
      id,
      countryCode,
      incomeType: params.incomeType,
      taxName,
      rateBps: params.rateBps,
      taxAuthority,
      active: params.active !== false,
      version,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };
    this.whtRules.set(id, record);
    this.recordAudit({
      eventType: 'WHT_RULE_UPSERTED',
      level: 'LEVEL_2_ADMIN',
      actorUserId: params.actorUserId || 'admin',
      businessId: null,
      jurisdictionCode: countryCode,
      ruleVersion: version,
      referenceId: id,
      summary: `Saved WHT rule ${taxName} (${countryCode} ${params.incomeType} @ ${(params.rateBps / 100).toFixed(2)}%)`,
    });
    return record;
  }

  public setWhtRuleActive(ruleId: string, active: boolean, actorUserId = 'admin'): WhtRuleRecord {
    const rule = this.whtRules.get(ruleId);
    if (!rule) throw new Error(`WHT rule '${ruleId}' not found.`);
    rule.active = active;
    rule.version += 1;
    rule.updatedAt = new Date().toISOString();
    this.recordAudit({
      eventType: 'WHT_RULE_TOGGLED',
      level: 'LEVEL_2_ADMIN',
      actorUserId,
      businessId: null,
      jurisdictionCode: rule.countryCode,
      ruleVersion: rule.version,
      referenceId: rule.id,
      summary: `WHT rule ${rule.taxName} set to ${active ? 'ACTIVE' : 'INACTIVE'}`,
    });
    return rule;
  }

  public listWhtRules(): WhtRuleRecord[] {
    return Array.from(this.whtRules.values()).sort((a, b) =>
      `${a.countryCode}:${a.incomeType}`.localeCompare(`${b.countryCode}:${b.incomeType}`)
    );
  }

  public calculateAndIssueWhtCertificate(params: {
    businessId: string;
    vendorName: string;
    vendorTaxId: string;
    countryCode: string;
    incomeType: WhtIncomeType;
    currency: string;
    grossAmountMinor: bigint;
    paymentReference?: string;
    actorUserId?: string;
  }): WhtCertificateRecord {
    if (!params.businessId.trim()) throw new Error('businessId is required.');
    const vendorName = params.vendorName.trim();
    const vendorTaxId = params.vendorTaxId.trim().toUpperCase();
    if (!vendorName) throw new Error('vendorName is required.');
    if (!validateTaxIdFormat(vendorTaxId)) {
      throw new Error('vendorTaxId must be 6-24 alphanumeric characters.');
    }
    const countryCode = normalizeCountryCode(params.countryCode);
    const currency = params.currency.trim().toUpperCase();
    if (!isTransferCurrencySupported(currency)) {
      throw new Error(`Unsupported currency '${params.currency}' for WHT deduction.`);
    }
    if (params.grossAmountMinor <= 0n) {
      throw new Error('grossAmountMinor must be strictly positive.');
    }

    const rule = Array.from(this.whtRules.values()).find(
      (r) => r.active && r.countryCode === countryCode && r.incomeType === params.incomeType
    );
    if (!rule) {
      throw new Error(
        `WHT_RULE_NOT_CONFIGURED: No active withholding tax rule is configured for ${countryCode} (${params.incomeType}). Configure the statutory WHT rule before deducting.`
      );
    }

    const whtAmountMinor = computeRoundedDivision(
      params.grossAmountMinor * BigInt(rule.rateBps),
      10000n,
      this.policy.roundingMode
    );
    const netPayableMinor = params.grossAmountMinor - whtAmountMinor;

    const record: WhtCertificateRecord = {
      id: `whtc_${crypto.randomBytes(6).toString('hex')}`,
      certificateNumber: `WHT-${countryCode}-${Date.now().toString().slice(-6)}${crypto
        .randomBytes(1)
        .toString('hex')
        .toUpperCase()}`,
      businessId: params.businessId.trim(),
      vendorName,
      vendorTaxId,
      countryCode,
      incomeType: params.incomeType,
      currency,
      grossAmountMinor: params.grossAmountMinor.toString(),
      whtRateBps: rule.rateBps,
      whtAmountMinor: whtAmountMinor.toString(),
      netPayableMinor: netPayableMinor.toString(),
      formattedGross: formatExtendedMoney(params.grossAmountMinor, currency),
      formattedWht: formatExtendedMoney(whtAmountMinor, currency),
      formattedNetPayable: formatExtendedMoney(netPayableMinor, currency),
      taxAuthority: rule.taxAuthority,
      ruleId: rule.id,
      ruleVersion: rule.version,
      paymentReference: params.paymentReference?.trim() || null,
      issuedAt: new Date().toISOString(),
    };
    this.whtCertificates.set(record.id, record);
    this.recordAudit({
      eventType: 'WHT_CERTIFICATE_ISSUED',
      level: 'LEVEL_3_BUSINESS',
      actorUserId: params.actorUserId || record.businessId,
      businessId: record.businessId,
      jurisdictionCode: countryCode,
      ruleVersion: rule.version,
      referenceId: record.id,
      summary: `Issued WHT certificate ${record.certificateNumber}: withheld ${record.formattedWht} (${(rule.rateBps / 100).toFixed(2)}%)`,
    });
    return record;
  }

  public getWhtCertificate(certId: string): WhtCertificateRecord | undefined {
    return this.whtCertificates.get(certId);
  }

  public listWhtCertificates(businessId?: string): WhtCertificateRecord[] {
    const all = Array.from(this.whtCertificates.values());
    const filtered = businessId ? all.filter((c) => c.businessId === businessId) : all;
    return filtered.sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));
  }

  // Module 5: Tax Reporting Engine (Liability Summary + Daily/Monthly/Quarterly/Annual + CSV)
  public getTaxLiabilityReport(businessId?: string) {
    const txs = this.listTransactions(businessId);
    const buckets = new Map<
      string,
      {
        jurisdictionCode: string;
        subdivisionCode: string | null;
        currency: string;
        taxAuthority: string;
        committedCount: number;
        reversedCount: number;
        netSubtotalMinor: bigint;
        netTaxLiabilityMinor: bigint;
      }
    >();

    for (const tx of txs) {
      const key = `${tx.jurisdictionCode}:${tx.subdivisionCode || ''}:${tx.currency}`;
      const existing = buckets.get(key) || {
        jurisdictionCode: tx.jurisdictionCode,
        subdivisionCode: tx.subdivisionCode,
        currency: tx.currency,
        taxAuthority: tx.taxAuthority,
        committedCount: 0,
        reversedCount: 0,
        netSubtotalMinor: 0n,
        netTaxLiabilityMinor: 0n,
      };
      if (tx.status === 'COMMITTED') {
        existing.committedCount += 1;
        existing.netSubtotalMinor += BigInt(tx.subtotalMinor);
        existing.netTaxLiabilityMinor += BigInt(tx.taxMinor);
      } else {
        existing.reversedCount += 1;
      }
      buckets.set(key, existing);
    }

    const jurisdictions = Array.from(buckets.values()).map((b) => ({
      jurisdictionCode: b.jurisdictionCode,
      subdivisionCode: b.subdivisionCode,
      currency: b.currency,
      taxAuthority: b.taxAuthority,
      committedCount: b.committedCount,
      reversedCount: b.reversedCount,
      netSubtotalMinor: b.netSubtotalMinor.toString(),
      netTaxLiabilityMinor: b.netTaxLiabilityMinor.toString(),
      formattedNetSubtotal: formatExtendedMoney(b.netSubtotalMinor, b.currency),
      formattedNetTaxLiability: formatExtendedMoney(b.netTaxLiabilityMinor, b.currency),
    }));

    return {
      generatedAt: new Date().toISOString(),
      totalTransactions: txs.length,
      jurisdictions,
    };
  }

  public getPeriodTaxReport(params: { businessId?: string; period: TaxReportPeriod }) {
    const txs = this.listTransactions(params.businessId);
    const whts = this.listWhtCertificates(params.businessId);

    const buckets = new Map<
      string,
      {
        periodLabel: string;
        jurisdictionCode: string;
        currency: string;
        taxAuthority: string;
        committedCount: number;
        reversedCount: number;
        exemptCount: number;
        netSubtotalMinor: bigint;
        consumptionTaxMinor: bigint;
        whtDeductedMinor: bigint;
      }
    >();

    for (const tx of txs) {
      const periodLabel = formatPeriodBucket(tx.createdAt, params.period);
      const key = `${periodLabel}:${tx.jurisdictionCode}:${tx.currency}`;
      const row = buckets.get(key) || {
        periodLabel,
        jurisdictionCode: tx.jurisdictionCode,
        currency: tx.currency,
        taxAuthority: tx.taxAuthority,
        committedCount: 0,
        reversedCount: 0,
        exemptCount: 0,
        netSubtotalMinor: 0n,
        consumptionTaxMinor: 0n,
        whtDeductedMinor: 0n,
      };
      if (tx.status === 'COMMITTED') {
        row.committedCount += 1;
        if (tx.exemptionApplied || tx.reverseChargeApplied) row.exemptCount += 1;
        row.netSubtotalMinor += BigInt(tx.subtotalMinor);
        row.consumptionTaxMinor += BigInt(tx.taxMinor);
      } else {
        row.reversedCount += 1;
      }
      buckets.set(key, row);
    }

    for (const cert of whts) {
      const periodLabel = formatPeriodBucket(cert.issuedAt, params.period);
      const key = `${periodLabel}:${cert.countryCode}:${cert.currency}`;
      const row = buckets.get(key) || {
        periodLabel,
        jurisdictionCode: cert.countryCode,
        currency: cert.currency,
        taxAuthority: cert.taxAuthority,
        committedCount: 0,
        reversedCount: 0,
        exemptCount: 0,
        netSubtotalMinor: 0n,
        consumptionTaxMinor: 0n,
        whtDeductedMinor: 0n,
      };
      row.whtDeductedMinor += BigInt(cert.whtAmountMinor);
      buckets.set(key, row);
    }

    const rows = Array.from(buckets.values())
      .sort((a, b) => b.periodLabel.localeCompare(a.periodLabel) || a.jurisdictionCode.localeCompare(b.jurisdictionCode))
      .map((r) => ({
        periodLabel: r.periodLabel,
        jurisdictionCode: r.jurisdictionCode,
        currency: r.currency,
        taxAuthority: r.taxAuthority,
        committedCount: r.committedCount,
        reversedCount: r.reversedCount,
        exemptCount: r.exemptCount,
        netSubtotalMinor: r.netSubtotalMinor.toString(),
        consumptionTaxMinor: r.consumptionTaxMinor.toString(),
        whtDeductedMinor: r.whtDeductedMinor.toString(),
        formattedNetSubtotal: formatExtendedMoney(r.netSubtotalMinor, r.currency),
        formattedConsumptionTax: formatExtendedMoney(r.consumptionTaxMinor, r.currency),
        formattedWhtDeducted: formatExtendedMoney(r.whtDeductedMinor, r.currency),
      }));

    return {
      generatedAt: new Date().toISOString(),
      period: params.period,
      rows,
    };
  }

  public exportTaxReportCsv(businessId?: string, period: TaxReportPeriod = 'MONTHLY'): string {
    const txs = this.listTransactions(businessId);
    const periodSummary = this.getPeriodTaxReport({ businessId, period });
    const lines: string[] = [
      [
        'RecordType',
        'PeriodOrTimestamp',
        'Reference',
        'BusinessId',
        'Jurisdiction',
        'Currency',
        'TaxName',
        'RateBps',
        'Subtotal',
        'TaxAmount',
        'TotalOrWht',
        'Status',
      ].join(','),
    ];

    for (const r of periodSummary.rows) {
      lines.push(
        [
          escapeCsvCell('PERIOD_SUMMARY'),
          escapeCsvCell(r.periodLabel),
          escapeCsvCell(`${period}:${r.jurisdictionCode}`),
          escapeCsvCell(businessId || 'PLATFORM_ALL'),
          escapeCsvCell(r.jurisdictionCode),
          escapeCsvCell(r.currency),
          escapeCsvCell(r.taxAuthority),
          escapeCsvCell(''),
          escapeCsvCell(r.formattedNetSubtotal),
          escapeCsvCell(r.formattedConsumptionTax),
          escapeCsvCell(r.formattedWhtDeducted),
          escapeCsvCell(`${r.committedCount} committed / ${r.reversedCount} reversed`),
        ].join(',')
      );
    }

    for (const tx of txs) {
      lines.push(
        [
          escapeCsvCell('TAX_TRANSACTION'),
          escapeCsvCell(tx.createdAt),
          escapeCsvCell(tx.reference),
          escapeCsvCell(tx.businessId),
          escapeCsvCell(`${tx.jurisdictionCode}${tx.subdivisionCode ? `-${tx.subdivisionCode}` : ''}`),
          escapeCsvCell(tx.currency),
          escapeCsvCell(tx.taxName),
          escapeCsvCell(tx.appliedRateBps),
          escapeCsvCell(tx.formattedSubtotal),
          escapeCsvCell(tx.formattedTax),
          escapeCsvCell(tx.formattedTotal),
          escapeCsvCell(tx.status),
        ].join(',')
      );
    }

    return lines.join('\n');
  }

  // Module 10: Tax Reconciliation
  public runTaxReconciliation(params: {
    paymentIntents: Array<{
      id: string;
      reference: string;
      merchantBusinessId?: string;
      status: string;
      amountMinor: string | bigint;
      currency: string;
    }>;
    businessId?: string;
    actorUserId?: string;
  }): TaxReconciliationRunRecord {
    const scopedPayments = params.paymentIntents.filter(
      (pi) =>
        (!params.businessId || pi.merchantBusinessId === params.businessId) &&
        (pi.status === 'SUCCEEDED' || pi.status === 'PAID' || pi.status === 'REFUNDED')
    );
    const scopedTxs = this.listTransactions(params.businessId);
    const whts = this.listWhtCertificates(params.businessId);

    const txByRef = new Map<string, TaxTransactionRecord>();
    for (const tx of scopedTxs) {
      txByRef.set(tx.reference, tx);
    }
    const matchedRefs = new Set<string>();
    const items: TaxReconciliationItem[] = [];
    let matchedCount = 0;
    let varianceCount = 0;

    for (const pi of scopedPayments) {
      const tx = txByRef.get(pi.reference);
      if (!tx) {
        varianceCount += 1;
        items.push({
          reference: pi.reference,
          currency: pi.currency,
          paymentAmountMinor: String(pi.amountMinor),
          committedTaxMinor: '0',
          status: 'UNCOMMITTED_TAX',
          detail: `Succeeded/refunded payment ${pi.reference} has no matching committed tax ledger entry.`,
        });
        continue;
      }
      matchedRefs.add(pi.reference);
      if (pi.status === 'REFUNDED' && tx.status !== 'REVERSED') {
        varianceCount += 1;
        items.push({
          reference: pi.reference,
          currency: pi.currency,
          paymentAmountMinor: String(pi.amountMinor),
          committedTaxMinor: tx.taxMinor,
          status: 'REVERSED_VARIANCE',
          detail: `Payment ${pi.reference} is REFUNDED, but tax transaction ${tx.id} is still ${tx.status}.`,
        });
      } else {
        matchedCount += 1;
        items.push({
          reference: pi.reference,
          currency: pi.currency,
          paymentAmountMinor: String(pi.amountMinor),
          committedTaxMinor: tx.taxMinor,
          status: 'MATCHED',
          detail: `Payment & tax ledger reconciled (${tx.taxName} ${tx.formattedTax}).`,
        });
      }
    }

    for (const tx of scopedTxs) {
      if (!matchedRefs.has(tx.reference)) {
        // Standalone committed tax entries not bound to a hosted payment intent are noted for audit review
        items.push({
          reference: tx.reference,
          currency: tx.currency,
          paymentAmountMinor: tx.totalMinor,
          committedTaxMinor: tx.taxMinor,
          status: 'TAX_WITHOUT_PAYMENT',
          detail: `Standalone tax entry ${tx.reference} (${tx.status}) recorded directly in Looma Tax.`,
        });
      }
    }

    const run: TaxReconciliationRunRecord = {
      id: `txrec_${crypto.randomBytes(6).toString('hex')}`,
      businessId: params.businessId || null,
      ranByUserId: params.actorUserId || 'system',
      ranAt: new Date().toISOString(),
      paymentCountChecked: scopedPayments.length,
      taxTransactionsChecked: scopedTxs.length,
      whtCertificatesCount: whts.length,
      matchedCount,
      varianceCount,
      status: varianceCount === 0 ? 'RECONCILED' : 'VARIANCES_FOUND',
      items: items.slice(0, 100),
    };
    this.reconciliationRuns.unshift(run);
    if (this.reconciliationRuns.length > 50) {
      this.reconciliationRuns.length = 50;
    }
    this.recordAudit({
      eventType: 'RECONCILIATION_RUN',
      level: params.businessId ? 'LEVEL_3_BUSINESS' : 'LEVEL_2_ADMIN',
      actorUserId: run.ranByUserId,
      businessId: run.businessId,
      jurisdictionCode: null,
      ruleVersion: null,
      referenceId: run.id,
      summary: `Reconciliation completed: ${matchedCount} matched, ${varianceCount} variances`,
    });
    return run;
  }

  public listReconciliationRuns(businessId?: string): TaxReconciliationRunRecord[] {
    if (!businessId) return [...this.reconciliationRuns];
    return this.reconciliationRuns.filter((r) => r.businessId === businessId);
  }

  // Module 11: Tax Calendar & Notifications (Zero Hardcoded Deadlines)
  public upsertCalendarDeadline(params: {
    id?: string;
    countryCode: string;
    filingType: TaxFilingType;
    frequency: TaxReportPeriod;
    dueDate: string;
    authority: string;
    businessId?: string | null;
    status?: 'UPCOMING' | 'FILED';
    notes?: string;
    actorUserId?: string;
    level?: TaxGovernanceLevel;
  }): TaxCalendarDeadlineRecord {
    const countryCode = assertSupportedJurisdiction(params.countryCode);
    const jur = listSupportedTaxJurisdictions().find((j) => j.code === countryCode);
    const dueDate = validateIsoDate(params.dueDate, 'dueDate');
    const authority = params.authority.trim();
    if (!authority) throw new Error('Tax authority is required for calendar deadline.');

    const now = new Date().toISOString();
    const id = params.id?.trim() || `txcal_${crypto.randomBytes(6).toString('hex')}`;
    const existing = this.calendarDeadlines.get(id);
    const record: TaxCalendarDeadlineRecord = {
      id,
      countryCode,
      jurisdictionName: jur?.name || countryCode,
      filingType: params.filingType,
      frequency: params.frequency,
      dueDate,
      authority,
      businessId: params.businessId?.trim() || null,
      status: params.status === 'FILED' ? 'FILED' : 'UPCOMING',
      notes: params.notes?.trim() || null,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };
    this.calendarDeadlines.set(id, record);
    this.recordAudit({
      eventType: 'CALENDAR_DEADLINE_UPSERTED',
      level: params.level || 'LEVEL_2_ADMIN',
      actorUserId: params.actorUserId || 'admin',
      businessId: record.businessId,
      jurisdictionCode: countryCode,
      ruleVersion: null,
      referenceId: id,
      summary: `Scheduled ${record.filingType} deadline for ${countryCode} due ${dueDate} (${authority})`,
    });
    return record;
  }

  public listCalendarDeadlines(businessId?: string): TaxCalendarDeadlineRecord[] {
    const all = Array.from(this.calendarDeadlines.values()).filter(
      (d) => !businessId || !d.businessId || d.businessId === businessId
    );
    return all.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }

  public evaluateCalendarNotifications(params?: {
    businessId?: string;
    asOfDate?: string;
    warnWithinDays?: number;
  }): TaxNotificationRecord[] {
    const asOfStr = params?.asOfDate
      ? validateIsoDate(params.asOfDate, 'asOfDate')
      : new Date().toISOString().slice(0, 10);
    const asOfMs = Date.parse(`${asOfStr}T00:00:00Z`);
    const warnDays = params?.warnWithinDays ?? 14;

    const notifications: TaxNotificationRecord[] = [];
    for (const d of this.listCalendarDeadlines(params?.businessId)) {
      if (d.status === 'FILED') continue;
      const dueMs = Date.parse(`${d.dueDate}T00:00:00Z`);
      const daysUntilDue = Math.round((dueMs - asOfMs) / 86_400_000);
      const severity: TaxNotificationRecord['severity'] =
        daysUntilDue < 0 ? 'OVERDUE' : daysUntilDue <= warnDays ? 'DUE_SOON' : 'UPCOMING';
      const message =
        daysUntilDue < 0
          ? `${d.filingType} for ${d.countryCode} (${d.authority}) is ${Math.abs(daysUntilDue)} day(s) OVERDUE (was due ${d.dueDate}).`
          : daysUntilDue === 0
          ? `${d.filingType} for ${d.countryCode} (${d.authority}) is DUE TODAY (${d.dueDate}).`
          : `${d.filingType} for ${d.countryCode} (${d.authority}) is due in ${daysUntilDue} day(s) on ${d.dueDate}.`;
      notifications.push({
        deadlineId: d.id,
        countryCode: d.countryCode,
        filingType: d.filingType,
        dueDate: d.dueDate,
        daysUntilDue,
        severity,
        message,
        authority: d.authority,
      });
    }
    return notifications;
  }

  // Module 12: Tax Filing Integration (Zero Silent Fallback: throws BLOCKED_BY_PROVIDER when adapter absent)
  public async submitElectronicFiling(params: {
    businessId: string;
    countryCode: string;
    filingType: TaxFilingType;
    periodLabel: string;
    taxAuthority: string;
    currency: string;
    submittedByUserId: string;
  }): Promise<TaxFilingSubmissionRecord> {
    if (!params.businessId.trim()) throw new Error('businessId is required.');
    const countryCode = assertSupportedJurisdiction(params.countryCode);
    const periodLabel = params.periodLabel.trim();
    const taxAuthority = params.taxAuthority.trim();
    const currency = params.currency.trim().toUpperCase();
    if (!periodLabel) throw new Error('periodLabel is required (e.g. 2026-12 or 2026-Q4).');
    if (!taxAuthority) throw new Error('taxAuthority is required.');
    if (!isTransferCurrencySupported(currency)) {
      throw new Error(`Unsupported filing currency '${params.currency}'.`);
    }

    const report = this.getPeriodTaxReport({ businessId: params.businessId, period: 'MONTHLY' });
    let taxPayableMinor = 0n;
    let whtPayableMinor = 0n;
    for (const r of report.rows) {
      if (r.jurisdictionCode === countryCode && r.currency === currency) {
        taxPayableMinor += BigInt(r.consumptionTaxMinor);
        whtPayableMinor += BigInt(r.whtDeductedMinor);
      }
    }

    const totalPayable = taxPayableMinor + whtPayableMinor;
    const now = new Date().toISOString();
    const id = `txfil_${crypto.randomBytes(6).toString('hex')}`;

    if (!this.filingAdapter) {
      const blockedMsg = `BLOCKED_BY_PROVIDER: Electronic tax filing for ${countryCode} (${taxAuthority}) requires an authorized government or third-party filing adapter (e.g. GRA E-VAT, FIRS TaxPro-Max, KRA eTIMS, Avalara Returns).`;
      const blockedRecord: TaxFilingSubmissionRecord = {
        id,
        businessId: params.businessId.trim(),
        countryCode,
        filingType: params.filingType,
        periodLabel,
        taxAuthority,
        currency,
        taxPayableMinor: taxPayableMinor.toString(),
        whtPayableMinor: whtPayableMinor.toString(),
        formattedTotalPayable: formatExtendedMoney(totalPayable, currency),
        status: 'BLOCKED_BY_PROVIDER',
        externalFilingId: null,
        errorMessage: blockedMsg,
        submittedByUserId: params.submittedByUserId,
        submittedAt: now,
      };
      this.filingSubmissions.set(id, blockedRecord);
      this.recordAudit({
        eventType: 'FILING_SUBMITTED',
        level: 'LEVEL_2_ADMIN',
        actorUserId: params.submittedByUserId,
        businessId: blockedRecord.businessId,
        jurisdictionCode: countryCode,
        ruleVersion: null,
        referenceId: id,
        summary: `Electronic filing blocked (${countryCode} ${periodLabel}): no live filing adapter configured`,
      });
      throw new Error(blockedMsg);
    }

    const receipt = await this.filingAdapter.submitFiling({
      countryCode,
      filingType: params.filingType,
      periodLabel,
      taxAuthority,
      currency,
      taxPayableMinor,
      whtPayableMinor,
    });

    const record: TaxFilingSubmissionRecord = {
      id,
      businessId: params.businessId.trim(),
      countryCode,
      filingType: params.filingType,
      periodLabel,
      taxAuthority,
      currency,
      taxPayableMinor: taxPayableMinor.toString(),
      whtPayableMinor: whtPayableMinor.toString(),
      formattedTotalPayable: formatExtendedMoney(totalPayable, currency),
      status: 'SUBMITTED',
      externalFilingId: receipt.externalFilingId,
      errorMessage: null,
      submittedByUserId: params.submittedByUserId,
      submittedAt: receipt.acceptedAt || now,
    };
    this.filingSubmissions.set(id, record);
    this.recordAudit({
      eventType: 'FILING_SUBMITTED',
      level: 'LEVEL_2_ADMIN',
      actorUserId: params.submittedByUserId,
      businessId: record.businessId,
      jurisdictionCode: countryCode,
      ruleVersion: null,
      referenceId: id,
      summary: `Submitted ${record.filingType} (${periodLabel}) -> externalId ${receipt.externalFilingId}`,
    });
    return record;
  }

  public listFilingSubmissions(businessId?: string): TaxFilingSubmissionRecord[] {
    const all = Array.from(this.filingSubmissions.values());
    const filtered = businessId ? all.filter((f) => f.businessId === businessId) : all;
    return filtered.sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
  }

  public exportState(): SerializedLoomaTaxState {
    return {
      rules: Array.from(this.rules.entries()),
      transactions: Array.from(this.transactions.entries()),
      policy: this.policy,
      providerIntegrations: Array.from(this.providerIntegrations.entries()),
      exemptions: Array.from(this.exemptions.entries()),
      whtRules: Array.from(this.whtRules.entries()),
      whtCertificates: Array.from(this.whtCertificates.entries()),
      taxInvoices: Array.from(this.taxInvoices.entries()),
      taxCreditNotes: Array.from(this.taxCreditNotes.entries()),
      calendarDeadlines: Array.from(this.calendarDeadlines.entries()),
      filingSubmissions: Array.from(this.filingSubmissions.entries()),
      reconciliationRuns: this.reconciliationRuns,
      failedCalculations: this.failedCalculations,
      auditTrail: this.auditTrail,
      webhookConfigs: Array.from(this.webhookConfigs.entries()),
    };
  }

  public hydrateState(state: SerializedLoomaTaxState | undefined): void {
    this.rules = new Map(state?.rules || []);
    this.transactions = new Map(state?.transactions || []);
    this.policy = state?.policy ? { ...defaultPolicy(), ...state.policy } : defaultPolicy();
    this.providerIntegrations = new Map(state?.providerIntegrations || []);
    this.exemptions = new Map(state?.exemptions || []);
    this.whtRules = new Map(state?.whtRules || []);
    this.whtCertificates = new Map(state?.whtCertificates || []);
    this.taxInvoices = new Map(state?.taxInvoices || []);
    this.taxCreditNotes = new Map(state?.taxCreditNotes || []);
    this.calendarDeadlines = new Map(state?.calendarDeadlines || []);
    this.filingSubmissions = new Map(state?.filingSubmissions || []);
    this.reconciliationRuns = Array.isArray(state?.reconciliationRuns) ? [...state.reconciliationRuns] : [];
    this.failedCalculations = Array.isArray(state?.failedCalculations) ? [...state.failedCalculations] : [];
    this.auditTrail = Array.isArray(state?.auditTrail) ? [...state.auditTrail] : [];
    this.webhookConfigs = new Map(state?.webhookConfigs || []);
  }
}

export const loomaTaxService = new LoomaTaxService();
