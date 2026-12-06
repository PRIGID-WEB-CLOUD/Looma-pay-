import React, { useEffect, useMemo, useState } from 'react';
import { Lock } from 'lucide-react';
import { apiFetch, readApiJson } from '../utils/api';
import { LoomaTaxInvoicesAndReports } from './LoomaTaxInvoicesAndReports';
import {
  LoomaTaxAdminOversightTab,
  LoomaTaxExemptionsAndWhtTab,
  LoomaTaxReconCalendarFilingTab,
} from './LoomaTaxComplianceTabs';
import type { PlatformSnapshot } from '../types';

interface LoomaTaxSectionProps {
  mode: 'business' | 'admin';
  snapshot: PlatformSnapshot;
  refreshSignal: number;
  onNotice: (next: { type: 'ok' | 'err'; text: string } | null) => void;
}

type TaxTabKey =
  | 'calculator'
  | 'invoices_reports'
  | 'exemptions_wht'
  | 'recon_calendar_filing'
  | 'oversight';

const TAX_TYPES = ['VAT', 'SALES_TAX', 'GST', 'WHT', 'DST', 'LEVY'] as const;
const PRODUCT_CATEGORIES = [
  'GENERAL',
  'DIGITAL_SERVICES',
  'SAAS',
  'PHYSICAL_GOODS',
  'FINANCIAL_FEES',
] as const;
const TAX_PROVIDERS = [
  'MANUAL_RULE',
  'GRA_EVAT',
  'FIRS_NG',
  'KRA_ETIMS',
  'EU_VIES',
  'STRIPE_TAX',
  'AVALARA',
  'TAXJAR',
] as const;
const BASE_CURRENCIES = ['GHS', 'USD', 'EUR', 'GBP', 'NGN', 'KES'] as const;

function parsePositiveMajorToMinorString(raw: string): string | null {
  const cleaned = raw.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const [whole, frac = ''] = cleaned.split('.');
  const minor = BigInt(whole) * 100n + BigInt(frac.padEnd(2, '0'));
  if (minor <= 0n) return null;
  return minor.toString();
}

function parsePercentToBps(raw: string): number | null {
  const cleaned = raw.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const pct = Number(cleaned);
  if (!Number.isFinite(pct) || pct < 0 || pct > 100) return null;
  return Math.round(pct * 100);
}

export function LoomaTaxSection({
  mode,
  snapshot,
  refreshSignal,
  onNotice,
}: LoomaTaxSectionProps) {
  const isAdminUser =
    snapshot.activePermissions.canAccessAdmin && snapshot.user.adminRole !== 'NONE';
  const adminBlocked = mode === 'admin' && !isAdminUser;

  const [activeTab, setActiveTab] = useState<TaxTabKey>('calculator');
  const [submittingAction, setSubmittingAction] = useState<string | null>(null);
  const [status, setStatus] = useState<any | null>(null);
  const [jurisdictions, setJurisdictions] = useState<any[]>([]);
  const [rules, setRules] = useState<any[]>([]);
  const [transactions, setTransactions] = useState<any[]>([]);
  const [liabilityReport, setLiabilityReport] = useState<any | null>(null);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [creditNotes, setCreditNotes] = useState<any[]>([]);
  const [reportPeriod, setReportPeriod] = useState<'DAILY' | 'MONTHLY' | 'QUARTERLY' | 'ANNUAL'>('MONTHLY');
  const [periodReport, setPeriodReport] = useState<any | null>(null);
  const [exemptions, setExemptions] = useState<any[]>([]);
  const [whtRules, setWhtRules] = useState<any[]>([]);
  const [whtCertificates, setWhtCertificates] = useState<any[]>([]);
  const [reconciliations, setReconciliations] = useState<any[]>([]);
  const [deadlines, setDeadlines] = useState<any[]>([]);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [filings, setFilings] = useState<any[]>([]);
  const [providers, setProviders] = useState<any[]>([]);
  const [failedCalculations, setFailedCalculations] = useState<any[]>([]);
  const [auditTrail, setAuditTrail] = useState<any[]>([]);

  // Admin Rule Form
  const [ruleCountry, setRuleCountry] = useState('GH');
  const [ruleSubdivision, setRuleSubdivision] = useState('');
  const [ruleTaxName, setRuleTaxName] = useState('');
  const [ruleTaxType, setRuleTaxType] = useState<(typeof TAX_TYPES)[number]>('VAT');
  const [ruleRatePercent, setRuleRatePercent] = useState('');
  const [ruleCategory, setRuleCategory] = useState<(typeof PRODUCT_CATEGORIES)[number]>('GENERAL');
  const [ruleAuthority, setRuleAuthority] = useState('');
  const [ruleProvider, setRuleProvider] = useState<(typeof TAX_PROVIDERS)[number]>('MANUAL_RULE');
  const [ruleReverseChargeB2B, setRuleReverseChargeB2B] = useState(false);

  // Calculator & Commit Form
  const [calcCountry, setCalcCountry] = useState('GH');
  const [calcSubdivision, setCalcSubdivision] = useState('');
  const [calcCurrency, setCalcCurrency] = useState('GHS');
  const [calcAmountMajor, setCalcAmountMajor] = useState('');
  const [calcCategory, setCalcCategory] = useState<(typeof PRODUCT_CATEGORIES)[number]>('GENERAL');
  const [calcBehavior, setCalcBehavior] = useState<'EXCLUSIVE' | 'INCLUSIVE'>('EXCLUSIVE');
  const [calcCustomerTaxId, setCalcCustomerTaxId] = useState('');
  const [calcReference, setCalcReference] = useState('');
  const [calcResult, setCalcResult] = useState<any | null>(null);
  const [calcError, setCalcError] = useState<string | null>(null);

  const availableCurrencies = useMemo(() => {
    const selectedJur = jurisdictions.find((j) => j.code === calcCountry);
    const set = new Set<string>(BASE_CURRENCIES);
    if (selectedJur?.defaultCurrency) set.add(selectedJur.defaultCurrency);
    return Array.from(set);
  }, [jurisdictions, calcCountry]);

  async function loadTaxData(periodOverride?: 'DAILY' | 'MONTHLY' | 'QUARTERLY' | 'ANNUAL') {
    if (adminBlocked) return;
    const errors: string[] = [];
    const fetchJson = async (url: string, apply: (data: any) => void) => {
      const res = await apiFetch(url);
      const data = await readApiJson(res);
      if (!res.ok) {
        errors.push(data?.error || `Request to ${url} failed.`);
        return;
      }
      apply(data);
    };

    const periodToLoad = periodOverride || reportPeriod;
    const requests: Promise<void>[] = [
      fetchJson('/v1/tax/status', (d) => setStatus(d)),
      fetchJson('/v1/tax/jurisdictions', (d) => setJurisdictions(d.jurisdictions || [])),
      fetchJson('/v1/tax/rules', (d) => setRules(d.rules || [])),
      fetchJson('/v1/tax/transactions', (d) => setTransactions(d.transactions || [])),
      fetchJson('/v1/tax/reports/liability', (d) => setLiabilityReport(d)),
      fetchJson('/v1/tax/invoices', (d) => {
        setInvoices(d.invoices || []);
        setCreditNotes(d.creditNotes || []);
      }),
      fetchJson(`/v1/tax/reports/summary?period=${periodToLoad}`, (d) => setPeriodReport(d)),
      fetchJson('/v1/tax/exemptions', (d) => setExemptions(d.exemptions || [])),
      fetchJson('/v1/tax/wht/rules', (d) => setWhtRules(d.rules || [])),
      fetchJson('/v1/tax/wht/certificates', (d) => setWhtCertificates(d.certificates || [])),
      fetchJson('/v1/tax/reconciliations', (d) => setReconciliations(d.runs || [])),
      fetchJson('/v1/tax/calendar', (d) => setDeadlines(d.deadlines || [])),
      fetchJson('/v1/tax/calendar/notifications', (d) => setNotifications(d.notifications || [])),
      fetchJson('/v1/tax/filings', (d) => setFilings(d.filings || [])),
      fetchJson('/v1/tax/failed-calculations', (d) => setFailedCalculations(d.failures || [])),
      fetchJson('/v1/tax/audit-trail', (d) => setAuditTrail(d.events || [])),
    ];

    if (mode === 'admin' || snapshot.user.accountType === 'BUSINESS') {
      requests.push(fetchJson('/v1/tax/providers', (d) => setProviders(d.providers || [])));
    }

    await Promise.all(requests);
    if (errors.length > 0) {
      onNotice({ type: 'err', text: errors[0] });
    }
  }

  useEffect(() => {
    void loadTaxData();
  }, [snapshot.user.id, mode, refreshSignal, adminBlocked]);

  if (adminBlocked) {
    return (
      <div className="p-6 sm:p-8 bg-white rounded-2xl border border-slate-200 max-w-2xl space-y-4">
        <div className="flex items-center gap-2.5 text-slate-700">
          <Lock className="w-5 h-5 text-blue-600 shrink-0" />
          <span className="text-sm font-semibold">Administrator Access Required</span>
        </div>
        <h2 className="text-xl font-bold text-slate-900">Sign in with an Admin Officer Profile</h2>
        <p className="text-sm text-slate-600 leading-relaxed">
          {snapshot.user.fullName} does not have administrative permissions to manage global Looma Tax rules.
        </p>
      </div>
    );
  }

  async function runAction(key: string, fn: () => Promise<void>) {
    if (submittingAction) return;
    setSubmittingAction(key);
    try {
      await fn();
    } catch (err: any) {
      onNotice({ type: 'err', text: err?.message || 'Tax action failed.' });
    } finally {
      setSubmittingAction(null);
    }
  }

  async function handleSaveRule(e: React.FormEvent) {
    e.preventDefault();
    onNotice(null);
    const rateBps = parsePercentToBps(ruleRatePercent);
    if (rateBps === null) {
      onNotice({ type: 'err', text: 'Enter a valid tax percentage between 0 and 100 (e.g. 15 or 8.25).' });
      return;
    }
    if (!ruleTaxName.trim() || !ruleAuthority.trim()) {
      onNotice({ type: 'err', text: 'Enter both a tax name and the governing tax authority.' });
      return;
    }
    await runAction('save_tax_rule', async () => {
      const res = await apiFetch('/v1/tax/rules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          countryCode: ruleCountry,
          subdivisionCode: ruleSubdivision.trim() || undefined,
          taxName: ruleTaxName.trim(),
          taxType: ruleTaxType,
          rateBps,
          productCategory: ruleCategory,
          taxAuthority: ruleAuthority.trim(),
          providerCode: ruleProvider,
          reverseChargeB2B: ruleReverseChargeB2B,
          active: true,
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) {
        onNotice({ type: 'err', text: data?.error || 'Unable to save tax rule.' });
        return;
      }
      setRuleSubdivision('');
      setRuleTaxName('');
      setRuleRatePercent('');
      setRuleAuthority('');
      setRuleReverseChargeB2B(false);
      onNotice({
        type: 'ok',
        text: `Tax rule '${data.rule.taxName}' (${data.rule.countryCode}${data.rule.subdivisionCode ? `-${data.rule.subdivisionCode}` : ''}) activated at ${(data.rule.rateBps / 100).toFixed(2)}%.`,
      });
      await loadTaxData();
    });
  }

  async function handleToggleRule(rule: any) {
    onNotice(null);
    await runAction(`toggle_rule_${rule.id}`, async () => {
      const res = await apiFetch(`/v1/tax/rules/${encodeURIComponent(rule.id)}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active: !rule.active }),
      });
      const data = await readApiJson(res);
      if (!res.ok) {
        onNotice({ type: 'err', text: data?.error || 'Unable to update tax rule status.' });
        return;
      }
      onNotice({
        type: 'ok',
        text: `Rule '${data.rule.taxName}' is now ${data.rule.active ? 'ACTIVE' : 'INACTIVE'}.`,
      });
      await loadTaxData();
    });
  }

  async function handleCalculateTax(e: React.FormEvent) {
    e.preventDefault();
    onNotice(null);
    setCalcError(null);
    const amountMinor = parsePositiveMajorToMinorString(calcAmountMajor);
    if (!amountMinor) {
      setCalcError('Enter a valid positive monetary amount (e.g. 200.00).');
      return;
    }
    await runAction('calculate_tax', async () => {
      const res = await apiFetch('/v1/tax/calculate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          countryCode: calcCountry,
          subdivisionCode: calcSubdivision.trim() || undefined,
          currency: calcCurrency,
          amountMinor,
          productCategory: calcCategory,
          taxBehavior: calcBehavior,
          customerTaxId: calcCustomerTaxId.trim() || undefined,
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) {
        setCalcResult(null);
        setCalcError(data?.error || 'Tax calculation failed.');
        await loadTaxData();
        return;
      }
      setCalcResult(data.calculation);
    });
  }

  async function handleCommitTransaction() {
    onNotice(null);
    setCalcError(null);
    const amountMinor = parsePositiveMajorToMinorString(calcAmountMajor);
    if (!amountMinor) {
      setCalcError('Enter a valid positive monetary amount before committing.');
      return;
    }
    await runAction('commit_tax_tx', async () => {
      const res = await apiFetch('/v1/tax/transactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          countryCode: calcCountry,
          subdivisionCode: calcSubdivision.trim() || undefined,
          currency: calcCurrency,
          amountMinor,
          productCategory: calcCategory,
          taxBehavior: calcBehavior,
          customerTaxId: calcCustomerTaxId.trim() || undefined,
          reference: calcReference.trim() || undefined,
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) {
        setCalcError(data?.error || 'Unable to commit tax transaction.');
        return;
      }
      setCalcResult(data.transaction);
      setCalcReference('');
      onNotice({
        type: 'ok',
        text: `Committed tax record ${data.transaction.reference} (${data.transaction.formattedTax} ${data.transaction.taxName}).`,
      });
      await loadTaxData();
    });
  }

  async function handleReverseTransaction(txId: string) {
    onNotice(null);
    await runAction(`reverse_tax_${txId}`, async () => {
      const res = await apiFetch(`/v1/tax/transactions/${encodeURIComponent(txId)}/reverse`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'Merchant refund / credit note' }),
      });
      const data = await readApiJson(res);
      if (!res.ok) {
        onNotice({ type: 'err', text: data?.error || 'Unable to reverse tax transaction.' });
        return;
      }
      onNotice({ type: 'ok', text: `Tax transaction ${data.transaction.reference} reversed.` });
      await loadTaxData();
    });
  }

  const tabs: ReadonlyArray<{ key: TaxTabKey; label: string }> =
    mode === 'admin'
      ? [
          { key: 'calculator', label: 'Jurisdictions, Rules & Ledger' },
          { key: 'invoices_reports', label: 'Tax Invoices & Reports' },
          { key: 'exemptions_wht', label: 'Exemptions & WHT' },
          { key: 'recon_calendar_filing', label: 'Reconciliation, Calendar & Filing' },
          { key: 'oversight', label: 'Oversight, Failures & Audit' },
        ]
      : [
          { key: 'calculator', label: 'Calculator & Ledger' },
          { key: 'invoices_reports', label: 'Tax Invoices & Reports' },
          { key: 'exemptions_wht', label: 'Exemptions & WHT' },
          { key: 'recon_calendar_filing', label: 'Reconciliation, Calendar & Filing' },
        ];

  return (
    <div className="space-y-6">
      {/* Status Overview */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="text-xs font-medium text-slate-500">Tax Engine Mode</div>
          <div className="text-base font-bold text-slate-900 mt-1">
            {status?.mode === 'EXTERNAL_ADAPTER_ACTIVE'
              ? `External (${status.externalProviderCode})`
              : status?.mode === 'CONFIGURED_RULES_ONLY'
              ? 'Jurisdiction Rules Active'
              : 'Unconfigured (Zero Fallback)'}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">
            {mode === 'admin' ? 'Level 2 Admin Console' : 'Level 3 Business Tax Suite'}
          </div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="text-xs font-medium text-slate-500">Supported Markets</div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {status?.supportedJurisdictionCount ?? jurisdictions.length}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">54 Africa + America (US) + Europe</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="text-xs font-medium text-slate-500">Active Rules & WHT</div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {(status?.activeRulesCount ?? rules.filter((r) => r.active).length)} / {whtRules.filter((r) => r.active).length}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">Indirect rules · WHT rules</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="text-xs font-medium text-slate-500">Invoices · Alerts · Failures</div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {invoices.length} · {notifications.length} · {failedCalculations.length}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">Tracked across 12 modules</div>
        </div>
      </div>

      {/* Section Navigation */}
      <div
        role="tablist"
        aria-label="Looma Tax Modules"
        className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl w-fit"
      >
        {tabs.map((tab) => (
          <button
            key={tab.key}
            role="tab"
            type="button"
            aria-selected={activeTab === tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors ${
              activeTab === tab.key
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'calculator' && (
        <>
          {/* Main Split: Admin Rule Builder / Calculator */}
          <div className={`grid grid-cols-1 ${mode === 'admin' ? 'lg:grid-cols-2' : ''} gap-6`}>
            {mode === 'admin' && (
              <form
                noValidate
                onSubmit={handleSaveRule}
                className="bg-white rounded-xl border border-slate-200 p-6 space-y-4"
              >
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Configure Jurisdiction Tax Rule
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Register explicit statutory tax rates or regional API mappings. Unconfigured countries fail calculation.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label htmlFor="tax-rule-country" className="block text-xs font-medium text-slate-700 mb-1">
                      Jurisdiction
                    </label>
                    <select
                      id="tax-rule-country"
                      value={ruleCountry}
                      onChange={(e) => setRuleCountry(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                    >
                      {jurisdictions.map((j) => (
                        <option key={j.code} value={j.code}>
                          [{j.regionGroup}] {j.name} ({j.code}) · {j.defaultCurrency}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="tax-rule-subdivision" className="block text-xs font-medium text-slate-700 mb-1">
                      State / Region (Opt.)
                    </label>
                    <input
                      id="tax-rule-subdivision"
                      value={ruleSubdivision}
                      onChange={(e) => setRuleSubdivision(e.target.value)}
                      placeholder="e.g. CA, NY"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label htmlFor="tax-rule-name" className="block text-xs font-medium text-slate-700 mb-1">
                      Tax Name
                    </label>
                    <input
                      id="tax-rule-name"
                      required
                      value={ruleTaxName}
                      onChange={(e) => setRuleTaxName(e.target.value)}
                      placeholder="Ghana Standard VAT"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="tax-rule-type" className="block text-xs font-medium text-slate-700 mb-1">
                      Tax Type
                    </label>
                    <select
                      id="tax-rule-type"
                      value={ruleTaxType}
                      onChange={(e) => setRuleTaxType(e.target.value as any)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                    >
                      {TAX_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="tax-rule-rate" className="block text-xs font-medium text-slate-700 mb-1">
                      Rate (%)
                    </label>
                    <input
                      id="tax-rule-rate"
                      required
                      value={ruleRatePercent}
                      onChange={(e) => setRuleRatePercent(e.target.value)}
                      placeholder="15.00"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label htmlFor="tax-rule-category" className="block text-xs font-medium text-slate-700 mb-1">
                      Product Category
                    </label>
                    <select
                      id="tax-rule-category"
                      value={ruleCategory}
                      onChange={(e) => setRuleCategory(e.target.value as any)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                    >
                      {PRODUCT_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="tax-rule-authority" className="block text-xs font-medium text-slate-700 mb-1">
                      Tax Authority
                    </label>
                    <input
                      id="tax-rule-authority"
                      required
                      value={ruleAuthority}
                      onChange={(e) => setRuleAuthority(e.target.value)}
                      placeholder="GRA / CDTFA / HMRC"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="tax-rule-provider" className="block text-xs font-medium text-slate-700 mb-1">
                      Tax System Source
                    </label>
                    <select
                      id="tax-rule-provider"
                      value={ruleProvider}
                      onChange={(e) => setRuleProvider(e.target.value as any)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                    >
                      {TAX_PROVIDERS.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs text-slate-700 select-none">
                  <input
                    type="checkbox"
                    checked={ruleReverseChargeB2B}
                    onChange={(e) => setRuleReverseChargeB2B(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  Apply 0% B2B Reverse Charge when Customer Tax / VAT ID is supplied
                </label>

                <button
                  type="submit"
                  disabled={submittingAction === 'save_tax_rule'}
                  className="w-full rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white py-2.5 text-sm font-semibold transition-colors"
                >
                  {submittingAction === 'save_tax_rule' ? 'Saving Tax Rule...' : 'Save & Activate Tax Rule'}
                </button>
              </form>
            )}

            {/* Live Tax Calculator & Commit */}
            <form
              noValidate
              onSubmit={handleCalculateTax}
              className="bg-white rounded-xl border border-slate-200 p-6 space-y-4"
            >
              <div>
                <h2 className="text-base font-semibold text-slate-900">Tax Quote & Commit Ledger</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Calculate exact minor-unit tax and commit verifiable entries to the jurisdiction tax ledger.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label htmlFor="tax-calc-country" className="block text-xs font-medium text-slate-700 mb-1">
                    Customer Jurisdiction
                  </label>
                  <select
                    id="tax-calc-country"
                    value={calcCountry}
                    onChange={(e) => {
                      const nextCode = e.target.value;
                      setCalcCountry(nextCode);
                      const jur = jurisdictions.find((j) => j.code === nextCode);
                      if (jur?.defaultCurrency) setCalcCurrency(jur.defaultCurrency);
                    }}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    {jurisdictions.map((j) => (
                      <option key={j.code} value={j.code}>
                        [{j.regionGroup}] {j.name} ({j.code})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="tax-calc-subdivision" className="block text-xs font-medium text-slate-700 mb-1">
                    State / Region
                  </label>
                  <input
                    id="tax-calc-subdivision"
                    value={calcSubdivision}
                    onChange={(e) => setCalcSubdivision(e.target.value)}
                    placeholder="Opt. e.g. CA"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="tax-calc-currency" className="block text-xs font-medium text-slate-700 mb-1">
                    Currency
                  </label>
                  <select
                    id="tax-calc-currency"
                    value={calcCurrency}
                    onChange={(e) => setCalcCurrency(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    {availableCurrencies.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="tax-calc-amount" className="block text-xs font-medium text-slate-700 mb-1">
                    Amount
                  </label>
                  <input
                    id="tax-calc-amount"
                    required
                    value={calcAmountMajor}
                    onChange={(e) => setCalcAmountMajor(e.target.value)}
                    placeholder="200.00"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="tax-calc-behavior" className="block text-xs font-medium text-slate-700 mb-1">
                    Tax Behavior
                  </label>
                  <select
                    id="tax-calc-behavior"
                    value={calcBehavior}
                    onChange={(e) => setCalcBehavior(e.target.value as any)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    <option value="EXCLUSIVE">Exclusive (+ tax)</option>
                    <option value="INCLUSIVE">Inclusive (incl. tax)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="tax-calc-category" className="block text-xs font-medium text-slate-700 mb-1">
                    Category
                  </label>
                  <select
                    id="tax-calc-category"
                    value={calcCategory}
                    onChange={(e) => setCalcCategory(e.target.value as any)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    {PRODUCT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="tax-calc-tax-id" className="block text-xs font-medium text-slate-700 mb-1">
                    Customer Tax / VAT ID
                  </label>
                  <input
                    id="tax-calc-tax-id"
                    value={calcCustomerTaxId}
                    onChange={(e) => setCalcCustomerTaxId(e.target.value)}
                    placeholder="Opt. e.g. DE123456789"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="tax-calc-ref" className="block text-xs font-medium text-slate-700 mb-1">
                    Reference (for Commit)
                  </label>
                  <input
                    id="tax-calc-ref"
                    value={calcReference}
                    onChange={(e) => setCalcReference(e.target.value)}
                    placeholder="ORD-TAX-001"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-3">
                <button
                  type="submit"
                  disabled={submittingAction === 'calculate_tax'}
                  className="flex-1 min-w-[140px] rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white py-2.5 px-4 text-sm font-semibold transition-colors"
                >
                  {submittingAction === 'calculate_tax' ? 'Calculating...' : 'Calculate Tax'}
                </button>
                <button
                  type="button"
                  disabled={submittingAction === 'commit_tax_tx'}
                  onClick={() => void handleCommitTransaction()}
                  className="flex-1 min-w-[160px] rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white py-2.5 px-4 text-sm font-semibold transition-colors"
                >
                  {submittingAction === 'commit_tax_tx' ? 'Committing...' : 'Commit Tax Transaction'}
                </button>
              </div>

              {calcError && (
                <div
                  role="alert"
                  className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-900"
                >
                  {calcError}
                </div>
              )}

              {calcResult && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-2 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">
                      {calcResult.taxName} · {calcResult.jurisdictionCode}
                      {calcResult.subdivisionCode ? `-${calcResult.subdivisionCode}` : ''}
                    </span>
                    <span className="text-xs font-medium text-slate-600 font-mono">
                      {(calcResult.appliedRateBps / 100).toFixed(2)}% ({calcResult.providerCode})
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-200 text-xs">
                    <div>
                      <div className="text-slate-500">Subtotal</div>
                      <div className="font-semibold text-slate-900 font-mono tabular-nums">
                        {calcResult.formattedSubtotal}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Tax ({calcResult.taxAuthority})</div>
                      <div className="font-semibold text-blue-700 font-mono tabular-nums">
                        {calcResult.formattedTax}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Total</div>
                      <div className="font-bold text-slate-900 font-mono tabular-nums">
                        {calcResult.formattedTotal}
                      </div>
                    </div>
                  </div>
                  {calcResult.reverseChargeApplied && (
                    <div className="text-xs font-medium text-emerald-800 pt-1">
                      B2B Reverse Charge applied (0% buyer self-assessment).
                    </div>
                  )}
                  {calcResult.exemptionApplied && (
                    <div className="text-xs font-medium text-emerald-800 pt-1">
                      Approved Tax Exemption Applied ({calcResult.exemptionCertificateNumber}).
                    </div>
                  )}
                </div>
              )}
            </form>
          </div>

          {/* Configured Jurisdiction Rules */}
          <div className="bg-white rounded-xl border border-slate-200 p-6">
            <h2 className="text-base font-semibold text-slate-900 mb-3">
              Configured Jurisdiction Rules ({rules.length})
            </h2>
            {rules.length === 0 ? (
              <p className="text-sm text-slate-500">
                No tax rules configured yet.{' '}
                {mode === 'admin'
                  ? 'Add a jurisdiction rule above to enable live calculations.'
                  : 'Ask an administrator to activate tax rules for your operating markets.'}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-xs font-medium text-slate-500">
                      <th className="py-2.5 pr-3">Jurisdiction</th>
                      <th className="py-2.5 px-3">Tax Name & Type</th>
                      <th className="py-2.5 px-3">Category</th>
                      <th className="py-2.5 px-3">Authority / Engine</th>
                      <th className="py-2.5 px-3 text-right">Rate</th>
                      <th className="py-2.5 px-3">Status</th>
                      {mode === 'admin' && <th className="py-2.5 pl-3 text-right">Action</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rules.map((r) => (
                      <tr key={r.id}>
                        <td className="py-3 pr-3 font-semibold text-slate-900 font-mono">
                          {r.countryCode}
                          {r.subdivisionCode ? `-${r.subdivisionCode}` : ''}
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-medium text-slate-900">{r.taxName}</div>
                          <div className="text-xs text-slate-500">
                            {r.taxType}
                            {r.reverseChargeB2B ? ' · B2B Reverse Charge' : ''}
                            {r.version ? ` · v${r.version}` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-xs text-slate-700">{r.productCategory}</td>
                        <td className="py-3 px-3 text-xs text-slate-600">
                          {r.taxAuthority} · {r.providerCode}
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                          {(r.rateBps / 100).toFixed(2)}%
                        </td>
                        <td className="py-3 px-3 text-xs font-semibold">
                          <span className={r.active ? 'text-emerald-700' : 'text-slate-500'}>
                            {r.active ? 'ACTIVE' : 'INACTIVE'}
                          </span>
                        </td>
                        {mode === 'admin' && (
                          <td className="py-3 pl-3 text-right">
                            <button
                              type="button"
                              disabled={submittingAction === `toggle_rule_${r.id}`}
                              onClick={() => void handleToggleRule(r)}
                              className="rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 whitespace-nowrap"
                            >
                              {r.active ? 'Deactivate' : 'Activate'}
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Liability Report & Committed Transactions */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-xl border border-slate-200 p-6">
              <h2 className="text-base font-semibold text-slate-900 mb-3">
                Tax Liability by Jurisdiction ({liabilityReport?.jurisdictions?.length || 0})
              </h2>
              {!liabilityReport || liabilityReport.jurisdictions.length === 0 ? (
                <p className="text-sm text-slate-500">No committed tax liabilities recorded yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-left text-xs font-medium text-slate-500">
                        <th className="py-2 pr-2">Jurisdiction</th>
                        <th className="py-2 px-2">Authority</th>
                        <th className="py-2 px-2 text-right">Tx</th>
                        <th className="py-2 pl-2 text-right">Net Tax Due</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {liabilityReport.jurisdictions.map((row: any) => (
                        <tr key={`${row.jurisdictionCode}:${row.subdivisionCode || ''}:${row.currency}`}>
                          <td className="py-2.5 pr-2 font-mono font-semibold text-slate-900">
                            {row.jurisdictionCode}
                            {row.subdivisionCode ? `-${row.subdivisionCode}` : ''} ({row.currency})
                          </td>
                          <td className="py-2.5 px-2 text-xs text-slate-600">{row.taxAuthority}</td>
                          <td className="py-2.5 px-2 text-right text-xs font-mono tabular-nums text-slate-600">
                            {row.committedCount} / {row.reversedCount} rev
                          </td>
                          <td className="py-2.5 pl-2 text-right font-mono font-semibold tabular-nums text-slate-900">
                            {row.formattedNetTaxLiability}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-6">
              <h2 className="text-base font-semibold text-slate-900 mb-3">
                Committed Tax Ledger ({transactions.length})
              </h2>
              {transactions.length === 0 ? (
                <p className="text-sm text-slate-500">No tax transactions committed yet.</p>
              ) : (
                <div className="divide-y divide-slate-100 text-sm">
                  {transactions.map((tx) => (
                    <div key={tx.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="flex-1 min-w-0">
                        <div className="font-semibold text-slate-900 font-mono truncate">
                          {tx.reference}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                          {tx.jurisdictionCode}
                          {tx.subdivisionCode ? `-${tx.subdivisionCode}` : ''} · {tx.taxName} (
                          {(tx.appliedRateBps / 100).toFixed(2)}%) · {tx.status}
                        </div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <div className="text-right">
                          <div className="font-semibold text-slate-900 font-mono tabular-nums">
                            {tx.formattedTax}
                          </div>
                          <div className="text-xs text-slate-500 font-mono tabular-nums">
                            Total {tx.formattedTotal}
                          </div>
                        </div>
                        {tx.status === 'COMMITTED' && (
                          <button
                            type="button"
                            disabled={submittingAction === `reverse_tax_${tx.id}`}
                            onClick={() => void handleReverseTransaction(tx.id)}
                            className="rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 whitespace-nowrap"
                          >
                            Reverse
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {activeTab === 'invoices_reports' && (
        <LoomaTaxInvoicesAndReports
          jurisdictions={jurisdictions}
          invoices={invoices}
          creditNotes={creditNotes}
          periodReport={periodReport}
          reportPeriod={reportPeriod}
          onChangeReportPeriod={(next) => {
            setReportPeriod(next);
            void loadTaxData(next);
          }}
          submittingAction={submittingAction}
          runAction={runAction}
          onReload={() => loadTaxData()}
          onNotice={onNotice}
        />
      )}

      {activeTab === 'exemptions_wht' && (
        <LoomaTaxExemptionsAndWhtTab
          mode={mode}
          jurisdictions={jurisdictions}
          exemptions={exemptions}
          whtRules={whtRules}
          whtCertificates={whtCertificates}
          submittingAction={submittingAction}
          runAction={runAction}
          onReload={() => loadTaxData()}
          onNotice={onNotice}
        />
      )}

      {activeTab === 'recon_calendar_filing' && (
        <LoomaTaxReconCalendarFilingTab
          jurisdictions={jurisdictions}
          reconciliations={reconciliations}
          deadlines={deadlines}
          notifications={notifications}
          filings={filings}
          submittingAction={submittingAction}
          runAction={runAction}
          onReload={() => loadTaxData()}
          onNotice={onNotice}
        />
      )}

      {activeTab === 'oversight' && mode === 'admin' && (
        <LoomaTaxAdminOversightTab
          providers={providers}
          failedCalculations={failedCalculations}
          auditTrail={auditTrail}
          submittingAction={submittingAction}
          runAction={runAction}
          onReload={() => loadTaxData()}
          onNotice={onNotice}
        />
      )}
    </div>
  );
}
