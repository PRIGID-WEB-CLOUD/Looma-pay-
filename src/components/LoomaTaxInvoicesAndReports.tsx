import React, { useState } from 'react';
import { Download } from 'lucide-react';
import { apiFetch, readApiJson } from '../utils/api';

const PRODUCT_CATEGORIES = [
  'GENERAL',
  'DIGITAL_SERVICES',
  'SAAS',
  'PHYSICAL_GOODS',
  'FINANCIAL_FEES',
] as const;

interface LoomaTaxInvoicesAndReportsProps {
  jurisdictions: any[];
  invoices: any[];
  creditNotes: any[];
  periodReport: any | null;
  reportPeriod: 'DAILY' | 'MONTHLY' | 'QUARTERLY' | 'ANNUAL';
  onChangeReportPeriod: (next: 'DAILY' | 'MONTHLY' | 'QUARTERLY' | 'ANNUAL') => void;
  submittingAction: string | null;
  runAction: (key: string, fn: () => Promise<void>) => Promise<void>;
  onReload: () => Promise<void>;
  onNotice: (next: { type: 'ok' | 'err'; text: string } | null) => void;
}

function parsePositiveMajorToMinorString(raw: string): string | null {
  const cleaned = raw.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const [whole, frac = ''] = cleaned.split('.');
  const minor = BigInt(whole) * 100n + BigInt(frac.padEnd(2, '0'));
  if (minor <= 0n) return null;
  return minor.toString();
}

export async function downloadAuthenticatedTaxFile(
  path: string,
  filename: string,
  onError: (msg: string) => void
): Promise<void> {
  const res = await apiFetch(path);
  if (!res.ok) {
    const errBody = await readApiJson(res);
    onError(errBody?.error || `Download failed (${res.status}).`);
    return;
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function LoomaTaxInvoicesAndReports({
  jurisdictions,
  invoices,
  creditNotes,
  periodReport,
  reportPeriod,
  onChangeReportPeriod,
  submittingAction,
  runAction,
  onReload,
  onNotice,
}: LoomaTaxInvoicesAndReportsProps) {
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerTaxId, setCustomerTaxId] = useState('');
  const [issuerTaxId, setIssuerTaxId] = useState('');
  const [countryCode, setCountryCode] = useState('GH');
  const [subdivisionCode, setSubdivisionCode] = useState('');
  const [currency, setCurrency] = useState('GHS');
  const [taxBehavior, setTaxBehavior] = useState<'EXCLUSIVE' | 'INCLUSIVE'>('EXCLUSIVE');
  const [itemDescription, setItemDescription] = useState('');
  const [itemQuantity, setItemQuantity] = useState('1');
  const [itemAmountMajor, setItemAmountMajor] = useState('');
  const [itemCategory, setItemCategory] = useState<(typeof PRODUCT_CATEGORIES)[number]>('GENERAL');

  async function handleIssueTaxInvoice(e: React.FormEvent) {
    e.preventDefault();
    onNotice(null);
    const unitMinor = parsePositiveMajorToMinorString(itemAmountMajor);
    const qty = Number(itemQuantity);
    if (!customerName.trim() || !itemDescription.trim()) {
      onNotice({ type: 'err', text: 'Enter customer name and line item description.' });
      return;
    }
    if (!unitMinor || !Number.isInteger(qty) || qty <= 0) {
      onNotice({ type: 'err', text: 'Enter valid positive quantity and unit amount.' });
      return;
    }

    await runAction('issue_tax_invoice', async () => {
      const res = await apiFetch('/v1/tax/invoices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: customerName.trim(),
          customerEmail: customerEmail.trim() || undefined,
          customerTaxId: customerTaxId.trim() || undefined,
          issuerTaxId: issuerTaxId.trim() || undefined,
          countryCode,
          subdivisionCode: subdivisionCode.trim() || undefined,
          currency,
          taxBehavior,
          items: [
            {
              description: itemDescription.trim(),
              quantity: qty,
              unitAmountMinor: unitMinor,
              productCategory: itemCategory,
            },
          ],
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) {
        onNotice({ type: 'err', text: data?.error || 'Unable to issue tax invoice.' });
        return;
      }
      setCustomerName('');
      setCustomerEmail('');
      setItemDescription('');
      setItemAmountMajor('');
      onNotice({
        type: 'ok',
        text: `Issued tax invoice ${data.invoice.invoiceNumber} (Tax ${data.invoice.formattedTax}, Total ${data.invoice.formattedTotal}).`,
      });
      await onReload();
    });
  }

  async function handleCreditNote(invoiceId: string) {
    await runAction(`credit_note_${invoiceId}`, async () => {
      const res = await apiFetch(`/v1/tax/invoices/${encodeURIComponent(invoiceId)}/credit-notes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'Merchant credit note & tax reversal' }),
      });
      const data = await readApiJson(res);
      if (!res.ok) {
        onNotice({ type: 'err', text: data?.error || 'Unable to issue credit note.' });
        return;
      }
      onNotice({
        type: 'ok',
        text: `Issued credit note ${data.creditNote.creditNoteNumber} (${data.creditNote.formattedTotalCredited}).`,
      });
      await onReload();
    });
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Issue Tax Invoice */}
        <form
          noValidate
          onSubmit={handleIssueTaxInvoice}
          className="bg-white rounded-xl border border-slate-200 p-6 space-y-4"
        >
          <div>
            <h2 className="text-base font-semibold text-slate-900">Issue Tax-Compliant Invoice</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Computes jurisdiction tax automatically, commits to ledger, and produces a downloadable PDF.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="tinv-customer" className="block text-xs font-medium text-slate-700 mb-1">
                Customer Name
              </label>
              <input
                id="tinv-customer"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Kumasi Retail Ltd"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="tinv-cust-taxid" className="block text-xs font-medium text-slate-700 mb-1">
                Customer Tax/VAT ID (Opt.)
              </label>
              <input
                id="tinv-cust-taxid"
                value={customerTaxId}
                onChange={(e) => setCustomerTaxId(e.target.value)}
                placeholder="C0011223344"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="tinv-country" className="block text-xs font-medium text-slate-700 mb-1">
                Jurisdiction
              </label>
              <select
                id="tinv-country"
                value={countryCode}
                onChange={(e) => {
                  const next = e.target.value;
                  setCountryCode(next);
                  const jur = jurisdictions.find((j) => j.code === next);
                  if (jur?.defaultCurrency) setCurrency(jur.defaultCurrency);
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
              <label htmlFor="tinv-subdiv" className="block text-xs font-medium text-slate-700 mb-1">
                State / Region
              </label>
              <input
                id="tinv-subdiv"
                value={subdivisionCode}
                onChange={(e) => setSubdivisionCode(e.target.value)}
                placeholder="Opt. CA"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="tinv-behavior" className="block text-xs font-medium text-slate-700 mb-1">
                Pricing Mode
              </label>
              <select
                id="tinv-behavior"
                value={taxBehavior}
                onChange={(e) => setTaxBehavior(e.target.value as any)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                <option value="EXCLUSIVE">Tax Exclusive</option>
                <option value="INCLUSIVE">Tax Inclusive</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label htmlFor="tinv-desc" className="block text-xs font-medium text-slate-700 mb-1">
                Line Item Description
              </label>
              <input
                id="tinv-desc"
                value={itemDescription}
                onChange={(e) => setItemDescription(e.target.value)}
                placeholder="Enterprise Settlement Subscription"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="tinv-category" className="block text-xs font-medium text-slate-700 mb-1">
                Tax Category
              </label>
              <select
                id="tinv-category"
                value={itemCategory}
                onChange={(e) => setItemCategory(e.target.value as any)}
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

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="tinv-qty" className="block text-xs font-medium text-slate-700 mb-1">
                Quantity
              </label>
              <input
                id="tinv-qty"
                value={itemQuantity}
                onChange={(e) => setItemQuantity(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label htmlFor="tinv-unit" className="block text-xs font-medium text-slate-700 mb-1">
                Unit Amount ({currency})
              </label>
              <input
                id="tinv-unit"
                value={itemAmountMajor}
                onChange={(e) => setItemAmountMajor(e.target.value)}
                placeholder="100.00"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label htmlFor="tinv-issuer-tin" className="block text-xs font-medium text-slate-700 mb-1">
                Issuer TIN (Opt.)
              </label>
              <input
                id="tinv-issuer-tin"
                value={issuerTaxId}
                onChange={(e) => setIssuerTaxId(e.target.value)}
                placeholder="TIN99887766"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submittingAction === 'issue_tax_invoice'}
            className="w-full rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white py-2.5 text-sm font-semibold transition-colors"
          >
            {submittingAction === 'issue_tax_invoice'
              ? 'Generating Tax Invoice...'
              : 'Issue Tax Invoice & Commit Ledger'}
          </button>
        </form>

        {/* Tax Invoices & Credit Notes List */}
        <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">
            Tax Invoices ({invoices.length}) & Credit Notes ({creditNotes.length})
          </h2>
          {invoices.length === 0 ? (
            <p className="text-sm text-slate-500">
              No tax invoices issued yet. Issue an invoice to generate statutory breakdowns and PDF downloads.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 text-sm">
              {invoices.map((inv) => (
                <div key={inv.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="font-mono font-semibold text-slate-900">{inv.invoiceNumber}</div>
                    <div className="text-xs text-slate-600 mt-0.5">
                      {inv.customerName} · {inv.countryCode} · {inv.taxName} ({(inv.appliedRateBps / 100).toFixed(2)}%) · {inv.status}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <div className="text-right mr-2">
                      <div className="font-mono font-semibold tabular-nums text-slate-900">
                        {inv.formattedTotal}
                      </div>
                      <div className="text-xs font-mono tabular-nums text-slate-500">
                        Tax {inv.formattedTax}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void downloadAuthenticatedTaxFile(
                          `/v1/tax/invoices/${encodeURIComponent(inv.id)}/pdf`,
                          `${inv.invoiceNumber}.pdf`,
                          (msg) => onNotice({ type: 'err', text: msg })
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      PDF
                    </button>
                    {inv.status === 'ISSUED' && (
                      <button
                        type="button"
                        disabled={submittingAction === `credit_note_${inv.id}`}
                        onClick={() => void handleCreditNote(inv.id)}
                        className="rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 whitespace-nowrap"
                      >
                        Credit Note
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Module 5: Period Summaries & CSV Export */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Tax Reporting Engine (Daily / Monthly / Quarterly / Annual)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Aggregates net taxable volume, indirect taxes collected, exempt transactions, and WHT deducted.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['DAILY', 'MONTHLY', 'QUARTERLY', 'ANNUAL'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => onChangeReportPeriod(p)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md whitespace-nowrap ${
                    reportPeriod === p
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() =>
                void downloadAuthenticatedTaxFile(
                  `/v1/tax/reports/export.csv?period=${reportPeriod}`,
                  `looma-tax-${reportPeriod.toLowerCase()}.csv`,
                  (msg) => onNotice({ type: 'err', text: msg })
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Download CSV
            </button>
          </div>
        </div>

        {!periodReport || (periodReport.rows || []).length === 0 ? (
          <p className="text-sm text-slate-500">No committed tax or WHT records for this reporting window yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs font-medium text-slate-500">
                  <th className="py-2 pr-3">Period</th>
                  <th className="py-2 px-3">Jurisdiction</th>
                  <th className="py-2 px-3">Authority</th>
                  <th className="py-2 px-3 text-right">Net Subtotal</th>
                  <th className="py-2 px-3 text-right">Consumption Tax</th>
                  <th className="py-2 pl-3 text-right">WHT Deducted</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {periodReport.rows.map((row: any) => (
                  <tr key={`${row.periodLabel}:${row.jurisdictionCode}:${row.currency}`}>
                    <td className="py-2.5 pr-3 font-mono font-semibold text-slate-900">{row.periodLabel}</td>
                    <td className="py-2.5 px-3 font-mono text-slate-700">
                      {row.jurisdictionCode} ({row.currency})
                    </td>
                    <td className="py-2.5 px-3 text-xs text-slate-600">{row.taxAuthority}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900">
                      {row.formattedNetSubtotal}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums text-blue-700">
                      {row.formattedConsumptionTax}
                    </td>
                    <td className="py-2.5 pl-3 text-right font-mono tabular-nums text-slate-900">
                      {row.formattedWhtDeducted}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
