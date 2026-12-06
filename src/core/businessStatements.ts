// LOOMA PAY — Business Financial Reporting & Statements Engine
// Derives all balances, opening/closing reconciliations, running balances, payment-to-payout
// attribution, multi-currency summaries, and PDF/CSV/XLSX exports strictly from Looma Pay's
// immutable double-entry ledger (`DoubleEntryLedgerEngine`), enriched with linked records.

import crypto from 'crypto';
import { formatExtendedMoney } from './currencies';
import type { JournalEntryRecord, LedgerAccountRecord } from './ledger';
import type { LoomaPayPlatformService, PaymentIntentRecord, PayoutRecord, TransactionRecord } from './platform';
import type { DisputeRecord, RiskComplianceDisputesService } from './riskAndDisputes';
import type { FxConversionRecord, FxEngineService } from './fx';
import type { LoomaTaxService, TaxTransactionRecord, WhtCertificateRecord } from './loomaTax';
import { buildXlsxWorkbookBuffer, type XlsxWorksheetInput } from './xlsxBuilder';

export type StatementReportType =
  | 'MONTHLY'
  | 'DAILY'
  | 'CUSTOM'
  | 'PAYOUT_STATEMENT'
  | 'FEE_STATEMENT'
  | 'TAX_STATEMENT'
  | 'REFUND_DISPUTE'
  | 'MULTI_CURRENCY';

export const STATEMENT_REPORT_TYPES: readonly StatementReportType[] = [
  'MONTHLY',
  'DAILY',
  'CUSTOM',
  'PAYOUT_STATEMENT',
  'FEE_STATEMENT',
  'TAX_STATEMENT',
  'REFUND_DISPUTE',
  'MULTI_CURRENCY',
];

export type StatementTransactionCategory =
  | 'PAYMENT'
  | 'PAYOUT'
  | 'REFUND'
  | 'PARTIAL_REFUND'
  | 'DISPUTE'
  | 'CHARGEBACK'
  | 'DISPUTE_REVERSAL'
  | 'PROCESSING_FEE'
  | 'PAYOUT_FEE'
  | 'ADJUSTMENT'
  | 'CURRENCY_CONVERSION'
  | 'TRANSFER'
  | 'REVERSAL'
  | 'RESERVE'
  | 'RESERVE_RELEASE';

export const STATEMENT_TRANSACTION_CATEGORIES: readonly StatementTransactionCategory[] = [
  'PAYMENT',
  'PAYOUT',
  'REFUND',
  'PARTIAL_REFUND',
  'DISPUTE',
  'CHARGEBACK',
  'DISPUTE_REVERSAL',
  'PROCESSING_FEE',
  'PAYOUT_FEE',
  'ADJUSTMENT',
  'CURRENCY_CONVERSION',
  'TRANSFER',
  'REVERSAL',
  'RESERVE',
  'RESERVE_RELEASE',
];

export type RefundTrackStatus = 'NONE' | 'PARTIALLY_REFUNDED' | 'FULLY_REFUNDED' | 'IS_REFUND';

export interface BusinessStatementHeader {
  statementId: string;
  businessId: string;
  merchantId: string;
  businessName: string;
  legalEntityName: string;
  logoUrl: string | null;
  billingAddress: string | null;
  tin: string | null;
  accountCurrency: string;
  currenciesCovered: string[];
  reportType: StatementReportType;
  periodLabel: string;
  periodStart: string;
  periodEnd: string;
  generatedAt: string;
  ledgerSource: 'IMMUTABLE_DOUBLE_ENTRY_LEDGER';
}

export interface CurrencyStatementSummary {
  currency: string;
  ledgerAccountIds: string[];
  ledgerCodes: string[];
  openingBalanceMinor: string;
  closingBalanceMinor: string;
  availableBalanceMinor: string;
  pendingBalanceMinor: string;
  reservedBalanceMinor: string;
  totalCreditsMinor: string;
  totalDebitsMinor: string;
  netAccountActivityMinor: string;
  totalSuccessfulPaymentsMinor: string;
  totalRefundsMinor: string;
  totalDisputesMinor: string;
  totalPaymentFeesMinor: string;
  totalPayoutFeesMinor: string;
  totalPayoutsMinor: string;
  totalAdjustmentsMinor: string;
  formattedOpeningBalance: string;
  formattedClosingBalance: string;
  formattedAvailableBalance: string;
  formattedPendingBalance: string;
  formattedReservedBalance: string;
  formattedTotalCredits: string;
  formattedTotalDebits: string;
  formattedNetAccountActivity: string;
  formattedTotalSuccessfulPayments: string;
  formattedTotalRefunds: string;
  formattedTotalDisputes: string;
  formattedTotalPaymentFees: string;
  formattedTotalPayoutFees: string;
  formattedTotalPayouts: string;
  formattedTotalAdjustments: string;
  transactionCount: number;
  paidTransactionsCount: number;
  failedTransactionsCount: number;
  categoryCounts: Record<StatementTransactionCategory, number>;
  reconciliation: {
    formula: 'Opening Balance + Credits - Debits = Closing Balance';
    expectedClosingMinor: string;
    actualClosingMinor: string;
    discrepancyMinor: string;
    reconciled: boolean;
  };
}

export interface StatementTransactionRow {
  transactionId: string;
  journalEntryId: string;
  journalEntryNumber: string;
  reference: string;
  category: StatementTransactionCategory;
  customerName: string;
  customerEmail: string;
  description: string;
  paymentMethod: string;
  paymentProvider: string;
  paymentDateTime: string;
  settlementDate: string;
  payoutId: string;
  currency: string;
  grossAmountMinor: string;
  feeAmountMinor: string;
  creditMinor: string;
  debitMinor: string;
  netLedgerImpactMinor: string;
  balanceAfterMinor: string;
  formattedGrossAmount: string;
  formattedFeeAmount: string;
  formattedNetLedgerImpact: string;
  formattedBalanceAfter: string;
  refundStatus: RefundTrackStatus;
  status: string;
  metadata: Record<string, string>;
}

export interface PayoutContributingPayment {
  transactionId: string;
  journalEntryNumber: string;
  paymentReference: string;
  paymentIntentId: string;
  customerName: string;
  paymentDate: string;
  grossMinor: string;
  feeMinor: string;
  netMinor: string;
  allocatedMinor: string;
  formattedAllocated: string;
  sharePct: string;
}

export interface PayoutReconciliationGroup {
  payoutId: string;
  payoutReference: string;
  currency: string;
  payoutAmountMinor: string;
  formattedPayoutAmount: string;
  feeMinor: string;
  formattedFee: string;
  destinationLabel: string;
  payoutDate: string;
  status: string;
  allocatedTotalMinor: string;
  formattedAllocatedTotal: string;
  unallocatedGapMinor: string;
  reconciled: boolean;
  contributingPayments: PayoutContributingPayment[];
}

export interface DisputeStatementRecord {
  disputeId: string;
  paymentIntentId: string;
  currency: string;
  amountMinor: string;
  formattedAmount: string;
  chargebackFeeMinor: string;
  reason: string;
  status: string;
  evidenceDueBy: string;
  createdAt: string;
  resolvedAt: string | null;
}

export interface TaxStatementSummaryRow {
  jurisdictionCode: string;
  currency: string;
  taxableSalesMinor: string;
  consumptionTaxMinor: string;
  whtDeductedMinor: string;
  formattedTaxableSales: string;
  formattedConsumptionTax: string;
  formattedWhtDeducted: string;
  transactionCount: number;
}

export interface TaxStatementSection {
  taxTransactionsCount: number;
  invoicesCount: number;
  creditNotesCount: number;
  whtCertificatesCount: number;
  rows: TaxStatementSummaryRow[];
}

export interface BusinessFinancialStatement {
  header: BusinessStatementHeader;
  currencySummaries: CurrencyStatementSummary[];
  transactions: StatementTransactionRow[];
  payoutReconciliation: PayoutReconciliationGroup[];
  disputes: DisputeStatementRecord[];
  taxSummary: TaxStatementSection;
  failedTransactions: Array<{
    id: string;
    reference: string;
    type: string;
    currency: string;
    formattedAmount: string;
    status: string;
    createdAt: string;
  }>;
  supportedCategories: readonly StatementTransactionCategory[];
  supportedReportTypes: readonly StatementReportType[];
}

export interface BuildBusinessStatementParams {
  platform: LoomaPayPlatformService;
  businessId: string;
  reportType?: StatementReportType;
  month?: string; // YYYY-MM
  date?: string; // YYYY-MM-DD
  startDate?: string; // YYYY-MM-DD or ISO
  endDate?: string; // YYYY-MM-DD or ISO
  currency?: string; // ALL | USD | GHS | EUR | GBP ...
  category?: StatementTransactionCategory | 'ALL';
  search?: string;
  disputesService?: RiskComplianceDisputesService;
  fxService?: FxEngineService;
  taxService?: LoomaTaxService;
}

function emptyCategoryCounts(): Record<StatementTransactionCategory, number> {
  return {
    PAYMENT: 0,
    PAYOUT: 0,
    REFUND: 0,
    PARTIAL_REFUND: 0,
    DISPUTE: 0,
    CHARGEBACK: 0,
    DISPUTE_REVERSAL: 0,
    PROCESSING_FEE: 0,
    PAYOUT_FEE: 0,
    ADJUSTMENT: 0,
    CURRENCY_CONVERSION: 0,
    TRANSFER: 0,
    REVERSAL: 0,
    RESERVE: 0,
    RESERVE_RELEASE: 0,
  };
}

function parsePeriodWindow(params: BuildBusinessStatementParams): {
  reportType: StatementReportType;
  periodStart: string;
  periodEnd: string;
  periodLabel: string;
} {
  const reportType: StatementReportType = params.reportType || 'MONTHLY';
  if (reportType !== 'CUSTOM' && !STATEMENT_REPORT_TYPES.includes(reportType)) {
    throw new Error(`Unsupported reportType '${reportType}'.`);
  }

  const now = new Date();
  if (reportType === 'DAILY') {
    const dateStr = (params.date || now.toISOString().slice(0, 10)).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      throw new Error(`Invalid daily statement date '${dateStr}'. Expected YYYY-MM-DD.`);
    }
    const startMs = Date.parse(`${dateStr}T00:00:00.000Z`);
    if (!Number.isFinite(startMs)) throw new Error(`Invalid date '${dateStr}'.`);
    return {
      reportType,
      periodStart: `${dateStr}T00:00:00.000Z`,
      periodEnd: `${dateStr}T23:59:59.999Z`,
      periodLabel: `Daily Statement (${dateStr})`,
    };
  }

  if (reportType === 'MONTHLY') {
    const monthStr = (params.month || now.toISOString().slice(0, 7)).trim();
    if (!/^\d{4}-\d{2}$/.test(monthStr)) {
      throw new Error(`Invalid monthly period '${monthStr}'. Expected YYYY-MM.`);
    }
    const [yearStr, monStr] = monthStr.split('-');
    const year = Number(yearStr);
    const mon = Number(monStr);
    if (mon < 1 || mon > 12) {
      throw new Error(`Invalid month '${monthStr}'.`);
    }
    const lastDay = new Date(Date.UTC(year, mon, 0)).getUTCDate();
    return {
      reportType,
      periodStart: `${monthStr}-01T00:00:00.000Z`,
      periodEnd: `${monthStr}-${String(lastDay).padStart(2, '0')}T23:59:59.999Z`,
      periodLabel: `Monthly Statement (${monthStr})`,
    };
  }

  if (params.startDate || params.endDate) {
    const rawStart = (params.startDate || '1970-01-01').trim();
    const rawEnd = (params.endDate || now.toISOString().slice(0, 10)).trim();
    const periodStart = /^\d{4}-\d{2}-\d{2}$/.test(rawStart) ? `${rawStart}T00:00:00.000Z` : rawStart;
    const periodEnd = /^\d{4}-\d{2}-\d{2}$/.test(rawEnd) ? `${rawEnd}T23:59:59.999Z` : rawEnd;
    const sMs = Date.parse(periodStart);
    const eMs = Date.parse(periodEnd);
    if (!Number.isFinite(sMs) || !Number.isFinite(eMs)) {
      throw new Error('Invalid startDate or endDate format.');
    }
    if (sMs > eMs) {
      throw new Error('startDate must be earlier than or equal to endDate.');
    }
    return {
      reportType,
      periodStart: new Date(sMs).toISOString(),
      periodEnd: new Date(eMs).toISOString(),
      periodLabel: `${periodStart.slice(0, 10)} to ${periodEnd.slice(0, 10)}`,
    };
  }

  // Default window for specialized report types (Payout, Fee, Tax, Refund/Dispute, Multi-Currency):
  // Current month through end of today UTC so all active ledger items are captured.
  const monthPrefix = now.toISOString().slice(0, 7);
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth() + 1;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    reportType,
    periodStart: `${monthPrefix}-01T00:00:00.000Z`,
    periodEnd: `${monthPrefix}-${String(lastDay).padStart(2, '0')}T23:59:59.999Z`,
    periodLabel: `${reportType.replace(/_/g, ' ')} (${monthPrefix})`,
  };
}

function formatPaymentMethodLabel(raw?: string): string {
  if (!raw) return 'Ledger Entry';
  const upper = raw.toUpperCase();
  if (upper.includes('MTN_MOMO')) return 'MTN Mobile Money';
  if (upper.includes('TELECEL')) return 'Telecel Cash';
  if (upper.includes('CARD')) return 'Card (3DS)';
  if (upper.includes('LOOMA_WALLET') || upper === 'INTERNAL_LEDGER') return 'Looma Wallet';
  if (upper.includes('BANK')) return 'Bank Transfer';
  if (upper.includes('MOBILE_MONEY')) return 'Mobile Money';
  return raw;
}

function computeSignedAccountDeltaMinor(
  entry: JournalEntryRecord,
  accountIds: Set<string>,
  ledgerAccountsById: Map<string, LedgerAccountRecord>
): bigint {
  let netDelta = 0n;
  for (const line of entry.lines) {
    if (!accountIds.has(line.ledgerAccountId)) continue;
    const acc = ledgerAccountsById.get(line.ledgerAccountId);
    const normal = acc?.normalBalance || 'CREDIT';
    if (normal === 'CREDIT') {
      netDelta += line.direction === 'CREDIT' ? line.amountMinor : -line.amountMinor;
    } else {
      netDelta += line.direction === 'DEBIT' ? line.amountMinor : -line.amountMinor;
    }
  }
  return netDelta;
}

function extractFeeRevenueFromEntry(
  entry: JournalEntryRecord,
  ledgerAccountsById: Map<string, LedgerAccountRecord>
): bigint {
  let fee = 0n;
  for (const line of entry.lines) {
    const acc = ledgerAccountsById.get(line.ledgerAccountId);
    if (acc && acc.isSystemAccount && acc.code.includes('FEE')) {
      fee += line.direction === 'CREDIT' ? line.amountMinor : -line.amountMinor;
    }
  }
  return fee > 0n ? fee : 0n;
}

function classifyLedgerEntry(params: {
  entry: JournalEntryRecord;
  tx?: TransactionRecord;
  intent?: PaymentIntentRecord;
  payout?: PayoutRecord;
  fxConversion?: FxConversionRecord;
  signedDeltaMinor: bigint;
}): StatementTransactionCategory {
  const { entry, tx, fxConversion, signedDeltaMinor } = params;
  const metaCategory = tx?.metadata?.statementCategory as StatementTransactionCategory | undefined;
  if (metaCategory && STATEMENT_TRANSACTION_CATEGORIES.includes(metaCategory)) {
    return metaCategory;
  }

  if (entry.transactionId.startsWith('chbk_')) {
    return 'CHARGEBACK';
  }
  const descLower = `${entry.description} ${tx?.description || ''}`.toLowerCase();
  if (entry.isReversal) {
    if (descLower.includes('dispute') || descLower.includes('chargeback')) {
      return 'DISPUTE_REVERSAL';
    }
    if (descLower.includes('reserve')) {
      return 'RESERVE_RELEASE';
    }
    if (tx?.transactionType === 'REFUND') {
      return tx?.metadata?.refundScope === 'PARTIAL' ? 'PARTIAL_REFUND' : 'REFUND';
    }
    return 'REVERSAL';
  }

  if (fxConversion || entry.transactionId.startsWith('fx_') || tx?.transactionType === 'FX_CONVERSION') {
    return 'CURRENCY_CONVERSION';
  }
  if (tx?.transactionType === 'REFUND' || descLower.includes('refund (')) {
    if (tx?.metadata?.refundScope === 'PARTIAL' || descLower.includes('(partial)')) {
      return 'PARTIAL_REFUND';
    }
    return 'REFUND';
  }
  if (tx?.transactionType === 'PAYOUT' || params.payout || entry.transactionId.startsWith('stlb_')) {
    return 'PAYOUT';
  }
  if (tx?.transactionType === 'FEE') {
    if (descLower.includes('payout')) return 'PAYOUT_FEE';
    return 'PROCESSING_FEE';
  }
  if (tx?.transactionType === 'TRANSFER') {
    return 'TRANSFER';
  }
  if (tx?.transactionType === 'REVERSAL') {
    return 'REVERSAL';
  }
  if (
    tx?.transactionType === 'PAYMENT' ||
    tx?.transactionType === 'SUBSCRIPTION_PAYMENT' ||
    tx?.transactionType === 'CREATOR_EARNING' ||
    tx?.transactionType === 'DEPOSIT'
  ) {
    return 'PAYMENT';
  }

  if (descLower.includes('payout fee')) return 'PAYOUT_FEE';
  if (descLower.includes('processing fee') || descLower.includes('fee')) return 'PROCESSING_FEE';
  if (descLower.includes('reserve release')) return 'RESERVE_RELEASE';
  if (descLower.includes('reserve')) return 'RESERVE';
  if (descLower.includes('dispute reversal')) return 'DISPUTE_REVERSAL';
  if (descLower.includes('chargeback')) return 'CHARGEBACK';
  if (descLower.includes('dispute')) return 'DISPUTE';
  if (descLower.includes('adjustment')) return 'ADJUSTMENT';
  if (descLower.includes('payout')) return 'PAYOUT';
  if (descLower.includes('payment')) return 'PAYMENT';
  return signedDeltaMinor !== 0n ? 'ADJUSTMENT' : 'ADJUSTMENT';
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

function escapePdfText(raw: string): string {
  return raw
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .replace(/[^\x20-\x7E]/g, ' ');
}

function buildMultiPagePdfBuffer(lines: string[]): Buffer {
  const linesPerPage = 46;
  const pages: string[][] = [];
  for (let i = 0; i < lines.length; i += linesPerPage) {
    pages.push(lines.slice(i, i + linesPerPage));
  }
  if (pages.length === 0) pages.push(['Empty Financial Statement']);

  // PDF Objects layout:
  // 1 = Catalog
  // 2 = Pages
  // 3 = Font Helvetica
  // 4 = Font Courier (for aligned financial columns)
  // Then per page i: pageObj (5 + i*2), contentObj (6 + i*2)
  const fontHelveticaId = 3;
  const fontCourierId = 4;
  const pageIds: number[] = [];
  const objects: string[] = [];

  for (let i = 0; i < pages.length; i++) {
    const pageObjId = 5 + i * 2;
    const contentObjId = 6 + i * 2;
    pageIds.push(pageObjId);
  }

  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  objects.push(`2 0 obj\n<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>\nendobj\n`);
  objects.push('3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n');
  objects.push('4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n');

  for (let i = 0; i < pages.length; i++) {
    const pageObjId = 5 + i * 2;
    const contentObjId = 6 + i * 2;
    const pageLines = pages[i];

    let stream = 'BT\n/F2 8.2 Tf\n36 756 Td\n13.5 TL\n';
    for (let li = 0; li < pageLines.length; li++) {
      stream += `${li === 0 ? '' : 'T* '}(${escapePdfText(pageLines[li])}) Tj\n`;
    }
    stream += 'T* (' + escapePdfText(`--- Page ${i + 1} of ${pages.length} ---`) + ') Tj\nET\n';

    objects.push(
      `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${contentObjId} 0 R /Resources << /Font << /F1 ${fontHelveticaId} 0 R /F2 ${fontCourierId} 0 R >> >> >>\nendobj\n`
    );
    objects.push(
      `${contentObjId} 0 obj\n<< /Length ${Buffer.byteLength(stream, 'utf8')} >>\nstream\n${stream}endstream\nendobj\n`
    );
  }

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

function formatSignedExtendedMoney(amountMinor: bigint, currency: string): string {
  if (amountMinor < 0n) {
    return `-${formatExtendedMoney(-amountMinor, currency)}`;
  }
  return formatExtendedMoney(amountMinor, currency);
}

export function buildBusinessStatement(params: BuildBusinessStatementParams): BusinessFinancialStatement {
  const snap = params.platform.getFullPlatformSnapshot({ scopeForUser: false });
  const business = snap.businesses.find((b) => b.id === params.businessId);
  if (!business) {
    throw new Error(`Business '${params.businessId}' not found.`);
  }

  const period = parsePeriodWindow(params);
  const requestedCurrency = (params.currency || 'ALL').trim().toUpperCase();
  const requestedCategory = params.category || 'ALL';
  if (requestedCategory !== 'ALL' && !STATEMENT_TRANSACTION_CATEGORIES.includes(requestedCategory)) {
    throw new Error(`Unsupported transaction category filter '${requestedCategory}'.`);
  }
  const searchQuery = (params.search || '').trim().toLowerCase().slice(0, 120);

  // Pull business financial accounts & authoritative ledger accounts
  const bizAccounts = snap.accounts.filter(
    (a) => a.ownerType === 'BUSINESS' && a.ownerId === business.id
  );
  const allLedgerAccounts = params.platform.ledger.listAccounts();
  const ledgerAccountsById = new Map<string, LedgerAccountRecord>(
    allLedgerAccounts.map((acc) => [acc.id, acc])
  );

  // Group business ledgerAccountIds by currency
  const currencyAccountMap = new Map<string, typeof bizAccounts>();
  for (const acc of bizAccounts) {
    if (requestedCurrency !== 'ALL' && acc.currency !== requestedCurrency) continue;
    const list = currencyAccountMap.get(acc.currency) || [];
    list.push(acc);
    currencyAccountMap.set(acc.currency, list);
  }
  if (currencyAccountMap.size === 0 && requestedCurrency === 'ALL') {
    currencyAccountMap.set(business.defaultCurrency, []);
  }

  // Index linked entities from platform snapshot + auxiliary services
  const txById = new Map<string, TransactionRecord>();
  const txByJournalEntryId = new Map<string, TransactionRecord>();
  for (const tx of snap.transactions) {
    txById.set(tx.id, tx as unknown as TransactionRecord);
    if (tx.journalEntryId) {
      txByJournalEntryId.set(tx.journalEntryId, tx as unknown as TransactionRecord);
    }
  }

  const intentById = new Map<string, PaymentIntentRecord>();
  const intentByTxId = new Map<string, PaymentIntentRecord>();
  for (const pi of snap.paymentIntents) {
    intentById.set(pi.id, pi as unknown as PaymentIntentRecord);
    if (pi.transactionId) {
      intentByTxId.set(pi.transactionId, pi as unknown as PaymentIntentRecord);
    }
  }

  const payoutByTxId = new Map<string, PayoutRecord>();
  const payoutById = new Map<string, PayoutRecord>();
  for (const po of snap.payouts) {
    payoutById.set(po.id, po as unknown as PayoutRecord);
    if (po.transactionId) {
      payoutByTxId.set(po.transactionId, po as unknown as PayoutRecord);
    }
  }

  const fxByJournalEntryId = new Map<string, FxConversionRecord>();
  if (params.fxService) {
    for (const conv of params.fxService.listConversions()) {
      fxByJournalEntryId.set(conv.sourceJournalEntryId, conv);
      fxByJournalEntryId.set(conv.destinationJournalEntryId, conv);
    }
  }

  // All posted ledger journal entries sorted chronologically ASC (oldest first for running balance!)
  const allEntriesAsc = params.platform.ledger
    .listJournalEntries()
    .slice()
    .sort((a, b) => a.postedAt.localeCompare(b.postedAt) || a.entryNumber.localeCompare(b.entryNumber));

  const startMs = Date.parse(period.periodStart);
  const endMs = Date.parse(period.periodEnd);

  // Build billing address strictly from real saved settings or approved KYB record (no hardcoded fake address)
  const approvedKyb = snap.kybCases.find(
    (k) => k.businessId === business.id && (k.status === 'APPROVED' || k.registeredAddress)
  );
  const billingAddress = business.billingAddress || approvedKyb?.registeredAddress || null;

  const currencySummaries: CurrencyStatementSummary[] = [];
  const allPeriodRows: StatementTransactionRow[] = [];
  const allPayoutGroups: PayoutReconciliationGroup[] = [];

  for (const [curr, accountsForCurr] of Array.from(currencyAccountMap.entries()).sort((a, b) =>
    a[0].localeCompare(b[0])
  )) {
    const ledgerAccountIds = new Set(accountsForCurr.map((a) => a.ledgerAccountId));
    const ledgerCodes = accountsForCurr.map((a) => a.balance.ledgerCode);

    let openingBalanceMinor = 0n;
    let runningBalanceMinor = 0n;
    let totalCreditsMinor = 0n;
    let totalDebitsMinor = 0n;
    let totalSuccessfulPaymentsMinor = 0n;
    let totalRefundsMinor = 0n;
    let totalDisputesMinor = 0n;
    let totalPaymentFeesMinor = 0n;
    let totalPayoutFeesMinor = 0n;
    let totalPayoutsMinor = 0n;
    let totalAdjustmentsMinor = 0n;
    const categoryCounts = emptyCategoryCounts();

    // FIFO queue for Payment-to-Payout attribution within this currency
    interface InflowLot {
      transactionId: string;
      journalEntryNumber: string;
      paymentReference: string;
      paymentIntentId: string;
      customerName: string;
      paymentDate: string;
      grossMinor: bigint;
      feeMinor: bigint;
      netMinor: bigint;
      remainingMinor: bigint;
      assignedPayoutIds: string[];
    }
    const fifoInflows: InflowLot[] = [];
    const lotByEntryId = new Map<string, InflowLot>();
    const currencyRows: Array<{ row: StatementTransactionRow; entryId: string }> = [];

    for (const entry of allEntriesAsc) {
      if (entry.currency !== curr) continue;
      const deltaMinor = computeSignedAccountDeltaMinor(entry, ledgerAccountIds, ledgerAccountsById);
      if (deltaMinor === 0n) continue;

      const entryMs = Date.parse(entry.postedAt);
      if (entryMs < startMs) {
        openingBalanceMinor += deltaMinor;
        runningBalanceMinor += deltaMinor;
        // Historical inflows prior to period also enter FIFO pool so payouts in current period attribute cleanly
        const preTx = txByJournalEntryId.get(entry.id) || txById.get(entry.transactionId);
        if (deltaMinor > 0n) {
          const feeFromEntry = extractFeeRevenueFromEntry(entry, ledgerAccountsById);
          fifoInflows.push({
            transactionId: preTx?.id || entry.transactionId,
            journalEntryNumber: entry.entryNumber,
            paymentReference: preTx?.reference || entry.entryNumber,
            paymentIntentId: preTx?.metadata?.paymentIntentId || '',
            customerName: preTx?.customerName || 'Customer',
            paymentDate: entry.postedAt,
            grossMinor: deltaMinor + feeFromEntry,
            feeMinor: feeFromEntry,
            netMinor: deltaMinor,
            remainingMinor: deltaMinor,
            assignedPayoutIds: [],
          });
        } else if (deltaMinor < 0n && preTx?.transactionType === 'PAYOUT') {
          let toDrain = -deltaMinor;
          for (const lot of fifoInflows) {
            if (toDrain <= 0n) break;
            if (lot.remainingMinor <= 0n) continue;
            const take = lot.remainingMinor < toDrain ? lot.remainingMinor : toDrain;
            lot.remainingMinor -= take;
            toDrain -= take;
          }
        }
        continue;
      }

      if (entryMs > endMs) {
        continue;
      }

      // Entry is inside [periodStart, periodEnd]
      const tx = txByJournalEntryId.get(entry.id) || txById.get(entry.transactionId);
      const intent =
        (tx?.metadata?.paymentIntentId ? intentById.get(tx.metadata.paymentIntentId) : undefined) ||
        (tx ? intentByTxId.get(tx.id) : undefined);
      const payout =
        (tx?.metadata?.payoutId ? payoutById.get(tx.metadata.payoutId) : undefined) ||
        (tx ? payoutByTxId.get(tx.id) : undefined);
      const fxConv = fxByJournalEntryId.get(entry.id);

      const category = classifyLedgerEntry({
        entry,
        tx,
        intent,
        payout,
        fxConversion: fxConv,
        signedDeltaMinor: deltaMinor,
      });

      runningBalanceMinor += deltaMinor;
      const creditMinor = deltaMinor > 0n ? deltaMinor : 0n;
      const debitMinor = deltaMinor < 0n ? -deltaMinor : 0n;
      totalCreditsMinor += creditMinor;
      totalDebitsMinor += debitMinor;
      categoryCounts[category] += 1;

      const entryFeeRevenue = extractFeeRevenueFromEntry(entry, ledgerAccountsById);
      const explicitTxFee = tx?.feeMinor ? BigInt(tx.feeMinor) : 0n;
      const feeAmountMinor =
        category === 'PAYMENT'
          ? entryFeeRevenue > 0n
            ? entryFeeRevenue
            : explicitTxFee
          : category === 'PROCESSING_FEE'
          ? debitMinor
          : category === 'PAYOUT_FEE'
          ? debitMinor
          : category === 'PAYOUT' && payout?.feeMinor
          ? BigInt(payout.feeMinor)
          : category === 'CHARGEBACK' && entryFeeRevenue > 0n
          ? entryFeeRevenue
          : explicitTxFee;

      const grossAmountMinor =
        category === 'PAYMENT'
          ? creditMinor + feeAmountMinor
          : creditMinor > 0n
          ? creditMinor
          : debitMinor;

      // Financial Summary aggregations (all derived strictly from ledger postings)
      if (category === 'PAYMENT') {
        totalSuccessfulPaymentsMinor += grossAmountMinor;
        totalPaymentFeesMinor += feeAmountMinor;
      } else if (category === 'REFUND' || category === 'PARTIAL_REFUND') {
        totalRefundsMinor += debitMinor;
      } else if (category === 'DISPUTE' || category === 'CHARGEBACK') {
        totalDisputesMinor += debitMinor;
        if (entryFeeRevenue > 0n) totalPaymentFeesMinor += entryFeeRevenue;
      } else if (category === 'PROCESSING_FEE') {
        totalPaymentFeesMinor += debitMinor;
      } else if (category === 'PAYOUT_FEE') {
        totalPayoutFeesMinor += debitMinor;
      } else if (category === 'PAYOUT') {
        totalPayoutsMinor += debitMinor;
        if (payout?.feeMinor) totalPayoutFeesMinor += BigInt(payout.feeMinor);
      } else if (
        category === 'ADJUSTMENT' ||
        category === 'REVERSAL' ||
        category === 'DISPUTE_REVERSAL' ||
        category === 'CURRENCY_CONVERSION' ||
        category === 'TRANSFER' ||
        category === 'RESERVE' ||
        category === 'RESERVE_RELEASE'
      ) {
        totalAdjustmentsMinor += deltaMinor;
      }

      // Payment-to-Payout FIFO attribution
      const customerName =
        tx?.customerName ||
        intent?.customerName ||
        (payout ? payout.destinationName : '') ||
        (tx?.transactionType === 'TRANSFER' ? tx.destinationAccountLabel || tx.sourceAccountLabel || '' : '') ||
        '—';
      const customerEmail = tx?.customerEmail || intent?.customerEmail || '—';

      let payoutIdForRow = payout?.id || tx?.metadata?.payoutId || '—';

      if (creditMinor > 0n && (category === 'PAYMENT' || category === 'TRANSFER')) {
        const lot: InflowLot = {
          transactionId: tx?.id || entry.transactionId,
          journalEntryNumber: entry.entryNumber,
          paymentReference: tx?.reference || entry.entryNumber,
          paymentIntentId: intent?.id || tx?.metadata?.paymentIntentId || '',
          customerName,
          paymentDate: entry.postedAt,
          grossMinor: grossAmountMinor,
          feeMinor: feeAmountMinor,
          netMinor: creditMinor,
          remainingMinor: creditMinor,
          assignedPayoutIds: [],
        };
        fifoInflows.push(lot);
        lotByEntryId.set(entry.id, lot);
      } else if (category === 'PAYOUT' && debitMinor > 0n) {
        const pid = payout?.id || tx?.metadata?.payoutId || entry.transactionId;
        let remainingToAllocate = debitMinor;
        const contributingPayments: PayoutContributingPayment[] = [];
        for (const lot of fifoInflows) {
          if (remainingToAllocate <= 0n) break;
          if (lot.remainingMinor <= 0n) continue;
          const alloc = lot.remainingMinor < remainingToAllocate ? lot.remainingMinor : remainingToAllocate;
          lot.remainingMinor -= alloc;
          remainingToAllocate -= alloc;
          if (!lot.assignedPayoutIds.includes(pid)) {
            lot.assignedPayoutIds.push(pid);
          }
          const shareBps = debitMinor > 0n ? (alloc * 10000n) / debitMinor : 0n;
          contributingPayments.push({
            transactionId: lot.transactionId,
            journalEntryNumber: lot.journalEntryNumber,
            paymentReference: lot.paymentReference,
            paymentIntentId: lot.paymentIntentId,
            customerName: lot.customerName,
            paymentDate: lot.paymentDate,
            grossMinor: lot.grossMinor.toString(),
            feeMinor: lot.feeMinor.toString(),
            netMinor: lot.netMinor.toString(),
            allocatedMinor: alloc.toString(),
            formattedAllocated: formatExtendedMoney(alloc, curr),
            sharePct: `${(Number(shareBps) / 100).toFixed(2)}%`,
          });
        }
        const allocatedTotal = debitMinor - remainingToAllocate;
        allPayoutGroups.push({
          payoutId: pid,
          payoutReference: tx?.reference || entry.entryNumber,
          currency: curr,
          payoutAmountMinor: debitMinor.toString(),
          formattedPayoutAmount: formatExtendedMoney(debitMinor, curr),
          feeMinor: (payout?.feeMinor ? BigInt(payout.feeMinor) : 0n).toString(),
          formattedFee: formatExtendedMoney(payout?.feeMinor ? BigInt(payout.feeMinor) : 0n, curr),
          destinationLabel: payout
            ? `${payout.destinationName} (${payout.destinationProvider} ${payout.destinationAccountMasked})`
            : tx?.destinationAccountLabel || entry.description,
          payoutDate: entry.postedAt,
          status: payout?.status || tx?.status || 'SUCCEEDED',
          allocatedTotalMinor: allocatedTotal.toString(),
          formattedAllocatedTotal: formatExtendedMoney(allocatedTotal, curr),
          unallocatedGapMinor: remainingToAllocate.toString(),
          reconciled: remainingToAllocate === 0n,
          contributingPayments,
        });
        payoutIdForRow = pid;
      }

      // Refund status tracking
      let refundStatus: RefundTrackStatus = 'NONE';
      if (category === 'REFUND' || category === 'PARTIAL_REFUND') {
        refundStatus = 'IS_REFUND';
      } else if (intent) {
        const refunded = BigInt(intent.refundedMinor || '0');
        const settled = BigInt(intent.capturedMinor || intent.amountMinor || '0');
        if (refunded > 0n) {
          refundStatus = settled > 0n && refunded >= settled ? 'FULLY_REFUNDED' : 'PARTIALLY_REFUNDED';
        }
      } else if (tx?.status === 'REFUNDED') {
        refundStatus = 'FULLY_REFUNDED';
      }

      const paymentMethod = formatPaymentMethodLabel(
        intent?.paymentMethod || payout?.destinationType || tx?.channel
      );
      const paymentProvider =
        intent?.selectedProvider ||
        intent?.providerId ||
        payout?.destinationProvider ||
        tx?.metadata?.provider ||
        (fxConv ? fxConv.sourceCurrency + '->' + fxConv.destinationCurrency : '') ||
        'Looma Ledger';

      const metadataObj: Record<string, string> = {
        ...(tx?.metadata || {}),
        journalEntry: entry.entryNumber,
        ledgerHash: entry.immutableHash.slice(0, 16),
      };

      const row: StatementTransactionRow = {
        transactionId: tx?.id || entry.transactionId,
        journalEntryId: entry.id,
        journalEntryNumber: entry.entryNumber,
        reference: tx?.reference || entry.entryNumber,
        category,
        customerName,
        customerEmail,
        description: tx?.description || entry.description,
        paymentMethod,
        paymentProvider,
        paymentDateTime: entry.postedAt,
        settlementDate: tx?.postedAt || entry.postedAt,
        payoutId: payoutIdForRow,
        currency: curr,
        grossAmountMinor: grossAmountMinor.toString(),
        feeAmountMinor: feeAmountMinor.toString(),
        creditMinor: creditMinor.toString(),
        debitMinor: debitMinor.toString(),
        netLedgerImpactMinor: deltaMinor.toString(),
        balanceAfterMinor: runningBalanceMinor.toString(),
        formattedGrossAmount: formatExtendedMoney(grossAmountMinor, curr),
        formattedFeeAmount: formatExtendedMoney(feeAmountMinor, curr),
        formattedNetLedgerImpact: formatSignedExtendedMoney(deltaMinor, curr),
        formattedBalanceAfter: formatExtendedMoney(runningBalanceMinor, curr),
        refundStatus,
        status: tx?.status || 'POSTED',
        metadata: metadataObj,
      };
      currencyRows.push({ row, entryId: entry.id });
    }

    // Backfill Payout ID onto contributing payments from FIFO lot assignments
    for (const { row, entryId } of currencyRows) {
      const lot = lotByEntryId.get(entryId);
      if (lot && lot.assignedPayoutIds.length > 0) {
        row.payoutId = lot.assignedPayoutIds.join(', ');
      } else if (row.category === 'PAYMENT' && row.payoutId === '—') {
        row.payoutId = 'UNPAID_BALANCE';
      }
      allPeriodRows.push(row);
    }

    // Pending holds & reserves from live ledger accounts + open pending payouts
    let pendingHoldsMinor = 0n;
    let reservedMinor = 0n;
    for (const acc of accountsForCurr) {
      const bal = params.platform.ledger.getAccountBalance(acc.ledgerAccountId);
      pendingHoldsMinor += bal.pendingHoldsMinor;
      reservedMinor += bal.reservedMinor;
    }

    const closingBalanceMinor = runningBalanceMinor;
    const expectedClosingMinor = openingBalanceMinor + totalCreditsMinor - totalDebitsMinor;
    const availableBalanceMinor = closingBalanceMinor - pendingHoldsMinor - reservedMinor;
    const netAccountActivityMinor = totalCreditsMinor - totalDebitsMinor;

    const bizAccountIdsSet = new Set(accountsForCurr.map((a) => a.id));
    const failedForCurr = snap.transactions.filter(
      (t) =>
        t.currency === curr &&
        (t.status === 'FAILED' || t.status === 'CANCELLED' || t.status === 'EXPIRED') &&
        ((t.sourceAccountId && bizAccountIdsSet.has(t.sourceAccountId)) ||
          (t.destinationAccountId && bizAccountIdsSet.has(t.destinationAccountId))) &&
        Date.parse(t.createdAt) >= startMs &&
        Date.parse(t.createdAt) <= endMs
    );

    const paidCount = currencyRows.filter(
      ({ row }) => row.category === 'PAYMENT' || row.category === 'PAYOUT' || row.status === 'SUCCEEDED'
    ).length;

    currencySummaries.push({
      currency: curr,
      ledgerAccountIds: Array.from(ledgerAccountIds),
      ledgerCodes,
      openingBalanceMinor: openingBalanceMinor.toString(),
      closingBalanceMinor: closingBalanceMinor.toString(),
      availableBalanceMinor: availableBalanceMinor.toString(),
      pendingBalanceMinor: pendingHoldsMinor.toString(),
      reservedBalanceMinor: reservedMinor.toString(),
      totalCreditsMinor: totalCreditsMinor.toString(),
      totalDebitsMinor: totalDebitsMinor.toString(),
      netAccountActivityMinor: netAccountActivityMinor.toString(),
      totalSuccessfulPaymentsMinor: totalSuccessfulPaymentsMinor.toString(),
      totalRefundsMinor: totalRefundsMinor.toString(),
      totalDisputesMinor: totalDisputesMinor.toString(),
      totalPaymentFeesMinor: totalPaymentFeesMinor.toString(),
      totalPayoutFeesMinor: totalPayoutFeesMinor.toString(),
      totalPayoutsMinor: totalPayoutsMinor.toString(),
      totalAdjustmentsMinor: totalAdjustmentsMinor.toString(),
      formattedOpeningBalance: formatExtendedMoney(openingBalanceMinor, curr),
      formattedClosingBalance: formatExtendedMoney(closingBalanceMinor, curr),
      formattedAvailableBalance: formatSignedExtendedMoney(availableBalanceMinor, curr),
      formattedPendingBalance: formatExtendedMoney(pendingHoldsMinor, curr),
      formattedReservedBalance: formatExtendedMoney(reservedMinor, curr),
      formattedTotalCredits: formatExtendedMoney(totalCreditsMinor, curr),
      formattedTotalDebits: formatExtendedMoney(totalDebitsMinor, curr),
      formattedNetAccountActivity: formatSignedExtendedMoney(netAccountActivityMinor, curr),
      formattedTotalSuccessfulPayments: formatExtendedMoney(totalSuccessfulPaymentsMinor, curr),
      formattedTotalRefunds: formatExtendedMoney(totalRefundsMinor, curr),
      formattedTotalDisputes: formatExtendedMoney(totalDisputesMinor, curr),
      formattedTotalPaymentFees: formatExtendedMoney(totalPaymentFeesMinor, curr),
      formattedTotalPayoutFees: formatExtendedMoney(totalPayoutFeesMinor, curr),
      formattedTotalPayouts: formatExtendedMoney(totalPayoutsMinor, curr),
      formattedTotalAdjustments: formatSignedExtendedMoney(totalAdjustmentsMinor, curr),
      transactionCount: currencyRows.length,
      paidTransactionsCount: paidCount,
      failedTransactionsCount: failedForCurr.length,
      categoryCounts,
      reconciliation: {
        formula: 'Opening Balance + Credits - Debits = Closing Balance',
        expectedClosingMinor: expectedClosingMinor.toString(),
        actualClosingMinor: closingBalanceMinor.toString(),
        discrepancyMinor: (closingBalanceMinor - expectedClosingMinor).toString(),
        reconciled: expectedClosingMinor === closingBalanceMinor,
      },
    });
  }

  // Filter rows based on reportType, category, and search (note: summary & running balances remain reconciled to the ledger!)
  let filteredRows = allPeriodRows.slice();
  if (period.reportType === 'PAYOUT_STATEMENT') {
    filteredRows = filteredRows.filter((r) => r.category === 'PAYOUT' || r.category === 'PAYOUT_FEE');
  } else if (period.reportType === 'FEE_STATEMENT') {
    filteredRows = filteredRows.filter(
      (r) =>
        r.category === 'PROCESSING_FEE' ||
        r.category === 'PAYOUT_FEE' ||
        BigInt(r.feeAmountMinor) > 0n
    );
  } else if (period.reportType === 'REFUND_DISPUTE') {
    filteredRows = filteredRows.filter(
      (r) =>
        r.category === 'REFUND' ||
        r.category === 'PARTIAL_REFUND' ||
        r.category === 'DISPUTE' ||
        r.category === 'CHARGEBACK' ||
        r.category === 'DISPUTE_REVERSAL'
    );
  }

  if (requestedCategory !== 'ALL') {
    filteredRows = filteredRows.filter((r) => r.category === requestedCategory);
  }
  if (searchQuery) {
    filteredRows = filteredRows.filter(
      (r) =>
        r.transactionId.toLowerCase().includes(searchQuery) ||
        r.reference.toLowerCase().includes(searchQuery) ||
        r.customerName.toLowerCase().includes(searchQuery) ||
        r.customerEmail.toLowerCase().includes(searchQuery) ||
        r.description.toLowerCase().includes(searchQuery) ||
        r.payoutId.toLowerCase().includes(searchQuery) ||
        r.journalEntryNumber.toLowerCase().includes(searchQuery)
    );
  }

  // Disputes report from riskComplianceDisputesService
  const disputesList: DisputeStatementRecord[] = (params.disputesService?.listDisputes(business.id) || [])
    .filter((d: DisputeRecord) => {
      if (requestedCurrency !== 'ALL' && d.currency !== requestedCurrency) return false;
      const ms = Date.parse(d.createdAt);
      return ms >= startMs && ms <= endMs;
    })
    .map((d: DisputeRecord) => ({
      disputeId: d.id,
      paymentIntentId: d.paymentIntentId,
      currency: d.currency,
      amountMinor: d.amountMinor,
      formattedAmount: d.formattedAmount,
      chargebackFeeMinor: d.chargebackFeeMinor,
      reason: d.reason,
      status: d.status,
      evidenceDueBy: d.evidenceDueBy,
      createdAt: d.createdAt,
      resolvedAt: d.resolvedAt || null,
    }));

  // Tax summary from loomaTaxService
  const taxTxList: TaxTransactionRecord[] = (params.taxService?.listTransactions(business.id) || []).filter(
    (t) => {
      if (t.status !== 'COMMITTED') return false;
      if (requestedCurrency !== 'ALL' && t.currency !== requestedCurrency) return false;
      const ms = Date.parse(t.createdAt);
      return ms >= startMs && ms <= endMs;
    }
  );
  const whtList: WhtCertificateRecord[] = (params.taxService?.listWhtCertificates(business.id) || []).filter(
    (c) => {
      if (requestedCurrency !== 'ALL' && c.currency !== requestedCurrency) return false;
      const ms = Date.parse(c.issuedAt);
      return ms >= startMs && ms <= endMs;
    }
  );
  const taxMap = new Map<
    string,
    {
      jurisdictionCode: string;
      currency: string;
      taxableSalesMinor: bigint;
      consumptionTaxMinor: bigint;
      whtDeductedMinor: bigint;
      count: number;
    }
  >();
  for (const tt of taxTxList) {
    const key = `${tt.jurisdictionCode}:${tt.currency}`;
    const existing = taxMap.get(key) || {
      jurisdictionCode: tt.jurisdictionCode,
      currency: tt.currency,
      taxableSalesMinor: 0n,
      consumptionTaxMinor: 0n,
      whtDeductedMinor: 0n,
      count: 0,
    };
    existing.taxableSalesMinor += BigInt(tt.subtotalMinor);
    existing.consumptionTaxMinor += BigInt(tt.taxMinor);
    existing.count += 1;
    taxMap.set(key, existing);
  }
  for (const wht of whtList) {
    const key = `${wht.countryCode}:${wht.currency}`;
    const existing = taxMap.get(key) || {
      jurisdictionCode: wht.countryCode,
      currency: wht.currency,
      taxableSalesMinor: 0n,
      consumptionTaxMinor: 0n,
      whtDeductedMinor: 0n,
      count: 0,
    };
    existing.whtDeductedMinor += BigInt(wht.whtAmountMinor);
    existing.count += 1;
    taxMap.set(key, existing);
  }

  const taxRows: TaxStatementSummaryRow[] = Array.from(taxMap.values()).map((r) => ({
    jurisdictionCode: r.jurisdictionCode,
    currency: r.currency,
    taxableSalesMinor: r.taxableSalesMinor.toString(),
    consumptionTaxMinor: r.consumptionTaxMinor.toString(),
    whtDeductedMinor: r.whtDeductedMinor.toString(),
    formattedTaxableSales: formatExtendedMoney(r.taxableSalesMinor, r.currency),
    formattedConsumptionTax: formatExtendedMoney(r.consumptionTaxMinor, r.currency),
    formattedWhtDeducted: formatExtendedMoney(r.whtDeductedMinor, r.currency),
    transactionCount: r.count,
  }));

  const invoicesCount = (params.taxService?.listTaxInvoices(business.id) || []).filter((inv) => {
    const ms = Date.parse(inv.issuedAt);
    return ms >= startMs && ms <= endMs;
  }).length;
  const creditNotesCount = (params.taxService?.listTaxCreditNotes(business.id) || []).filter((cn) => {
    const ms = Date.parse(cn.issuedAt);
    return ms >= startMs && ms <= endMs;
  }).length;

  const failedAccountIds = new Set(
    bizAccounts
      .filter((a) => requestedCurrency === 'ALL' || a.currency === requestedCurrency)
      .map((a) => a.id)
  );
  const failedTransactions = snap.transactions
    .filter(
      (t) =>
        (requestedCurrency === 'ALL' || t.currency === requestedCurrency) &&
        (t.status === 'FAILED' || t.status === 'CANCELLED' || t.status === 'EXPIRED') &&
        ((t.sourceAccountId && failedAccountIds.has(t.sourceAccountId)) ||
          (t.destinationAccountId && failedAccountIds.has(t.destinationAccountId))) &&
        Date.parse(t.createdAt) >= startMs &&
        Date.parse(t.createdAt) <= endMs
    )
    .map((t) => ({
      id: t.id,
      reference: t.reference,
      type: t.transactionType,
      currency: t.currency,
      formattedAmount: t.formattedAmount,
      status: t.status,
      createdAt: t.createdAt,
    }));

  const currenciesCovered = currencySummaries.map((c) => c.currency);
  const generatedAt = new Date().toISOString();
  const stmtDigest = crypto
    .createHash('sha256')
    .update(`${business.id}:${period.reportType}:${period.periodStart}:${period.periodEnd}:${requestedCurrency}`)
    .digest('hex')
    .slice(0, 8)
    .toUpperCase();

  return {
    header: {
      statementId: `STMT-${business.id.slice(-6).toUpperCase()}-${period.periodStart.slice(0, 10).replace(/-/g, '')}-${stmtDigest}`,
      businessId: business.id,
      merchantId: business.connectMerchantId || business.id,
      businessName: business.displayName,
      legalEntityName: business.legalEntityName,
      logoUrl: business.customLogoUrl || null,
      billingAddress,
      tin: business.tin || null,
      accountCurrency: requestedCurrency === 'ALL' ? (currenciesCovered.length > 1 ? 'MULTI_CURRENCY' : currenciesCovered[0] || business.defaultCurrency) : requestedCurrency,
      currenciesCovered,
      reportType: period.reportType,
      periodLabel: period.periodLabel,
      periodStart: period.periodStart,
      periodEnd: period.periodEnd,
      generatedAt,
      ledgerSource: 'IMMUTABLE_DOUBLE_ENTRY_LEDGER',
    },
    currencySummaries,
    transactions: filteredRows,
    payoutReconciliation: allPayoutGroups,
    disputes: disputesList,
    taxSummary: {
      taxTransactionsCount: taxTxList.length,
      invoicesCount,
      creditNotesCount,
      whtCertificatesCount: whtList.length,
      rows: taxRows,
    },
    failedTransactions,
    supportedCategories: STATEMENT_TRANSACTION_CATEGORIES,
    supportedReportTypes: STATEMENT_REPORT_TYPES,
  };
}

export function renderBusinessStatementCsv(statement: BusinessFinancialStatement): string {
  const { header, currencySummaries, transactions } = statement;
  const lines: string[] = [];

  // Statement metadata & financial summary preamble
  lines.push(['Looma Pay Business Financial Statement'].map(escapeCsvCell).join(','));
  lines.push(['Statement ID', header.statementId, 'Report Type', header.reportType].map(escapeCsvCell).join(','));
  lines.push(['Business Name', header.businessName, 'Legal Entity', header.legalEntityName].map(escapeCsvCell).join(','));
  lines.push(['Business ID', header.businessId, 'Merchant ID', header.merchantId].map(escapeCsvCell).join(','));
  lines.push(['Billing Address', header.billingAddress || 'Not configured', 'TIN', header.tin || 'Not supplied'].map(escapeCsvCell).join(','));
  lines.push(['Statement Period Start', header.periodStart, 'Statement Period End', header.periodEnd].map(escapeCsvCell).join(','));
  lines.push(['Generated At', header.generatedAt, 'Account Currency', header.accountCurrency].map(escapeCsvCell).join(','));
  lines.push('');

  lines.push(
    [
      'Currency',
      'Opening Balance',
      'Total Credits',
      'Total Debits',
      'Closing Balance',
      'Available Balance',
      'Pending Balance',
      'Reserved Balance',
      'Successful Payments',
      'Refunds',
      'Disputes',
      'Payment Fees',
      'Payout Fees',
      'Total Payouts',
      'Adjustments',
      'Net Activity',
      'Reconciled',
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  for (const s of currencySummaries) {
    lines.push(
      [
        s.currency,
        s.formattedOpeningBalance,
        s.formattedTotalCredits,
        s.formattedTotalDebits,
        s.formattedClosingBalance,
        s.formattedAvailableBalance,
        s.formattedPendingBalance,
        s.formattedReservedBalance,
        s.formattedTotalSuccessfulPayments,
        s.formattedTotalRefunds,
        s.formattedTotalDisputes,
        s.formattedTotalPaymentFees,
        s.formattedTotalPayoutFees,
        s.formattedTotalPayouts,
        s.formattedTotalAdjustments,
        s.formattedNetAccountActivity,
        s.reconciliation.reconciled ? 'RECONCILED' : 'DISCREPANCY',
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }
  lines.push('');

  // Full 20-column Stripe-level ledger transaction rows
  const txHeaders = [
    'Transaction ID',
    'Ledger Entry #',
    'Reference',
    'Category',
    'Customer Name',
    'Customer Email',
    'Description',
    'Payment Method',
    'Payment Provider',
    'Payment Date/Time',
    'Settlement Date',
    'Payout ID',
    'Currency',
    'Gross Amount',
    'Fee Amount',
    'Net Ledger Impact',
    'Balance After Transaction',
    'Refund Status',
    'Status',
    'Metadata',
  ];
  lines.push(txHeaders.map(escapeCsvCell).join(','));

  for (const row of transactions) {
    lines.push(
      [
        row.transactionId,
        row.journalEntryNumber,
        row.reference,
        row.category,
        row.customerName,
        row.customerEmail,
        row.description,
        row.paymentMethod,
        row.paymentProvider,
        row.paymentDateTime,
        row.settlementDate,
        row.payoutId,
        row.currency,
        row.formattedGrossAmount,
        row.formattedFeeAmount,
        row.formattedNetLedgerImpact,
        row.formattedBalanceAfter,
        row.refundStatus,
        row.status,
        JSON.stringify(row.metadata),
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  return lines.join('\n');
}

export function renderBusinessStatementPdfBuffer(statement: BusinessFinancialStatement): Buffer {
  const { header, currencySummaries, transactions, payoutReconciliation, taxSummary } = statement;
  const lines: string[] = [
    'LOOMA PAY - BUSINESS FINANCIAL STATEMENT',
    `Statement ID: ${header.statementId}   |   Report Type: ${header.reportType}`,
    `Business: ${header.businessName} (${header.legalEntityName})`,
    `Business ID: ${header.businessId}   |   Merchant ID: ${header.merchantId}`,
    `Billing Address: ${header.billingAddress || 'Not configured'}`,
    `Tax ID (TIN): ${header.tin || 'Not supplied'}   |   Currency Scope: ${header.accountCurrency}`,
    `Period: ${header.periodStart} to ${header.periodEnd}`,
    `Generated: ${header.generatedAt}   |   Source: Double-Entry Ledger`,
    '==============================================================================',
  ];

  for (const s of currencySummaries) {
    lines.push(`CURRENCY SUMMARY: ${s.currency}  [Accounts: ${s.ledgerCodes.join(', ') || 'None'}]`);
    lines.push(
      `  Opening Balance : ${s.formattedOpeningBalance.padEnd(16)}  Closing Balance   : ${s.formattedClosingBalance}`
    );
    lines.push(
      `  Available Bal.  : ${s.formattedAvailableBalance.padEnd(16)}  Pending Holds     : ${s.formattedPendingBalance}`
    );
    lines.push(
      `  Total Credits   : ${s.formattedTotalCredits.padEnd(16)}  Total Debits      : ${s.formattedTotalDebits}`
    );
    lines.push(
      `  Payments Gross  : ${s.formattedTotalSuccessfulPayments.padEnd(16)}  Payment Fees      : ${s.formattedTotalPaymentFees}`
    );
    lines.push(
      `  Total Payouts   : ${s.formattedTotalPayouts.padEnd(16)}  Payout Fees       : ${s.formattedTotalPayoutFees}`
    );
    lines.push(
      `  Total Refunds   : ${s.formattedTotalRefunds.padEnd(16)}  Total Disputes    : ${s.formattedTotalDisputes}`
    );
    lines.push(
      `  Adjustments/FX  : ${s.formattedTotalAdjustments.padEnd(16)}  Net Activity      : ${s.formattedNetAccountActivity}`
    );
    lines.push(
      `  Reconciliation  : ${s.reconciliation.reconciled ? 'RECONCILED' : 'MISMATCH'} (Opening + Credits - Debits = Closing)`
    );
    lines.push('------------------------------------------------------------------------------');
  }

  lines.push(`LEDGER TRANSACTIONS (${transactions.length} entries)`);
  if (transactions.length === 0) {
    lines.push('  No posted ledger transactions recorded in this reporting window.');
  } else {
    for (const row of transactions) {
      lines.push(
        `${row.paymentDateTime.slice(0, 19)} | ${row.category.padEnd(15)} | ${row.currency} ${row.formattedNetLedgerImpact.padStart(12)} | Bal: ${row.formattedBalanceAfter}`
      );
      lines.push(
        `  ID:${row.transactionId.slice(0, 16)} Ref:${row.reference} Cust:${row.customerName} Via:${row.paymentMethod} (${row.paymentProvider}) Payout:${row.payoutId}`
      );
    }
  }

  if (payoutReconciliation.length > 0) {
    lines.push('------------------------------------------------------------------------------');
    lines.push(`PAYMENT-TO-PAYOUT RECONCILIATION (${payoutReconciliation.length} payouts)`);
    for (const grp of payoutReconciliation) {
      lines.push(
        `  Payout ${grp.payoutId} (${grp.currency} ${grp.formattedPayoutAmount}) -> ${grp.destinationLabel} [${grp.reconciled ? 'RECONCILED' : 'PARTIAL'}]`
      );
      for (const p of grp.contributingPayments) {
        lines.push(
          `    - Payment ${p.paymentReference} (${p.customerName}): Allocated ${p.formattedAllocated} (${p.sharePct})`
        );
      }
    }
  }

  if (taxSummary.rows.length > 0) {
    lines.push('------------------------------------------------------------------------------');
    lines.push(
      `TAX SUMMARY (${taxSummary.taxTransactionsCount} tax tx, ${taxSummary.invoicesCount} invoices, ${taxSummary.whtCertificatesCount} WHT certs)`
    );
    for (const tr of taxSummary.rows) {
      lines.push(
        `  ${tr.jurisdictionCode} (${tr.currency}): Taxable ${tr.formattedTaxableSales} | Tax ${tr.formattedConsumptionTax} | WHT ${tr.formattedWhtDeducted}`
      );
    }
  }

  return buildMultiPagePdfBuffer(lines);
}

export function renderBusinessStatementXlsxBuffer(statement: BusinessFinancialStatement): Buffer {
  const { header, currencySummaries, transactions, payoutReconciliation, taxSummary } = statement;

  const summarySheet: XlsxWorksheetInput = {
    name: 'Statement Summary',
    columns: ['Section', 'Field / Currency', 'Value', 'Notes'],
    rows: [
      ['Business Info', 'Statement ID', header.statementId, header.reportType],
      ['Business Info', 'Business Name', header.businessName, header.legalEntityName],
      ['Business Info', 'Business ID / Merchant ID', `${header.businessId} / ${header.merchantId}`, header.ledgerSource],
      ['Business Info', 'Billing Address', header.billingAddress || 'Not configured', `TIN: ${header.tin || 'N/A'}`],
      ['Business Info', 'Period Start', header.periodStart, 'UTC'],
      ['Business Info', 'Period End', header.periodEnd, header.periodLabel],
      ['Business Info', 'Generated At', header.generatedAt, `Currencies: ${header.currenciesCovered.join(', ')}`],
      ...currencySummaries.flatMap((s) => [
        ['Reconciliation', `${s.currency} Opening Balance`, s.formattedOpeningBalance, s.ledgerCodes.join(', ')],
        ['Reconciliation', `${s.currency} Total Credits`, s.formattedTotalCredits, 'Ledger Credits'],
        ['Reconciliation', `${s.currency} Total Debits`, s.formattedTotalDebits, 'Ledger Debits'],
        ['Reconciliation', `${s.currency} Closing Balance`, s.formattedClosingBalance, s.reconciliation.reconciled ? 'RECONCILED' : 'DISCREPANCY'],
        ['Reconciliation', `${s.currency} Available Balance`, s.formattedAvailableBalance, `Pending: ${s.formattedPendingBalance} | Reserved: ${s.formattedReservedBalance}`],
        ['Activity', `${s.currency} Successful Payments`, s.formattedTotalSuccessfulPayments, `${s.paidTransactionsCount} settled items`],
        ['Activity', `${s.currency} Refunds & Disputes`, `${s.formattedTotalRefunds} / ${s.formattedTotalDisputes}`, 'Refunds / Disputes'],
        ['Activity', `${s.currency} Fees (Payment / Payout)`, `${s.formattedTotalPaymentFees} / ${s.formattedTotalPayoutFees}`, 'Ledger Fee Revenue'],
        ['Activity', `${s.currency} Total Payouts`, s.formattedTotalPayouts, `Adjustments: ${s.formattedTotalAdjustments}`],
        ['Activity', `${s.currency} Net Account Activity`, s.formattedNetAccountActivity, s.reconciliation.formula],
      ]),
    ],
  };

  const txSheet: XlsxWorksheetInput = {
    name: 'Ledger Transactions',
    columns: [
      'Transaction ID',
      'Ledger Entry #',
      'Reference',
      'Category',
      'Customer Name',
      'Customer Email',
      'Description',
      'Payment Method',
      'Payment Provider',
      'Payment Date/Time',
      'Settlement Date',
      'Payout ID',
      'Currency',
      'Gross Amount',
      'Fee Amount',
      'Net Ledger Impact',
      'Balance After Transaction',
      'Refund Status',
      'Status',
      'Metadata',
    ],
    rows: transactions.map((r) => [
      r.transactionId,
      r.journalEntryNumber,
      r.reference,
      r.category,
      r.customerName,
      r.customerEmail,
      r.description,
      r.paymentMethod,
      r.paymentProvider,
      r.paymentDateTime,
      r.settlementDate,
      r.payoutId,
      r.currency,
      r.formattedGrossAmount,
      r.formattedFeeAmount,
      r.formattedNetLedgerImpact,
      r.formattedBalanceAfter,
      r.refundStatus,
      r.status,
      JSON.stringify(r.metadata),
    ]),
  };

  const payoutSheet: XlsxWorksheetInput = {
    name: 'Payout Reconciliation',
    columns: [
      'Payout ID',
      'Payout Reference',
      'Currency',
      'Payout Amount',
      'Destination',
      'Payout Date',
      'Reconciled',
      'Contributing Payment Ref',
      'Customer Name',
      'Payment Date',
      'Allocated Amount',
      'Share %',
    ],
    rows: payoutReconciliation.flatMap((grp) =>
      grp.contributingPayments.length > 0
        ? grp.contributingPayments.map((cp) => [
            grp.payoutId,
            grp.payoutReference,
            grp.currency,
            grp.formattedPayoutAmount,
            grp.destinationLabel,
            grp.payoutDate,
            grp.reconciled ? 'RECONCILED' : 'UNALLOCATED_GAP',
            cp.paymentReference,
            cp.customerName,
            cp.paymentDate,
            cp.formattedAllocated,
            cp.sharePct,
          ])
        : [
            [
              grp.payoutId,
              grp.payoutReference,
              grp.currency,
              grp.formattedPayoutAmount,
              grp.destinationLabel,
              grp.payoutDate,
              'NO_LINKED_INFLOWS',
              '—',
              '—',
              '—',
              '0.00',
              '0.00%',
            ],
          ]
    ),
  };

  const taxSheet: XlsxWorksheetInput = {
    name: 'Tax Summary',
    columns: [
      'Jurisdiction',
      'Currency',
      'Taxable Sales',
      'Consumption Tax (VAT/GST/Sales)',
      'Withholding Tax (WHT)',
      'Transaction Count',
    ],
    rows: taxSummary.rows.map((tr) => [
      tr.jurisdictionCode,
      tr.currency,
      tr.formattedTaxableSales,
      tr.formattedConsumptionTax,
      tr.formattedWhtDeducted,
      tr.transactionCount,
    ]),
  };

  return buildXlsxWorkbookBuffer([summarySheet, txSheet, payoutSheet, taxSheet]);
}
