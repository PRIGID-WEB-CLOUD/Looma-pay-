import React, { useState } from 'react';
import { Download } from 'lucide-react';
import { apiFetch, readApiJson } from '../utils/api';
import { downloadAuthenticatedTaxFile } from './LoomaTaxInvoicesAndReports';

const WHT_INCOME_TYPES = [
  'SERVICES',
  'CONTRACTOR',
  'CONSULTING',
  'ROYALTIES',
  'DIVIDENDS',
  'RENT',
] as const;

const FILING_TYPES = [
  'MONTHLY_VAT_RETURN',
  'QUARTERLY_WHT_REMITTANCE',
  'SALES_TAX_RETURN',
  'ANNUAL_TAX_FILING',
  'GST_RETURN',
] as const;

const PRODUCT_CATEGORIES = [
  'ALL',
  'GENERAL',
  'DIGITAL_SERVICES',
  'SAAS',
  'PHYSICAL_GOODS',
  'FINANCIAL_FEES',
] as const;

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
  if (!Number.isFinite(pct) || pct < 0 || pct > 50) return null;
  return Math.round(pct * 100);
}

interface ExemptionsAndWhtProps {
  mode: 'business' | 'admin';
  jurisdictions: any[];
  exemptions: any[];
  whtRules: any[];
  whtCertificates: any[];
  submittingAction: string | null;
  runAction: (key: string, fn: () => Promise<void>) => Promise<void>;
  onReload: () => Promise<void>;
  onNotice: (next: { type: 'ok' | 'err'; text: string } | null) => void;
}

export function LoomaTaxExemptionsAndWhtTab({
  mode,
  jurisdictions,
  exemptions,
  whtRules,
  whtCertificates,
  submittingAction,
  runAction,
  onReload,
  onNotice,
}: ExemptionsAndWhtProps) {
  // Exemption submission
  const [exCountry, setExCountry] = useState('GH');
  const [exCategory, setExCategory] = useState<(typeof PRODUCT_CATEGORIES)[number]>('ALL');
  const [exCustomerTaxId, setExCustomerTaxId] = useState('');
  const [exReason, setExReason] = useState('');
  const [exCertNo, setExCertNo] = useState('');
  const [exEvidenceRef, setExEvidenceRef] = useState('');
  const [exExpiresAt, setExExpiresAt] = useState('');

  // Admin WHT rule builder
  const [whtRuleCountry, setWhtRuleCountry] = useState('GH');
  const [whtRuleType, setWhtRuleType] = useState<(typeof WHT_INCOME_TYPES)[number]>('SERVICES');
  const [whtRuleName, setWhtRuleName] = useState('');
  const [whtRuleRatePct, setWhtRuleRatePct] = useState('');
  const [whtRuleAuthority, setWhtRuleAuthority] = useState('');

  // WHT Certificate issuer
  const [whtCertVendorName, setWhtCertVendorName] = useState('');
  const [whtCertVendorTin, setWhtCertVendorTin] = useState('');
  const [whtCertCountry, setWhtCertCountry] = useState('GH');
  const [whtCertType, setWhtCertType] = useState<(typeof WHT_INCOME_TYPES)[number]>('SERVICES');
  const [whtCertCurrency, setWhtCertCurrency] = useState('GHS');
  const [whtCertGrossMajor, setWhtCertGrossMajor] = useState('');
  const [whtCertRef, setWhtCertRef] = useState('');

  async function handleSubmitExemption(e: React.FormEvent) {
    e.preventDefault();
    onNotice(null);
    await runAction('submit_exemption', async () => {
      const res = await apiFetch('/v1/tax/exemptions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          countryCode: exCountry,
          productCategory: exCategory,
          customerTaxId: exCustomerTaxId.trim() || undefined,
          exemptionReason: exReason.trim(),
          certificateNumber: exCertNo.trim(),
          evidenceReference: exEvidenceRef.trim(),
          expiresAt: exExpiresAt.trim() || undefined,
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) {
        onNotice({ type: 'err', text: data?.error || 'Unable to submit exemption request.' });
        return;
      }
      setExReason('');
      setExCertNo('');
      setExEvidenceRef('');
      setExExpiresAt('');
      onNotice({
        type: 'ok',
        text: `Exemption certificate ${data.exemption.certificateNumber} submitted for Admin approval.`,
      });
      await onReload();
    });
  }

  async function handleReviewExemption(id: string, decision: 'APPROVED' | 'REVOKED') {
    await runAction(`review_ex_${id}_${decision}`, async () => {
      const res = await apiFetch(`/v1/tax/exemptions/${encodeURIComponent(id)}/review`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision }),
      });
      const data = await readApiJson(res);
      if (!res.ok) {
        onNotice({ type: 'err', text: data?.error || 'Unable to update exemption decision.' });
        return;
      }
      onNotice({
        type: 'ok',
        text: `Exemption ${data.exemption.certificateNumber} marked ${data.exemption.status}.`,
      });
      await onReload();
    });
  }

  async function handleSaveWhtRule(e: React.FormEvent) {
    e.preventDefault();
    onNotice(null);
    const rateBps = parsePercentToBps(whtRuleRatePct);
    if (rateBps === null) {
      onNotice({ type: 'err', text: 'Enter a valid WHT rate between 0 and 50% (e.g. 7.5).' });
      return;
    }
    await runAction('save_wht_rule', async () => {
      const res = await apiFetch('/v1/tax/wht/rules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          countryCode: whtRuleCountry,
          incomeType: whtRuleType,
          taxName: whtRuleName.trim(),
          rateBps,
          taxAuthority: whtRuleAuthority.trim(),
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) {
        onNotice({ type: 'err', text: data?.error || 'Unable to save WHT rule.' });
        return;
      }
      setWhtRuleName('');
      setWhtRuleRatePct('');
      setWhtRuleAuthority('');
      onNotice({
        type: 'ok',
        text: `Saved WHT rule ${data.rule.taxName} (${data.rule.countryCode} · ${(data.rule.rateBps / 100).toFixed(2)}%).`,
      });
      await onReload();
    });
  }

  async function handleIssueWhtCertificate(e: React.FormEvent) {
    e.preventDefault();
    onNotice(null);
    const grossMinor = parsePositiveMajorToMinorString(whtCertGrossMajor);
    if (!grossMinor) {
      onNotice({ type: 'err', text: 'Enter a positive gross payment amount (e.g. 500.00).' });
      return;
    }
    await runAction('issue_wht_cert', async () => {
      const res = await apiFetch('/v1/tax/wht/certificates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vendorName: whtCertVendorName.trim(),
          vendorTaxId: whtCertVendorTin.trim(),
          countryCode: whtCertCountry,
          incomeType: whtCertType,
          currency: whtCertCurrency,
          grossAmountMinor: grossMinor,
          paymentReference: whtCertRef.trim() || undefined,
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) {
        onNotice({ type: 'err', text: data?.error || 'Unable to issue WHT certificate.' });
        return;
      }
      setWhtCertVendorName('');
      setWhtCertVendorTin('');
      setWhtCertGrossMajor('');
      setWhtCertRef('');
      onNotice({
        type: 'ok',
        text: `Issued WHT certificate ${data.certificate.certificateNumber} (Withheld ${data.certificate.formattedWht}, Net ${data.certificate.formattedNetPayable}).`,
      });
      await onReload();
    });
  }

  return (
    <div className="space-y-6">
      {/* Module 8: Tax Exemption Management */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form
          noValidate
          onSubmit={handleSubmitExemption}
          className="bg-white rounded-xl border border-slate-200 p-6 space-y-4"
        >
          <div>
            <h2 className="text-base font-semibold text-slate-900">Register Tax Exemption Certificate</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Submit statutory exemption evidence. Admin-approved certificates automatically apply 0% tax on matching transactions.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="tax-ex-country" className="block text-xs font-medium text-slate-700 mb-1">
                Jurisdiction
              </label>
              <select
                id="tax-ex-country"
                value={exCountry}
                onChange={(e) => setExCountry(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                {jurisdictions.map((j) => (
                  <option key={j.code} value={j.code}>
                    {j.name} ({j.code})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="tax-ex-cat" className="block text-xs font-medium text-slate-700 mb-1">
                Category Scope
              </label>
              <select
                id="tax-ex-cat"
                value={exCategory}
                onChange={(e) => setExCategory(e.target.value as any)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                {PRODUCT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="tax-ex-cert" className="block text-xs font-medium text-slate-700 mb-1">
                Certificate Number
              </label>
              <input
                id="tax-ex-cert"
                value={exCertNo}
                onChange={(e) => setExCertNo(e.target.value)}
                placeholder="GRA-EX-2026-01"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label htmlFor="tax-ex-evid" className="block text-xs font-medium text-slate-700 mb-1">
                Evidence Document Ref
              </label>
              <input
                id="tax-ex-evid"
                value={exEvidenceRef}
                onChange={(e) => setExEvidenceRef(e.target.value)}
                placeholder="DOC-GIPC-8821"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="tax-ex-tin" className="block text-xs font-medium text-slate-700 mb-1">
                Customer Tax ID (Opt.)
              </label>
              <input
                id="tax-ex-tin"
                value={exCustomerTaxId}
                onChange={(e) => setExCustomerTaxId(e.target.value)}
                placeholder="Blank = entire business"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label htmlFor="tax-ex-exp" className="block text-xs font-medium text-slate-700 mb-1">
                Expiry Date (Opt.)
              </label>
              <input
                id="tax-ex-exp"
                type="date"
                value={exExpiresAt}
                onChange={(e) => setExExpiresAt(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label htmlFor="tax-ex-reason" className="block text-xs font-medium text-slate-700 mb-1">
              Statutory Reason
            </label>
            <input
              id="tax-ex-reason"
              value={exReason}
              onChange={(e) => setExReason(e.target.value)}
              placeholder="Free Zone Export / Diplomatic Zero-Rated Supply"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={submittingAction === 'submit_exemption'}
            className="w-full rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white py-2.5 text-sm font-semibold transition-colors"
          >
            {submittingAction === 'submit_exemption' ? 'Submitting...' : 'Submit Tax Exemption'}
          </button>
        </form>

        <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-3">
          <h2 className="text-base font-semibold text-slate-900">
            Tax Exemptions ({exemptions.length})
          </h2>
          {exemptions.length === 0 ? (
            <p className="text-sm text-slate-500">No exemption certificates submitted yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 text-sm">
              {exemptions.map((ex) => (
                <div key={ex.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="font-mono font-semibold text-slate-900">
                      {ex.certificateNumber} · {ex.countryCode}
                    </div>
                    <div className="text-xs text-slate-600 mt-0.5">
                      {ex.exemptionReason} · {ex.productCategory} · {ex.status}
                    </div>
                  </div>
                  {mode === 'admin' && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      {ex.status !== 'APPROVED' && (
                        <button
                          type="button"
                          onClick={() => void handleReviewExemption(ex.id, 'APPROVED')}
                          className="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap"
                        >
                          Approve
                        </button>
                      )}
                      {ex.status !== 'REVOKED' && (
                        <button
                          type="button"
                          onClick={() => void handleReviewExemption(ex.id, 'REVOKED')}
                          className="rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-rose-700 px-2.5 py-1.5 text-xs font-medium whitespace-nowrap"
                        >
                          Revoke
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Module 9: Withholding Tax (WHT) Engine */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {mode === 'admin' && (
          <form
            noValidate
            onSubmit={handleSaveWhtRule}
            className="bg-white rounded-xl border border-slate-200 p-6 space-y-4"
          >
            <div>
              <h2 className="text-base font-semibold text-slate-900">Configure WHT Deduction Rule</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Register statutory Withholding Tax percentages by jurisdiction and income category.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="wht-rule-country" className="block text-xs font-medium text-slate-700 mb-1">
                  Jurisdiction
                </label>
                <select
                  id="wht-rule-country"
                  value={whtRuleCountry}
                  onChange={(e) => setWhtRuleCountry(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  {jurisdictions.map((j) => (
                    <option key={j.code} value={j.code}>
                      {j.name} ({j.code})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="wht-rule-type" className="block text-xs font-medium text-slate-700 mb-1">
                  Income Type
                </label>
                <select
                  id="wht-rule-type"
                  value={whtRuleType}
                  onChange={(e) => setWhtRuleType(e.target.value as any)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  {WHT_INCOME_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="wht-rule-name" className="block text-xs font-medium text-slate-700 mb-1">
                  WHT Name
                </label>
                <input
                  id="wht-rule-name"
                  value={whtRuleName}
                  onChange={(e) => setWhtRuleName(e.target.value)}
                  placeholder="Services WHT"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="wht-rule-rate" className="block text-xs font-medium text-slate-700 mb-1">
                  Rate (%)
                </label>
                <input
                  id="wht-rule-rate"
                  value={whtRuleRatePct}
                  onChange={(e) => setWhtRuleRatePct(e.target.value)}
                  placeholder="7.5"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label htmlFor="wht-rule-auth" className="block text-xs font-medium text-slate-700 mb-1">
                  Tax Authority
                </label>
                <input
                  id="wht-rule-auth"
                  value={whtRuleAuthority}
                  onChange={(e) => setWhtRuleAuthority(e.target.value)}
                  placeholder="GRA / FIRS"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submittingAction === 'save_wht_rule'}
              className="w-full rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white py-2.5 text-sm font-semibold transition-colors"
            >
              {submittingAction === 'save_wht_rule' ? 'Saving WHT Rule...' : 'Save WHT Rule'}
            </button>
          </form>
        )}

        <form
          noValidate
          onSubmit={handleIssueWhtCertificate}
          className="bg-white rounded-xl border border-slate-200 p-6 space-y-4"
        >
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Deduct WHT & Issue Certificate
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Computes withholding tax liability strictly from active WHT rules ({whtRules.filter((r) => r.active).length} active) and generates a PDF certificate.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="wht-vendor-name" className="block text-xs font-medium text-slate-700 mb-1">
                Vendor / Payee Name
              </label>
              <input
                id="wht-vendor-name"
                value={whtCertVendorName}
                onChange={(e) => setWhtCertVendorName(e.target.value)}
                placeholder="Osei Consulting Ltd"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="wht-vendor-tin" className="block text-xs font-medium text-slate-700 mb-1">
                Vendor Tax ID (TIN)
              </label>
              <input
                id="wht-vendor-tin"
                value={whtCertVendorTin}
                onChange={(e) => setWhtCertVendorTin(e.target.value)}
                placeholder="P001122334"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="wht-cert-country" className="block text-xs font-medium text-slate-700 mb-1">
                Jurisdiction
              </label>
              <select
                id="wht-cert-country"
                value={whtCertCountry}
                onChange={(e) => {
                  const next = e.target.value;
                  setWhtCertCountry(next);
                  const jur = jurisdictions.find((j) => j.code === next);
                  if (jur?.defaultCurrency) setWhtCertCurrency(jur.defaultCurrency);
                }}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                {jurisdictions.map((j) => (
                  <option key={j.code} value={j.code}>
                    {j.name} ({j.code})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="wht-cert-type" className="block text-xs font-medium text-slate-700 mb-1">
                Income Category
              </label>
              <select
                id="wht-cert-type"
                value={whtCertType}
                onChange={(e) => setWhtCertType(e.target.value as any)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                {WHT_INCOME_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="wht-cert-gross" className="block text-xs font-medium text-slate-700 mb-1">
                Gross ({whtCertCurrency})
              </label>
              <input
                id="wht-cert-gross"
                value={whtCertGrossMajor}
                onChange={(e) => setWhtCertGrossMajor(e.target.value)}
                placeholder="500.00"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>
          </div>

          <div>
            <label htmlFor="wht-cert-ref" className="block text-xs font-medium text-slate-700 mb-1">
              Payment Reference (Optional)
            </label>
            <input
              id="wht-cert-ref"
              value={whtCertRef}
              onChange={(e) => setWhtCertRef(e.target.value)}
              placeholder="PAYOUT-2026-01"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
            />
          </div>

          <button
            type="submit"
            disabled={submittingAction === 'issue_wht_cert'}
            className="w-full rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white py-2.5 text-sm font-semibold transition-colors"
          >
            {submittingAction === 'issue_wht_cert' ? 'Issuing WHT Certificate...' : 'Issue WHT Certificate'}
          </button>
        </form>
      </div>

      {/* WHT Certificates List */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-3">
        <h2 className="text-base font-semibold text-slate-900">
          Withholding Tax Certificates ({whtCertificates.length})
        </h2>
        {whtCertificates.length === 0 ? (
          <p className="text-sm text-slate-500">No WHT deduction certificates issued yet.</p>
        ) : (
          <div className="divide-y divide-slate-100 text-sm">
            {whtCertificates.map((cert) => (
              <div key={cert.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="font-mono font-semibold text-slate-900">{cert.certificateNumber}</div>
                  <div className="text-xs text-slate-600 mt-0.5">
                    {cert.vendorName} ({cert.vendorTaxId}) · {cert.countryCode} {cert.incomeType} @ {(cert.whtRateBps / 100).toFixed(2)}%
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <div className="text-right">
                    <div className="font-mono font-semibold tabular-nums text-slate-900">
                      WHT {cert.formattedWht}
                    </div>
                    <div className="text-xs font-mono tabular-nums text-slate-500">
                      Net Payable {cert.formattedNetPayable}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void downloadAuthenticatedTaxFile(
                        `/v1/tax/wht/certificates/${encodeURIComponent(cert.id)}/pdf`,
                        `${cert.certificateNumber}.pdf`,
                        (msg) => onNotice({ type: 'err', text: msg })
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    PDF
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

interface ReconCalendarFilingProps {
  jurisdictions: any[];
  reconciliations: any[];
  deadlines: any[];
  notifications: any[];
  filings: any[];
  submittingAction: string | null;
  runAction: (key: string, fn: () => Promise<void>) => Promise<void>;
  onReload: () => Promise<void>;
  onNotice: (next: { type: 'ok' | 'err'; text: string } | null) => void;
}

export function LoomaTaxReconCalendarFilingTab({
  jurisdictions,
  reconciliations,
  deadlines,
  notifications,
  filings,
  submittingAction,
  runAction,
  onReload,
  onNotice,
}: ReconCalendarFilingProps) {
  const [calCountry, setCalCountry] = useState('GH');
  const [calType, setCalType] = useState<(typeof FILING_TYPES)[number]>('MONTHLY_VAT_RETURN');
  const [calDueDate, setCalDueDate] = useState('');
  const [calAuthority, setCalAuthority] = useState('');

  const [fileCountry, setFileCountry] = useState('GH');
  const [fileType, setFileType] = useState<(typeof FILING_TYPES)[number]>('MONTHLY_VAT_RETURN');
  const [filePeriod, setFilePeriod] = useState('2026-12');
  const [fileAuthority, setFileAuthority] = useState('');
  const [fileCurrency, setFileCurrency] = useState('GHS');

  async function handleRunReconciliation() {
    await runAction('run_tax_recon', async () => {
      const res = await apiFetch('/v1/tax/reconciliations/run', { method: 'POST' });
      const data = await readApiJson(res);
      if (!res.ok) {
        onNotice({ type: 'err', text: data?.error || 'Unable to run tax reconciliation.' });
        return;
      }
      onNotice({
        type: 'ok',
        text: `Reconciliation complete: ${data.run.matchedCount} matched, ${data.run.varianceCount} variances (${data.run.status}).`,
      });
      await onReload();
    });
  }

  async function handleSaveDeadline(e: React.FormEvent) {
    e.preventDefault();
    onNotice(null);
    await runAction('save_deadline', async () => {
      const res = await apiFetch('/v1/tax/calendar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          countryCode: calCountry,
          filingType: calType,
          frequency: 'MONTHLY',
          dueDate: calDueDate,
          authority: calAuthority.trim(),
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) {
        onNotice({ type: 'err', text: data?.error || 'Unable to save tax calendar deadline.' });
        return;
      }
      setCalDueDate('');
      setCalAuthority('');
      onNotice({
        type: 'ok',
        text: `Scheduled ${data.deadline.filingType} (${data.deadline.countryCode}) due ${data.deadline.dueDate}.`,
      });
      await onReload();
    });
  }

  async function handleSubmitFiling(e: React.FormEvent) {
    e.preventDefault();
    onNotice(null);
    await runAction('submit_filing', async () => {
      const res = await apiFetch('/v1/tax/filings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          countryCode: fileCountry,
          filingType: fileType,
          periodLabel: filePeriod.trim(),
          taxAuthority: fileAuthority.trim(),
          currency: fileCurrency,
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) {
        onNotice({ type: 'err', text: data?.error || 'Electronic filing submission failed.' });
        await onReload();
        return;
      }
      onNotice({
        type: 'ok',
        text: `Electronic filing ${data.filing.periodLabel} submitted (${data.filing.externalFilingId}).`,
      });
      await onReload();
    });
  }

  const latestRecon = reconciliations[0] || null;

  return (
    <div className="space-y-6">
      {/* Module 10: Tax Reconciliation */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Tax Reconciliation (Payments & Refunds vs Tax Ledger)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Compares succeeded/refunded payment intents against committed Looma Tax entries and flags missing or unreversed taxes.
            </p>
          </div>
          <button
            type="button"
            disabled={submittingAction === 'run_tax_recon'}
            onClick={() => void handleRunReconciliation()}
            className="rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white px-4 py-2 text-xs font-semibold whitespace-nowrap"
          >
            {submittingAction === 'run_tax_recon' ? 'Reconciling...' : 'Run Tax Reconciliation'}
          </button>
        </div>

        {!latestRecon ? (
          <p className="text-sm text-slate-500">No reconciliation runs recorded yet.</p>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-6 text-xs font-mono text-slate-700 border-b border-slate-100 pb-3">
              <span>Status: {latestRecon.status}</span>
              <span>Payments Checked: {latestRecon.paymentCountChecked}</span>
              <span>Matched: {latestRecon.matchedCount}</span>
              <span>Variances: {latestRecon.varianceCount}</span>
            </div>
            {(latestRecon.items || []).length > 0 && (
              <div className="divide-y divide-slate-100 text-xs">
                {latestRecon.items.slice(0, 12).map((item: any, idx: number) => (
                  <div key={`${item.reference}-${idx}`} className="py-2 flex items-center justify-between gap-3">
                    <span className="font-mono font-semibold text-slate-900">{item.reference}</span>
                    <span className="text-slate-600 flex-1">{item.detail}</span>
                    <span className="font-mono font-semibold text-slate-700">{item.status}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Module 11: Tax Calendar & Notifications + Module 12: Electronic Filing */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">
            Tax Calendar & Compliance Alerts ({notifications.length} active)
          </h2>
          <form noValidate onSubmit={handleSaveDeadline} className="space-y-3 border-b border-slate-100 pb-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="cal-country" className="block text-xs font-medium text-slate-700 mb-1">
                  Jurisdiction
                </label>
                <select
                  id="cal-country"
                  value={calCountry}
                  onChange={(e) => setCalCountry(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  {jurisdictions.map((j) => (
                    <option key={j.code} value={j.code}>
                      {j.name} ({j.code})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="cal-type" className="block text-xs font-medium text-slate-700 mb-1">
                  Filing Obligation
                </label>
                <select
                  id="cal-type"
                  value={calType}
                  onChange={(e) => setCalType(e.target.value as any)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  {FILING_TYPES.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="cal-due" className="block text-xs font-medium text-slate-700 mb-1">
                  Due Date
                </label>
                <input
                  id="cal-due"
                  type="date"
                  value={calDueDate}
                  onChange={(e) => setCalDueDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="cal-auth" className="block text-xs font-medium text-slate-700 mb-1">
                  Authority
                </label>
                <input
                  id="cal-auth"
                  value={calAuthority}
                  onChange={(e) => setCalAuthority(e.target.value)}
                  placeholder="GRA / IRS / HMRC"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={submittingAction === 'save_deadline'}
              className="w-full rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white py-2 text-xs font-semibold"
            >
              Add Filing Deadline
            </button>
          </form>

          {notifications.length === 0 && deadlines.length === 0 ? (
            <p className="text-xs text-slate-500">No upcoming tax filing deadlines registered.</p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {notifications.map((n) => (
                <div key={n.deadlineId} className="py-2.5 space-y-0.5">
                  <div className="font-semibold text-slate-900">
                    {n.severity} · {n.countryCode} · Due {n.dueDate}
                  </div>
                  <div className="text-slate-600">{n.message}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Module 12: Electronic Tax Filing */}
        <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">
            Electronic Tax Filing Integration ({filings.length})
          </h2>
          <p className="text-xs text-slate-500">
            Submits tax return payloads exclusively through connected government or third-party e-filing adapters. Fails explicitly with BLOCKED_BY_PROVIDER when unconfigured.
          </p>
          <form noValidate onSubmit={handleSubmitFiling} className="space-y-3 border-b border-slate-100 pb-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="file-country" className="block text-xs font-medium text-slate-700 mb-1">
                  Jurisdiction
                </label>
                <select
                  id="file-country"
                  value={fileCountry}
                  onChange={(e) => {
                    const next = e.target.value;
                    setFileCountry(next);
                    const jur = jurisdictions.find((j) => j.code === next);
                    if (jur?.defaultCurrency) setFileCurrency(jur.defaultCurrency);
                  }}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  {jurisdictions.map((j) => (
                    <option key={j.code} value={j.code}>
                      {j.name} ({j.code})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="file-type" className="block text-xs font-medium text-slate-700 mb-1">
                  Return Type
                </label>
                <select
                  id="file-type"
                  value={fileType}
                  onChange={(e) => setFileType(e.target.value as any)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  {FILING_TYPES.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="file-period" className="block text-xs font-medium text-slate-700 mb-1">
                  Period Label
                </label>
                <input
                  id="file-period"
                  value={filePeriod}
                  onChange={(e) => setFilePeriod(e.target.value)}
                  placeholder="2026-12"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label htmlFor="file-auth" className="block text-xs font-medium text-slate-700 mb-1">
                  Authority
                </label>
                <input
                  id="file-auth"
                  value={fileAuthority}
                  onChange={(e) => setFileAuthority(e.target.value)}
                  placeholder="GRA E-VAT / HMRC"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={submittingAction === 'submit_filing'}
              className="w-full rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white py-2.5 text-xs font-semibold"
            >
              {submittingAction === 'submit_filing' ? 'Submitting Return...' : 'Submit Electronic Return'}
            </button>
          </form>

          {filings.length === 0 ? (
            <p className="text-xs text-slate-500">No e-filing attempts logged yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {filings.map((f) => (
                <div key={f.id} className="py-2.5 space-y-0.5">
                  <div className="font-mono font-semibold text-slate-900">
                    {f.countryCode} · {f.filingType} ({f.periodLabel}) · {f.status}
                  </div>
                  <div className="text-slate-600 font-mono">
                    Payable: {f.formattedTotalPayable} {f.externalFilingId ? `· Receipt ${f.externalFilingId}` : ''}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface AdminOversightProps {
  providers: any[];
  failedCalculations: any[];
  auditTrail: any[];
  submittingAction: string | null;
  runAction: (key: string, fn: () => Promise<void>) => Promise<void>;
  onReload: () => Promise<void>;
  onNotice: (next: { type: 'ok' | 'err'; text: string } | null) => void;
}

export function LoomaTaxAdminOversightTab({
  providers,
  failedCalculations,
  auditTrail,
  submittingAction,
  runAction,
  onReload,
  onNotice,
}: AdminOversightProps) {
  async function handleToggleProvider(p: any) {
    await runAction(`toggle_prov_${p.providerCode}`, async () => {
      const res = await apiFetch(`/v1/tax/providers/${encodeURIComponent(p.providerCode)}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: !p.enabled }),
      });
      const data = await readApiJson(res);
      if (!res.ok) {
        onNotice({ type: 'err', text: data?.error || 'Unable to update provider integration.' });
        return;
      }
      onNotice({
        type: 'ok',
        text: `Tax provider ${data.integration.providerCode} is now ${data.integration.enabled ? 'ENABLED' : 'DISABLED'}.`,
      });
      await onReload();
    });
  }

  return (
    <div className="space-y-6">
      {/* Provider Integrations Management (Level 2 toggle) */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-3">
        <h2 className="text-base font-semibold text-slate-900">
          Tax Integrations Oversight ({providers.length})
        </h2>
        {providers.length === 0 ? (
          <p className="text-sm text-slate-500">
            No external tax providers registered in Level 1 Developer Portal yet.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 text-sm">
            {providers.map((p) => (
              <div key={p.providerCode} className="py-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-semibold text-slate-900">
                    {p.displayName} ({p.providerCode})
                  </div>
                  <div className="text-xs font-mono text-slate-600">
                    {p.environment} · Env Var: {p.credentialEnvVarName} · Status: {p.enabled ? 'ENABLED' : 'DISABLED'}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={submittingAction === `toggle_prov_${p.providerCode}`}
                  onClick={() => void handleToggleProvider(p)}
                  className="rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 whitespace-nowrap"
                >
                  {p.enabled ? 'Disable' : 'Enable'}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Failed Calculations + Immutable Audit Trail */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-3">
          <h2 className="text-base font-semibold text-slate-900">
            Failed Tax Calculations ({failedCalculations.length})
          </h2>
          {failedCalculations.length === 0 ? (
            <p className="text-sm text-slate-500">No failed calculation events recorded.</p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {failedCalculations.slice(0, 20).map((f) => (
                <div key={f.id} className="py-2.5 space-y-0.5">
                  <div className="font-mono font-semibold text-rose-800">
                    {f.errorCode} · {f.countryCode}
                    {f.subdivisionCode ? `-${f.subdivisionCode}` : ''} ({f.currency})
                  </div>
                  <div className="text-slate-600">{f.errorMessage}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-3">
          <h2 className="text-base font-semibold text-slate-900">
            Tax Audit Trail ({auditTrail.length})
          </h2>
          {auditTrail.length === 0 ? (
            <p className="text-sm text-slate-500">No tax audit trail entries recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {auditTrail.slice(0, 25).map((ev) => (
                <div key={ev.id} className="py-2.5 space-y-0.5">
                  <div className="font-mono font-semibold text-slate-900">
                    {ev.eventType} · {ev.level}
                    {ev.jurisdictionCode ? ` · ${ev.jurisdictionCode}` : ''}
                    {ev.ruleVersion ? ` v${ev.ruleVersion}` : ''}
                  </div>
                  <div className="text-slate-600">{ev.summary}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
