import React, { useEffect, useState } from 'react';
import { FileText, Download, CheckCircle2, AlertCircle, ArrowLeft } from 'lucide-react';
import { apiFetch, readApiJson } from '../utils/api';

interface PublicInvoicePageProps {
  token: string;
  onPaymentCompleted?: () => void;
  onBack: () => void;
}

export function PublicInvoicePage({ token, onPaymentCompleted, onBack }: PublicInvoicePageProps) {
  const [invoice, setInvoice] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [paymentMethod, setPaymentMethod] = useState('MTN_MOMO_GH');
  const [payerIdentifier, setPayerIdentifier] = useState('+233240001122');
  const [submitting, setSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  async function loadInvoice() {
    try {
      setLoading(true);
      setError(null);
      const res = await apiFetch(`/v1/public/invoices/${encodeURIComponent(token)}`);
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data?.error || 'Invoice not found.');
      setInvoice(data.invoice);
    } catch (err: any) {
      setError(err?.message || 'Unable to load invoice.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadInvoice();
  }, [token]);

  async function handlePay(e: React.FormEvent) {
    e.preventDefault();
    if (!invoice) return;
    try {
      setSubmitting(true);
      setError(null);
      setSuccessMsg(null);
      const res = await apiFetch(`/v1/public/invoices/${encodeURIComponent(token)}/pay`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          paymentMethod,
          payerIdentifier,
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data?.error || 'Payment failed.');
      setInvoice(data.invoice);
      setSuccessMsg(`Payment recorded (${data.payment?.formattedAmount || ''}).`);
      onPaymentCompleted?.();
    } catch (err: any) {
      setError(err?.message || 'Payment failed.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 py-10 px-4">
      <div className="max-w-2xl mx-auto">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 mb-5"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Looma Pay
        </button>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-8">
          {loading ? (
            <div className="text-sm text-slate-500">Loading invoice...</div>
          ) : error && !invoice ? (
            <div className="flex items-start gap-2 text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-4">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          ) : invoice ? (
            <div className="space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-5">
                <div>
                  <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <FileText className="w-4 h-4 text-emerald-600" />
                    Hosted Invoice
                  </div>
                  <h1 className="text-2xl font-bold text-slate-900 mt-1">{invoice.invoiceNumber}</h1>
                  <p className="text-sm text-slate-600 mt-0.5">
                    Billed to {invoice.customerName} ({invoice.customerEmail})
                  </p>
                </div>
                <div className="text-right">
                  <div className="text-xs font-medium uppercase text-slate-500">Amount Due</div>
                  <div className="text-2xl font-bold text-slate-900">{invoice.formattedAmountDue}</div>
                  <div className="text-xs font-semibold text-slate-600 mt-1">
                    Status: {invoice.status}
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
                      <th className="py-2 pr-3">Item</th>
                      <th className="py-2 px-3 text-right">Qty</th>
                      <th className="py-2 pl-3 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(invoice.items || []).map((item: any) => (
                      <tr key={item.id}>
                        <td className="py-2.5 pr-3 text-slate-900 font-medium">{item.description}</td>
                        <td className="py-2.5 px-3 text-right text-slate-600">{item.quantity}</td>
                        <td className="py-2.5 pl-3 text-right text-slate-900 font-semibold">
                          {(Number(item.lineTotalMinor) / 100).toFixed(2)} {invoice.currency}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 rounded-xl p-4 text-sm">
                <div>
                  <span className="text-slate-500">Total:</span>{' '}
                  <strong className="text-slate-900">{invoice.formattedTotal}</strong>
                  <span className="mx-2 text-slate-300">|</span>
                  <span className="text-slate-500">Paid:</span>{' '}
                  <strong className="text-emerald-700">{invoice.formattedAmountPaid}</strong>
                </div>
                <a
                  href={`/v1/public/invoices/${encodeURIComponent(token)}/pdf`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-800 hover:text-emerald-700"
                >
                  <Download className="w-4 h-4" />
                  Download PDF
                </a>
              </div>

              {error && (
                <div className="flex items-start gap-2 text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-3">
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {successMsg && (
                <div className="flex items-start gap-2 text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl p-3">
                  <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
                  <span>{successMsg}</span>
                </div>
              )}

              {(invoice.status === 'OPEN' ||
                invoice.status === 'PARTIALLY_PAID' ||
                invoice.status === 'OVERDUE') && (
                <form onSubmit={handlePay} className="space-y-4 border-t border-slate-100 pt-5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="inv-method" className="block text-xs font-semibold text-slate-700 mb-1">
                        Payment Method
                      </label>
                      <select
                        id="inv-method"
                        value={paymentMethod}
                        onChange={(e) => setPaymentMethod(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      >
                        <option value="MTN_MOMO_GH">MTN Mobile Money</option>
                        <option value="TELECEL_CASH_GH">Telecel Cash</option>
                        <option value="CARD_3DS">Debit / Credit Card</option>
                        <option value="LOOMA_WALLET">Looma Wallet</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="inv-payer" className="block text-xs font-semibold text-slate-700 mb-1">
                        Mobile Number / Reference
                      </label>
                      <input
                        id="inv-payer"
                        type="text"
                        required
                        value={payerIdentifier}
                        onChange={(e) => setPayerIdentifier(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-semibold py-2.5 text-sm transition-colors"
                  >
                    {submitting ? 'Processing Payment...' : `Pay ${invoice.formattedAmountDue}`}
                  </button>
                </form>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
