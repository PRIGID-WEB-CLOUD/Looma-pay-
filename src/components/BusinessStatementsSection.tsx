// LOOMA PAY — Stripe-Grade Business Financial Reporting & Statements Engine UI
// Connects strictly to /v1/businesses/:id/statements (double-entry ledger authoritative backend).

import React, { useCallback, useEffect, useState } from 'react';
import {
  Download,
  FileSpreadsheet,
  FileText,
  RefreshCw,
  Search,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { apiFetch, readApiJson } from '../utils/api';
import { CheckoutBrandBadge } from './CheckoutBrandBadge';

export type StatementReportType =
  | 'MONTHLY'
  | 'DAILY'
  | 'CUSTOM'
  | 'PAYOUT_STATEMENT'
  | 'FEE_STATEMENT'
  | 'TAX_STATEMENT'
  | 'REFUND_DISPUTE'
  | 'MULTI_CURRENCY';

interface CurrencyStatementSummary {
  currency: string;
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
  categoryCounts: Record<string, number>;
  reconciliation: {
    formula: string;
    expectedClosingMinor: string;
    actualClosingMinor: string;
    discrepancyMinor: string;
    reconciled: boolean;
  };
}

interface StatementTransactionRow {
  transactionId: string;
  journalEntryNumber: string;
  reference: string;
  category: string;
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
  netLedgerImpactMinor: string;
  balanceAfterMinor: string;
  formattedGrossAmount: string;
  formattedFeeAmount: string;
  formattedNetLedgerImpact: string;
  formattedBalanceAfter: string;
  refundStatus: string;
  status: string;
  metadata: Record<string, string>;
}

interface PayoutReconciliationGroup {
  payoutId: string;
  payoutReference: string;
  currency: string;
  formattedPayoutAmount: string;
  formattedFee: string;
  destinationLabel: string;
  payoutDate: string;
  status: string;
  formattedAllocatedTotal: string;
  unallocatedGapMinor: string;
  reconciled: boolean;
  contributingPayments: Array<{
    transactionId: string;
    journalEntryNumber: string;
    paymentReference: string;
    customerName: string;
    paymentDate: string;
    formattedAllocated: string;
    sharePct: string;
  }>;
}

interface DisputeStatementRecord {
  disputeId: string;
  paymentIntentId: string;
  currency: string;
  formattedAmount: string;
  reason: string;
  status: string;
  evidenceDueBy: string;
  createdAt: string;
  resolvedAt: string | null;
}

interface BusinessFinancialStatement {
  header: {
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
    ledgerSource: string;
  };
  currencySummaries: CurrencyStatementSummary[];
  transactions: StatementTransactionRow[];
  payoutReconciliation: PayoutReconciliationGroup[];
  disputes: DisputeStatementRecord[];
  taxSummary: {
    taxTransactionsCount: number;
    invoicesCount: number;
    creditNotesCount: number;
    whtCertificatesCount: number;
    rows: Array<{
      jurisdictionCode: string;
      currency: string;
      formattedTaxableSales: string;
      formattedConsumptionTax: string;
      formattedWhtDeducted: string;
      transactionCount: number;
    }>;
  };
  failedTransactions: Array<{
    id: string;
    reference: string;
    type: string;
    currency: string;
    formattedAmount: string;
    status: string;
    createdAt: string;
  }>;
  supportedCategories: string[];
}

interface BusinessStatementsSectionProps {
  businessId: string;
  businessIcon?: string;
  businessAccent?: string;
  availableCurrencies: string[];
  onNavigate: (path: string) => void;
}

const REPORT_TYPE_TABS: Array<{ id: StatementReportType; label: string }> = [
  { id: 'MONTHLY', label: 'Monthly' },
  { id: 'DAILY', label: 'Daily' },
  { id: 'CUSTOM', label: 'Custom Dates' },
  { id: 'PAYOUT_STATEMENT', label: 'Payouts' },
  { id: 'FEE_STATEMENT', label: 'Fees' },
  { id: 'TAX_STATEMENT', label: 'Tax' },
  { id: 'REFUND_DISPUTE', label: 'Refunds & Disputes' },
  { id: 'MULTI_CURRENCY', label: 'Multi-Currency' },
];

const CATEGORY_OPTIONS = [
  'ALL',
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

function formatCategoryLabel(category: string): string {
  return category
    .split('_')
    .map((p) => p.charAt(0) + p.slice(1).toLowerCase())
    .join(' ');
}

export const BusinessStatementsSection: React.FC<BusinessStatementsSectionProps> = ({
  businessId,
  businessIcon,
  businessAccent,
  availableCurrencies,
  onNavigate,
}) => {
  const now = new Date();
  const defaultMonth = now.toISOString().slice(0, 7);
  const defaultDate = now.toISOString().slice(0, 10);

  const [reportType, setReportType] = useState<StatementReportType>('MONTHLY');
  const [month, setMonth] = useState<string>(defaultMonth);
  const [dailyDate, setDailyDate] = useState<string>(defaultDate);
  const [startDate, setStartDate] = useState<string>(`${defaultMonth}-01`);
  const [endDate, setEndDate] = useState<string>(defaultDate);
  const [currencyFilter, setCurrencyFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [activeSubView, setActiveSubView] = useState<
    'LEDGER_TRANSACTIONS' | 'PAYOUT_RECONCILIATION' | 'DISPUTES_REFUNDS' | 'TAX_SUMMARY'
  >('LEDGER_TRANSACTIONS');

  const [statement, setStatement] = useState<BusinessFinancialStatement | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [exportingFormat, setExportingFormat] = useState<'pdf' | 'csv' | 'xlsx' | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const buildQueryParams = useCallback(() => {
    const qs = new URLSearchParams();
    qs.set('reportType', reportType);
    if (reportType === 'MONTHLY') {
      qs.set('month', month);
    } else if (reportType === 'DAILY') {
      qs.set('date', dailyDate);
    } else if (reportType === 'CUSTOM') {
      qs.set('startDate', startDate);
      qs.set('endDate', endDate);
    }
    if (currencyFilter !== 'ALL') qs.set('currency', currencyFilter);
    if (categoryFilter !== 'ALL') qs.set('category', categoryFilter);
    if (searchQuery.trim()) qs.set('search', searchQuery.trim());
    return qs.toString();
  }, [reportType, month, dailyDate, startDate, endDate, currencyFilter, categoryFilter, searchQuery]);

  const loadStatement = useCallback(async () => {
    if (!businessId) return;
    setLoading(true);
    setError(null);
    try {
      const qs = buildQueryParams();
      const res = await apiFetch(`/v1/businesses/${encodeURIComponent(businessId)}/statements?${qs}`);
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Could not load business financial statement.');
      setStatement(data.statement);
    } catch (err: any) {
      setError(err?.message || 'Unable to load business financial statement.');
    } finally {
      setLoading(false);
    }
  }, [businessId, buildQueryParams]);

  useEffect(() => {
    void loadStatement();
  }, [loadStatement]);

  useEffect(() => {
    if (reportType === 'PAYOUT_STATEMENT') setActiveSubView('PAYOUT_RECONCILIATION');
    else if (reportType === 'TAX_STATEMENT') setActiveSubView('TAX_SUMMARY');
    else if (reportType === 'REFUND_DISPUTE') setActiveSubView('DISPUTES_REFUNDS');
    else setActiveSubView('LEDGER_TRANSACTIONS');
  }, [reportType]);

  async function handleExport(format: 'pdf' | 'csv' | 'xlsx') {
    setExportingFormat(format);
    setStatusMessage(null);
    setError(null);
    try {
      const qs = buildQueryParams();
      const res = await apiFetch(
        `/v1/businesses/${encodeURIComponent(businessId)}/statements/export.${format}?${qs}`
      );
      if (!res.ok) {
        const errData = await readApiJson(res);
        throw new Error(errData.error || `Could not export ${format.toUpperCase()} statement.`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const stmtId = statement?.header.statementId || `looma-statement-${defaultDate}`;
      a.download = `${stmtId}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
      setStatusMessage(`Downloaded ${format.toUpperCase()} business statement (${stmtId}.${format}).`);
    } catch (err: any) {
      setError(err?.message || `Failed to export ${format.toUpperCase()} statement.`);
    } finally {
      setExportingFormat(null);
    }
  }

  const currencySelectOptions = Array.from(
    new Set(['ALL', ...availableCurrencies, ...(statement?.header.currenciesCovered || [])])
  );

  return (
    <div className="space-y-6" data-testid="business-statements-engine">
      {/* 1. Controls & Export Toolbar */}
      <div className="p-5 bg-white rounded-xl border border-slate-200 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full"
            role="tablist"
            aria-label="Statement Report Types"
          >
            {REPORT_TYPE_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={reportType === tab.id}
                onClick={() => setReportType(tab.id)}
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  reportType === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 max-w-full">
            <button
              type="button"
              onClick={() => void handleExport('pdf')}
              disabled={exportingFormat !== null || loading}
              className="px-3 py-2 min-h-[38px] text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <FileText className="w-3.5 h-3.5" />
              {exportingFormat === 'pdf' ? 'Exporting PDF...' : 'Download PDF'}
            </button>
            <button
              type="button"
              onClick={() => void handleExport('csv')}
              disabled={exportingFormat !== null || loading}
              className="px-3 py-2 min-h-[38px] text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              {exportingFormat === 'csv' ? 'Exporting CSV...' : 'Download CSV'}
            </button>
            <button
              type="button"
              onClick={() => void handleExport('xlsx')}
              disabled={exportingFormat !== null || loading}
              className="px-3 py-2 min-h-[38px] text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              {exportingFormat === 'xlsx' ? 'Exporting XLSX...' : 'Download XLSX'}
            </button>
          </div>
        </div>

        {/* Date Period, Currency, Category & Search Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-2 border-t border-slate-100">
          {reportType === 'MONTHLY' && (
            <div>
              <label htmlFor="stmt-month" className="block text-xs font-medium text-slate-600 mb-1">
                Statement Month
              </label>
              <input
                id="stmt-month"
                type="month"
                value={month}
                onChange={(e) => setMonth(e.target.value)}
                className="w-full px-3 py-2 min-h-[40px] text-xs font-mono bg-white border border-slate-300 rounded-lg"
              />
            </div>
          )}

          {reportType === 'DAILY' && (
            <div>
              <label htmlFor="stmt-daily-date" className="block text-xs font-medium text-slate-600 mb-1">
                Statement Date
              </label>
              <input
                id="stmt-daily-date"
                type="date"
                value={dailyDate}
                onChange={(e) => setDailyDate(e.target.value)}
                className="w-full px-3 py-2 min-h-[40px] text-xs font-mono bg-white border border-slate-300 rounded-lg"
              />
            </div>
          )}

          {reportType === 'CUSTOM' && (
            <>
              <div>
                <label htmlFor="stmt-start-date" className="block text-xs font-medium text-slate-600 mb-1">
                  Start Date
                </label>
                <input
                  id="stmt-start-date"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full px-3 py-2 min-h-[40px] text-xs font-mono bg-white border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="stmt-end-date" className="block text-xs font-medium text-slate-600 mb-1">
                  End Date
                </label>
                <input
                  id="stmt-end-date"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full px-3 py-2 min-h-[40px] text-xs font-mono bg-white border border-slate-300 rounded-lg"
                />
              </div>
            </>
          )}

          <div>
            <label htmlFor="stmt-currency" className="block text-xs font-medium text-slate-600 mb-1">
              Account Currency
            </label>
            <select
              id="stmt-currency"
              value={currencyFilter}
              onChange={(e) => setCurrencyFilter(e.target.value)}
              className="w-full px-3 py-2 min-h-[40px] text-xs bg-white border border-slate-300 rounded-lg"
            >
              {currencySelectOptions.map((curr) => (
                <option key={curr} value={curr}>
                  {curr === 'ALL' ? 'All Currencies' : curr}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="stmt-category" className="block text-xs font-medium text-slate-600 mb-1">
              Ledger Category
            </label>
            <select
              id="stmt-category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full px-3 py-2 min-h-[40px] text-xs bg-white border border-slate-300 rounded-lg"
            >
              {CATEGORY_OPTIONS.map((cat) => (
                <option key={cat} value={cat}>
                  {cat === 'ALL' ? 'All Categories (15)' : formatCategoryLabel(cat)}
                </option>
              ))}
            </select>
          </div>

          <div className={reportType === 'CUSTOM' ? 'sm:col-span-2 lg:col-span-1' : 'lg:col-span-2'}>
            <label htmlFor="stmt-search" className="block text-xs font-medium text-slate-600 mb-1">
              Search Ledger Entries
            </label>
            <div className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="stmt-search"
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tx ID, customer, payout ID, ref..."
                  className="w-full pl-8 pr-3 py-2 min-h-[40px] text-xs bg-white border border-slate-300 rounded-lg"
                />
              </div>
              <button
                type="button"
                aria-label="Refresh financial statement"
                onClick={() => void loadStatement()}
                className="px-3 py-2 min-h-[40px] text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>
        </div>
      </div>

      {statusMessage && (
        <div
          role="status"
          className="px-4 py-3 text-xs font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="px-4 py-3 text-xs font-medium text-red-900 bg-red-50 border border-red-200 rounded-xl flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadStatement()}
            className="text-xs font-semibold text-red-800 underline shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {loading && !statement && (
        <div className="p-6 bg-white rounded-xl border border-slate-200 space-y-4">
          <div className="h-6 w-64 bg-slate-100 rounded animate-pulse" />
          <div className="h-24 w-full bg-slate-100 rounded animate-pulse" />
          <div className="h-40 w-full bg-slate-100 rounded animate-pulse" />
        </div>
      )}

      {statement && (
        <>
          {/* 2. Official Business Statement Header Document Block */}
          <div className="p-6 bg-white rounded-xl border border-slate-200 space-y-5">
            <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4 pb-5 border-b border-slate-200">
              <div className="flex items-start gap-3.5">
                <CheckoutBrandBadge
                  name={statement.header.businessName}
                  icon={businessIcon}
                  accent={businessAccent}
                  logoUrl={statement.header.logoUrl || undefined}
                  size="md"
                />
                <div className="space-y-1">
                  <h2 className="text-lg font-bold text-slate-900">
                    {statement.header.businessName}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {statement.header.legalEntityName} · Business ID:{' '}
                    <span className="font-mono text-slate-700">{statement.header.businessId}</span> ·
                    Merchant ID:{' '}
                    <span className="font-mono text-slate-700">{statement.header.merchantId}</span>
                  </p>
                  <p className="text-xs text-slate-600">
                    Billing Address:{' '}
                    {statement.header.billingAddress ? (
                      <span className="text-slate-800 font-medium">
                        {statement.header.billingAddress}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onNavigate('/business/settings')}
                        className="text-blue-600 hover:underline font-medium"
                      >
                        Not configured — add in Business Settings
                      </button>
                    )}
                    {statement.header.tin && (
                      <>
                        {' · '}TIN: <span className="font-mono">{statement.header.tin}</span>
                      </>
                    )}
                  </p>
                </div>
              </div>

              <div className="text-xs text-slate-600 md:text-right space-y-1 font-mono tabular-nums">
                <div className="font-semibold text-slate-900">
                  Statement ID: {statement.header.statementId}
                </div>
                <div>
                  Period: {statement.header.periodStart.slice(0, 10)} to{' '}
                  {statement.header.periodEnd.slice(0, 10)}
                </div>
                <div>Generated: {statement.header.generatedAt.slice(0, 19).replace('T', ' ')} UTC</div>
                <div className="text-slate-500">
                  Currency: {statement.header.accountCurrency} · Ledger-derived
                </div>
              </div>
            </div>

            {/* 3. Multi-Currency Financial Summary & Reconciliation */}
            <div className="space-y-6">
              {statement.currencySummaries.map((summary) => (
                <div key={summary.currency} className="space-y-4 pt-2 border-t first:border-t-0 first:pt-0 border-slate-100">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">
                        {summary.currency} Financial Summary
                      </h3>
                      <p className="text-xs text-slate-500 font-mono">
                        Ledger Accounts: {summary.ledgerCodes.join(', ') || 'No accounts'} ·{' '}
                        {summary.paidTransactionsCount} Paid · {summary.failedTransactionsCount} Failed
                      </p>
                    </div>
                    <div
                      className={`text-xs font-mono tabular-nums font-semibold ${
                        summary.reconciliation.reconciled ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {summary.formattedOpeningBalance} + {summary.formattedTotalCredits} -{' '}
                      {summary.formattedTotalDebits} = {summary.formattedClosingBalance} ·{' '}
                      {summary.reconciliation.reconciled ? 'RECONCILED' : 'DISCREPANCY'}
                    </div>
                  </div>

                  {/* Balance & Activity Strip (Clean 7x2 border grid, zero nested card clutter) */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-px bg-slate-200 border border-slate-200 rounded-lg overflow-hidden">
                    {[
                      { label: 'Opening Balance', val: summary.formattedOpeningBalance },
                      { label: 'Closing Balance', val: summary.formattedClosingBalance },
                      { label: 'Available Balance', val: summary.formattedAvailableBalance },
                      { label: 'Pending Holds', val: summary.formattedPendingBalance },
                      { label: 'Rolling Reserves', val: summary.formattedReservedBalance },
                      { label: 'Total Credits', val: summary.formattedTotalCredits },
                      { label: 'Net Activity', val: summary.formattedNetAccountActivity },
                      { label: 'Successful Payments', val: summary.formattedTotalSuccessfulPayments },
                      { label: 'Refunds', val: summary.formattedTotalRefunds },
                      { label: 'Disputes / Chargebacks', val: summary.formattedTotalDisputes },
                      { label: 'Payment Fees', val: summary.formattedTotalPaymentFees },
                      { label: 'Payout Fees', val: summary.formattedTotalPayoutFees },
                      { label: 'Total Payouts', val: summary.formattedTotalPayouts },
                      { label: 'Adjustments & FX', val: summary.formattedTotalAdjustments },
                    ].map((metric) => (
                      <div key={metric.label} className="bg-white p-3">
                        <div className="text-[11px] text-slate-500 truncate">{metric.label}</div>
                        <div className="text-sm font-semibold font-mono tabular-nums text-slate-900 mt-1">
                          {metric.val}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 4. Statement Detail View Switcher */}
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {[
                  {
                    id: 'LEDGER_TRANSACTIONS',
                    label: `Ledger Transactions (${statement.transactions.length})`,
                  },
                  {
                    id: 'PAYOUT_RECONCILIATION',
                    label: `Payment-to-Payout Reconciliation (${statement.payoutReconciliation.length})`,
                  },
                  {
                    id: 'DISPUTES_REFUNDS',
                    label: `Disputes & Failed (${statement.disputes.length + statement.failedTransactions.length})`,
                  },
                  {
                    id: 'TAX_SUMMARY',
                    label: `Tax Summary (${statement.taxSummary.taxTransactionsCount})`,
                  },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveSubView(tab.id as any)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      activeSubView === tab.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <span className="text-xs text-slate-500">
                Calculated from posted double-entry journal lines
              </span>
            </div>

            {activeSubView === 'LEDGER_TRANSACTIONS' && (
              <div className="overflow-x-auto">
                {statement.transactions.length === 0 ? (
                  <div className="p-10 text-center space-y-2">
                    <p className="text-sm font-medium text-slate-800">
                      No posted ledger transactions found for this period and filter.
                    </p>
                    <p className="text-xs text-slate-500">
                      Switch the statement period above or reset filters to inspect full business ledger activity.
                    </p>
                  </div>
                ) : (
                  <table className="w-full text-left border-collapse text-[11.5px]">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-semibold">
                        <th className="py-2.5 px-2 whitespace-nowrap">Date (UTC)</th>
                        <th className="py-2.5 px-2 whitespace-nowrap">Tx &amp; Ledger #</th>
                        <th className="py-2.5 px-2 whitespace-nowrap">Category</th>
                        <th className="py-2.5 px-2 whitespace-nowrap">Customer</th>
                        <th className="py-2.5 px-2 whitespace-nowrap">Description</th>
                        <th className="py-2.5 px-2 whitespace-nowrap">Method / Provider</th>
                        <th className="py-2.5 px-2 whitespace-nowrap">Payout ID</th>
                        <th className="py-2.5 px-2 whitespace-nowrap text-right">Gross</th>
                        <th className="py-2.5 px-2 whitespace-nowrap text-right">Fee</th>
                        <th className="py-2.5 px-2 whitespace-nowrap text-right">Net Impact</th>
                        <th className="py-2.5 px-2 whitespace-nowrap text-right">Balance</th>
                        <th className="py-2.5 px-2 whitespace-nowrap">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {statement.transactions.map((row) => {
                        const isPositive = BigInt(row.netLedgerImpactMinor) >= 0n;
                        return (
                          <tr key={`${row.journalEntryNumber}-${row.transactionId}`} className="hover:bg-slate-50/70">
                            <td className="py-2.5 px-2 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                              <div>{row.paymentDateTime.slice(0, 10)}</div>
                              <div className="text-[10.5px] text-slate-400">
                                {row.paymentDateTime.slice(11, 19)}
                              </div>
                            </td>
                            <td className="py-2.5 px-2 font-mono text-slate-700 max-w-[132px]">
                              <div className="font-medium text-slate-900 truncate" title={row.reference}>
                                {row.reference}
                              </div>
                              <div
                                className="text-[10.5px] text-slate-400 truncate"
                                title={`${row.transactionId} · ${row.journalEntryNumber}`}
                              >
                                {row.transactionId.slice(0, 12)} · {row.journalEntryNumber}
                              </div>
                            </td>
                            <td className="py-2.5 px-2 font-medium text-slate-800 whitespace-nowrap">
                              {formatCategoryLabel(row.category)}
                            </td>
                            <td className="py-2.5 px-2 max-w-[100px]">
                              <div className="text-slate-900 font-medium truncate" title={row.customerName}>
                                {row.customerName}
                              </div>
                              <div className="text-[10.5px] text-slate-500 truncate" title={row.customerEmail}>
                                {row.customerEmail}
                              </div>
                            </td>
                            <td className="py-2.5 px-2 max-w-[138px]">
                              <div className="text-slate-800 truncate" title={row.description}>
                                {row.description}
                              </div>
                              <div
                                className="text-[10.5px] text-slate-400 font-mono truncate"
                                title={JSON.stringify(row.metadata)}
                              >
                                {Object.entries(row.metadata)
                                  .slice(0, 2)
                                  .map(([k, v]) => `${k}:${v}`)
                                  .join(' · ')}
                              </div>
                            </td>
                            <td className="py-2.5 px-2 max-w-[112px]">
                              <div className="text-slate-800 truncate" title={row.paymentMethod}>
                                {row.paymentMethod}
                              </div>
                              <div className="text-[10.5px] text-slate-500 truncate" title={row.paymentProvider}>
                                {row.paymentProvider}
                              </div>
                            </td>
                            <td className="py-2.5 px-2 font-mono max-w-[96px]">
                              <div className="text-slate-700 truncate">{row.settlementDate.slice(0, 10)}</div>
                              <div className="text-[10.5px] text-slate-500 truncate" title={row.payoutId}>
                                {row.payoutId}
                              </div>
                            </td>
                            <td className="py-2.5 px-2 font-mono tabular-nums text-right text-slate-800 whitespace-nowrap">
                              {row.formattedGrossAmount}
                            </td>
                            <td className="py-2.5 px-2 font-mono tabular-nums text-right text-slate-600 whitespace-nowrap">
                              {row.formattedFeeAmount}
                            </td>
                            <td
                              className={`py-2.5 px-2 font-mono tabular-nums text-right font-semibold whitespace-nowrap ${
                                isPositive ? 'text-emerald-700' : 'text-red-700'
                              }`}
                            >
                              {row.formattedNetLedgerImpact}
                            </td>
                            <td className="py-2.5 px-2 font-mono tabular-nums text-right font-semibold text-slate-900 whitespace-nowrap">
                              {row.formattedBalanceAfter}
                            </td>
                            <td className="py-2.5 px-2 whitespace-nowrap text-slate-700">
                              <div>{row.status}</div>
                              <div className="text-[10.5px] text-slate-400">
                                {row.refundStatus}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {activeSubView === 'PAYOUT_RECONCILIATION' && (
              <div className="p-5 space-y-4">
                {statement.payoutReconciliation.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No settled payouts recorded during this statement window.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                    {statement.payoutReconciliation.map((grp) => (
                      <div key={grp.payoutId} className="p-4 space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                          <div>
                            <div className="text-xs font-semibold text-slate-900 font-mono">
                              Payout {grp.payoutId} · {grp.payoutReference}
                            </div>
                            <div className="text-xs text-slate-500">
                              {grp.destinationLabel} · {grp.payoutDate.slice(0, 19).replace('T', ' ')} UTC
                            </div>
                          </div>
                          <div className="text-xs font-mono tabular-nums sm:text-right">
                            <span className="font-semibold text-slate-900">
                              {grp.formattedPayoutAmount}
                            </span>{' '}
                            <span className="text-slate-500">
                              (Allocated {grp.formattedAllocatedTotal} · Fee {grp.formattedFee})
                            </span>{' '}
                            <span
                              className={
                                grp.reconciled ? 'text-emerald-700 font-semibold' : 'text-amber-700 font-semibold'
                              }
                            >
                              {grp.reconciled ? 'RECONCILED' : 'PARTIAL'}
                            </span>
                          </div>
                        </div>

                        {grp.contributingPayments.length > 0 && (
                          <div className="overflow-x-auto">
                            <table className="w-full text-left text-xs border-t border-slate-100">
                              <thead>
                                <tr className="text-slate-500">
                                  <th className="py-1.5 pr-3">Contributing Payment</th>
                                  <th className="py-1.5 pr-3">Ledger Entry</th>
                                  <th className="py-1.5 pr-3">Customer</th>
                                  <th className="py-1.5 pr-3">Payment Date</th>
                                  <th className="py-1.5 pr-3 text-right">Allocated</th>
                                  <th className="py-1.5 text-right">Payout Share</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-50">
                                {grp.contributingPayments.map((cp, idx) => (
                                  <tr key={`${grp.payoutId}-${cp.transactionId}-${idx}`}>
                                    <td className="py-1.5 pr-3 font-mono text-slate-800">
                                      {cp.paymentReference}
                                    </td>
                                    <td className="py-1.5 pr-3 font-mono text-slate-500">
                                      {cp.journalEntryNumber}
                                    </td>
                                    <td className="py-1.5 pr-3 text-slate-700">{cp.customerName}</td>
                                    <td className="py-1.5 pr-3 font-mono text-slate-500">
                                      {cp.paymentDate.slice(0, 10)}
                                    </td>
                                    <td className="py-1.5 pr-3 font-mono tabular-nums text-right text-slate-900">
                                      {cp.formattedAllocated}
                                    </td>
                                    <td className="py-1.5 font-mono tabular-nums text-right text-slate-600">
                                      {cp.sharePct}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeSubView === 'DISPUTES_REFUNDS' && (
              <div className="p-5 space-y-5">
                <div>
                  <h4 className="text-xs font-semibold text-slate-900 mb-2">
                    Active &amp; Resolved Disputes ({statement.disputes.length})
                  </h4>
                  {statement.disputes.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      No disputes recorded in this statement period.
                    </p>
                  ) : (
                    <div className="overflow-x-auto border border-slate-200 rounded-lg">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                          <tr>
                            <th className="py-2 px-3">Dispute ID</th>
                            <th className="py-2 px-3">Payment Intent</th>
                            <th className="py-2 px-3">Reason</th>
                            <th className="py-2 px-3 text-right">Disputed Amount</th>
                            <th className="py-2 px-3">Status</th>
                            <th className="py-2 px-3">Evidence Due</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {statement.disputes.map((d) => (
                            <tr key={d.disputeId}>
                              <td className="py-2 px-3 font-mono">{d.disputeId}</td>
                              <td className="py-2 px-3 font-mono text-slate-600">{d.paymentIntentId}</td>
                              <td className="py-2 px-3">{d.reason}</td>
                              <td className="py-2 px-3 font-mono tabular-nums text-right">
                                {d.formattedAmount}
                              </td>
                              <td className="py-2 px-3 font-medium">{d.status}</td>
                              <td className="py-2 px-3 font-mono text-slate-500">
                                {d.evidenceDueBy.slice(0, 10)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                <div>
                  <h4 className="text-xs font-semibold text-slate-900 mb-2">
                    Failed / Declined Transactions ({statement.failedTransactions.length})
                  </h4>
                  {statement.failedTransactions.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      No failed transactions in this reporting window.
                    </p>
                  ) : (
                    <div className="overflow-x-auto border border-slate-200 rounded-lg">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                          <tr>
                            <th className="py-2 px-3">Reference</th>
                            <th className="py-2 px-3">Type</th>
                            <th className="py-2 px-3 text-right">Amount</th>
                            <th className="py-2 px-3">Status</th>
                            <th className="py-2 px-3">Timestamp</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {statement.failedTransactions.map((ft) => (
                            <tr key={ft.id}>
                              <td className="py-2 px-3 font-mono">{ft.reference}</td>
                              <td className="py-2 px-3">{ft.type}</td>
                              <td className="py-2 px-3 font-mono tabular-nums text-right">
                                {ft.formattedAmount}
                              </td>
                              <td className="py-2 px-3 text-red-700 font-medium">{ft.status}</td>
                              <td className="py-2 px-3 font-mono text-slate-500">
                                {ft.createdAt.slice(0, 19).replace('T', ' ')} UTC
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeSubView === 'TAX_SUMMARY' && (
              <div className="p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs text-slate-600">
                    Tax Transactions: <strong className="font-mono">{statement.taxSummary.taxTransactionsCount}</strong> ·
                    Invoices: <strong className="font-mono">{statement.taxSummary.invoicesCount}</strong> ·
                    Credit Notes: <strong className="font-mono">{statement.taxSummary.creditNotesCount}</strong> ·
                    WHT Certificates: <strong className="font-mono">{statement.taxSummary.whtCertificatesCount}</strong>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('/business/platform/tax')}
                    className="text-xs font-semibold text-blue-600 hover:underline"
                  >
                    Open Looma Tax Workspace
                  </button>
                </div>

                {statement.taxSummary.rows.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No committed Looma Tax or WHT entries recorded during this statement period.
                  </p>
                ) : (
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <tr>
                          <th className="py-2 px-3">Jurisdiction</th>
                          <th className="py-2 px-3">Currency</th>
                          <th className="py-2 px-3 text-right">Taxable Sales</th>
                          <th className="py-2 px-3 text-right">Consumption Tax</th>
                          <th className="py-2 px-3 text-right">WHT Deducted</th>
                          <th className="py-2 px-3 text-right">Entries</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {statement.taxSummary.rows.map((tr) => (
                          <tr key={`${tr.jurisdictionCode}-${tr.currency}`}>
                            <td className="py-2 px-3 font-semibold">{tr.jurisdictionCode}</td>
                            <td className="py-2 px-3 font-mono">{tr.currency}</td>
                            <td className="py-2 px-3 font-mono tabular-nums text-right">
                              {tr.formattedTaxableSales}
                            </td>
                            <td className="py-2 px-3 font-mono tabular-nums text-right">
                              {tr.formattedConsumptionTax}
                            </td>
                            <td className="py-2 px-3 font-mono tabular-nums text-right">
                              {tr.formattedWhtDeducted}
                            </td>
                            <td className="py-2 px-3 font-mono tabular-nums text-right">
                              {tr.transactionCount}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
