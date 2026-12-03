import React, { useState } from 'react';
import { PlatformSnapshot } from '../types';
import { apiFetch, readApiJson } from '../utils/api';
import {
  Repeat,
  Package,
  Plus,
  Copy,
  Check,
  Pencil,
  Trash2,
  ExternalLink,
  Code2,
  Link2,
} from 'lucide-react';

interface BusinessSubscriptionsViewProps {
  businessId: string;
  defaultCurrency: string;
  defaultCheckoutProductId?: string;
  products: PlatformSnapshot['products'];
  canEdit: boolean;
  onRefreshSnapshot: (snap: PlatformSnapshot) => void;
  onFeedback: (fb: { type: 'success' | 'error'; message: string } | null) => void;
  onLaunchCheckout: (checkoutId: string) => void;
}

const SUPPORTED_CURRENCIES = ['GHS', 'USD', 'EUR', 'GBP', 'NGN', 'KES'] as const;

export const BusinessSubscriptionsView: React.FC<BusinessSubscriptionsViewProps> = ({
  businessId,
  defaultCurrency,
  defaultCheckoutProductId,
  products,
  canEdit,
  onRefreshSnapshot,
  onFeedback,
  onLaunchCheckout,
}) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [customProductId, setCustomProductId] = useState('');
  const [billingType, setBillingType] = useState<'RECURRING' | 'ONE_TIME'>('RECURRING');
  const [billingInterval, setBillingInterval] = useState<'WEEKLY' | 'MONTHLY' | 'ANNUAL'>('MONTHLY');
  const [currency, setCurrency] = useState<string>(defaultCurrency || 'GHS');
  const [priceDisplay, setPriceDisplay] = useState('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editPrice, setEditPrice] = useState('');
  const [editBillingType, setEditBillingType] = useState<'RECURRING' | 'ONE_TIME'>('RECURRING');
  const [editInterval, setEditInterval] = useState<'WEEKLY' | 'MONTHLY' | 'ANNUAL'>('MONTHLY');

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function copyProductId(id: string) {
    navigator.clipboard?.writeText(id).catch(() => {});
    setCopiedId(id);
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
  }

  async function handleCreateProduct(e: React.FormEvent) {
    e.preventDefault();
    onFeedback(null);
    if (!name.trim() || !priceDisplay.trim()) {
      onFeedback({ type: 'error', message: 'Enter a product name and unit price.' });
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch(`/v1/businesses/${encodeURIComponent(businessId)}/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId: customProductId.trim() || undefined,
          name: name.trim(),
          description: description.trim(),
          billingType,
          billingInterval: billingType === 'RECURRING' ? billingInterval : undefined,
          currency,
          priceDisplay: priceDisplay.trim(),
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Could not create product.');
      if (data.snapshot) onRefreshSnapshot(data.snapshot);
      setName('');
      setDescription('');
      setCustomProductId('');
      onFeedback({
        type: 'success',
        message: `Created product ${data.product.name} (${data.product.id}) at ${data.product.formattedPrice}.`,
      });
    } catch (err: any) {
      onFeedback({ type: 'error', message: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveEdit(productId: string) {
    onFeedback(null);
    setBusy(true);
    try {
      const res = await apiFetch(
        `/v1/businesses/${encodeURIComponent(businessId)}/products/${encodeURIComponent(productId)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: editName.trim(),
            description: editDesc.trim(),
            billingType: editBillingType,
            billingInterval: editBillingType === 'RECURRING' ? editInterval : undefined,
            priceDisplay: editPrice.trim() || undefined,
          }),
        }
      );
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Could not update product.');
      if (data.snapshot) onRefreshSnapshot(data.snapshot);
      setEditingId(null);
      onFeedback({ type: 'success', message: `Updated product ${data.product.name}.` });
    } catch (err: any) {
      onFeedback({ type: 'error', message: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleActive(productId: string, nextActive: boolean) {
    onFeedback(null);
    setBusy(true);
    try {
      const res = await apiFetch(
        `/v1/businesses/${encodeURIComponent(businessId)}/products/${encodeURIComponent(productId)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ active: nextActive }),
        }
      );
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Could not update product status.');
      if (data.snapshot) onRefreshSnapshot(data.snapshot);
      onFeedback({
        type: 'success',
        message: `${data.product.name} is now ${data.product.active ? 'active' : 'paused'}.`,
      });
    } catch (err: any) {
      onFeedback({ type: 'error', message: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteProduct(productId: string) {
    onFeedback(null);
    setBusy(true);
    try {
      const res = await apiFetch(
        `/v1/businesses/${encodeURIComponent(businessId)}/products/${encodeURIComponent(productId)}`,
        { method: 'DELETE' }
      );
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Could not delete product.');
      if (data.snapshot) onRefreshSnapshot(data.snapshot);
      setConfirmDeleteId(null);
      onFeedback({ type: 'success', message: 'Product removed from catalog.' });
    } catch (err: any) {
      onFeedback({ type: 'error', message: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateProductCheckout(productId: string) {
    onFeedback(null);
    setBusy(true);
    try {
      const res = await apiFetch('/v1/payment-intents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ownerType: 'BUSINESS',
          productId,
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Could not create checkout for product.');
      if (data.snapshot) onRefreshSnapshot(data.snapshot);
      onFeedback({
        type: 'success',
        message: `Created checkout from product ${productId}.`,
      });
      onLaunchCheckout(data.intent.id);
    } catch (err: any) {
      onFeedback({ type: 'error', message: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function handleLinkToCheckoutForm(productId: string | null) {
    onFeedback(null);
    setBusy(true);
    try {
      const res = await apiFetch(`/v1/businesses/${encodeURIComponent(businessId)}/settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          defaultCheckoutProductId: productId,
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Could not link product to checkout form.');
      if (data.snapshot) onRefreshSnapshot(data.snapshot);
      onFeedback({
        type: 'success',
        message: productId
          ? `Linked product ${productId} to your hosted checkout form.`
          : 'Unlinked product from your hosted checkout form.',
      });
    } catch (err: any) {
      onFeedback({ type: 'error', message: err.message });
    } finally {
      setBusy(false);
    }
  }

  const sampleProductId = products.find((p) => p.active)?.id || products[0]?.id || 'prod_my_plan_01';

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Create Product / Subscription Plan */}
        <div className="lg:col-span-4 p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
              <Repeat className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">Create Product</h2>
              <p className="text-xs text-slate-500">
                Define plans and products with shareable <span className="font-mono">prod_</span> IDs.
              </p>
            </div>
          </div>

          <form onSubmit={handleCreateProduct} className="space-y-3.5">
            <div>
              <label htmlFor="sub-prod-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                Product Name
              </label>
              <input
                id="sub-prod-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={!canEdit || busy}
                placeholder="e.g. Looma Pro Merchant Plan"
                className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-50"
              />
            </div>

            <div>
              <label htmlFor="sub-prod-desc" className="block text-xs font-medium text-slate-700 mb-1.5">
                Product Description
              </label>
              <textarea
                id="sub-prod-desc"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                disabled={!canEdit || busy}
                placeholder="What is included in this subscription or product?"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-50"
              />
            </div>

            <div>
              <label htmlFor="sub-prod-id" className="block text-xs font-medium text-slate-700 mb-1.5">
                Product ID <span className="text-slate-400 font-normal">(optional, auto-generated if blank)</span>
              </label>
              <input
                id="sub-prod-id"
                type="text"
                value={customProductId}
                onChange={(e) => setCustomProductId(e.target.value)}
                disabled={!canEdit || busy}
                placeholder="prod_pro_monthly"
                className="w-full px-3.5 py-2.5 min-h-[42px] text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-50"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="sub-prod-billing" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Billing Type
                </label>
                <select
                  id="sub-prod-billing"
                  value={billingType}
                  onChange={(e) => setBillingType(e.target.value as 'RECURRING' | 'ONE_TIME')}
                  disabled={!canEdit || busy}
                  className="w-full px-3 py-2.5 min-h-[42px] text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="RECURRING">Recurring</option>
                  <option value="ONE_TIME">One-time</option>
                </select>
              </div>
              {billingType === 'RECURRING' ? (
                <div>
                  <label htmlFor="sub-prod-interval" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Interval
                  </label>
                  <select
                    id="sub-prod-interval"
                    value={billingInterval}
                    onChange={(e) => setBillingInterval(e.target.value as 'WEEKLY' | 'MONTHLY' | 'ANNUAL')}
                    disabled={!canEdit || busy}
                    className="w-full px-3 py-2.5 min-h-[42px] text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="WEEKLY">Weekly</option>
                    <option value="MONTHLY">Monthly</option>
                    <option value="ANNUAL">Annual</option>
                  </select>
                </div>
              ) : (
                <div>
                  <label htmlFor="sub-prod-currency-alt" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Currency
                  </label>
                  <select
                    id="sub-prod-currency-alt"
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                    disabled={!canEdit || busy}
                    className="w-full px-3 py-2.5 min-h-[42px] text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {SUPPORTED_CURRENCIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              {billingType === 'RECURRING' && (
                <div>
                  <label htmlFor="sub-prod-currency" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Currency
                  </label>
                  <select
                    id="sub-prod-currency"
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                    disabled={!canEdit || busy}
                    className="w-full px-3 py-2.5 min-h-[42px] text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {SUPPORTED_CURRENCIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className={billingType === 'RECURRING' ? '' : 'col-span-2'}>
                <label htmlFor="sub-prod-price" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Price ({currency})
                </label>
                <input
                  id="sub-prod-price"
                  type="text"
                  inputMode="decimal"
                  value={priceDisplay}
                  onChange={(e) => setPriceDisplay(e.target.value)}
                  disabled={!canEdit || busy}
                  placeholder="120.00"
                  className="w-full px-3.5 py-2.5 min-h-[42px] text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-50"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={!canEdit || busy}
              className="w-full py-2.5 px-4 min-h-[44px] text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 rounded-xl inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>{canEdit ? 'Save Product' : 'Viewer Role Cannot Edit'}</span>
            </button>
          </form>
        </div>

        {/* Right: Product & Subscription Catalog + Developer Endpoints */}
        <div className="lg:col-span-8 space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Products &amp; Subscription Plans</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Reference any Product ID in Looma checkout forms or third-party developer integrations.
                </p>
              </div>
              <span className="text-xs font-medium text-slate-500">
                {products.length} {products.length === 1 ? 'product' : 'products'}
              </span>
            </div>

            {products.length === 0 ? (
              <div className="p-8 text-center space-y-2">
                <Package className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-sm text-slate-500">
                  No products yet. Create your first subscription or product on the left.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {products.map((prod) => {
                  const isEditing = editingId === prod.id;
                  const isConfirmingDel = confirmDeleteId === prod.id;
                  return (
                    <div key={prod.id} className="p-5 space-y-3">
                      {isEditing ? (
                        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <input
                              type="text"
                              aria-label="Edit product name"
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                            />
                            <input
                              type="text"
                              aria-label="Edit product price"
                              value={editPrice}
                              onChange={(e) => setEditPrice(e.target.value)}
                              className="px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white"
                            />
                          </div>
                          <input
                            type="text"
                            aria-label="Edit product description"
                            value={editDesc}
                            onChange={(e) => setEditDesc(e.target.value)}
                            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                          />
                          <div className="grid grid-cols-2 gap-3">
                            <select
                              aria-label="Edit billing type"
                              value={editBillingType}
                              onChange={(e) => setEditBillingType(e.target.value as 'RECURRING' | 'ONE_TIME')}
                              className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                            >
                              <option value="RECURRING">Recurring</option>
                              <option value="ONE_TIME">One-time</option>
                            </select>
                            {editBillingType === 'RECURRING' && (
                              <select
                                aria-label="Edit billing interval"
                                value={editInterval}
                                onChange={(e) =>
                                  setEditInterval(e.target.value as 'WEEKLY' | 'MONTHLY' | 'ANNUAL')
                                }
                                className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                              >
                                <option value="WEEKLY">Weekly</option>
                                <option value="MONTHLY">Monthly</option>
                                <option value="ANNUAL">Annual</option>
                              </select>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleSaveEdit(prod.id)}
                              className="px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
                            >
                              Save Changes
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                          <div className="min-w-0 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-semibold text-slate-900">{prod.name}</span>
                              <span className="px-2 py-0.5 text-[11px] font-medium rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                                {prod.billingType === 'RECURRING'
                                  ? `${prod.billingInterval || 'MONTHLY'} Subscription`
                                  : 'One-Time Product'}
                              </span>
                              <span
                                className={`px-2 py-0.5 text-[11px] font-medium rounded-md ${
                                  prod.active
                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                    : 'bg-amber-50 text-amber-700 border border-amber-200'
                                }`}
                              >
                                {prod.active ? 'Active' : 'Paused'}
                              </span>
                              {defaultCheckoutProductId === prod.id && (
                                <span className="px-2 py-0.5 text-[11px] font-semibold rounded-md bg-blue-50 text-blue-700 border border-blue-200">
                                  Linked to Checkout Form
                                </span>
                              )}
                            </div>

                            {prod.description && (
                              <p className="text-xs text-slate-600 leading-relaxed">{prod.description}</p>
                            )}

                            <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs">
                              <span className="font-mono text-slate-700 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                                {prod.id}
                              </span>
                              <button
                                type="button"
                                onClick={() => copyProductId(prod.id)}
                                className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700"
                              >
                                {copiedId === prod.id ? (
                                  <>
                                    <Check className="w-3 h-3 text-emerald-600" />
                                    <span>Copied ID</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3 h-3" />
                                    <span>Copy Product ID</span>
                                  </>
                                )}
                              </button>
                            </div>
                          </div>

                          <div className="flex flex-col sm:items-end gap-2 shrink-0">
                            <div className="text-lg font-bold font-mono tabular-nums text-slate-900">
                              {prod.formattedPrice}
                              {prod.billingType === 'RECURRING' && prod.billingInterval && (
                                <span className="text-xs font-normal text-slate-500">
                                  /{prod.billingInterval.toLowerCase()}
                                </span>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              {canEdit && prod.active && (
                                <>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                      handleLinkToCheckoutForm(
                                        defaultCheckoutProductId === prod.id ? null : prod.id
                                      )
                                    }
                                    className={`px-2.5 py-1.5 min-h-[34px] text-xs font-semibold rounded-lg inline-flex items-center gap-1 whitespace-nowrap shrink-0 border ${
                                      defaultCheckoutProductId === prod.id
                                        ? 'text-blue-700 bg-blue-50 border-blue-300 hover:bg-blue-100'
                                        : 'text-slate-700 bg-white border-slate-300 hover:bg-slate-50'
                                    }`}
                                  >
                                    <Link2 className="w-3 h-3" />
                                    <span>
                                      {defaultCheckoutProductId === prod.id
                                        ? 'Unlink Checkout'
                                        : 'Link to Checkout Form'}
                                    </span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => handleCreateProductCheckout(prod.id)}
                                    className="px-2.5 py-1.5 min-h-[34px] text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                                  >
                                    <ExternalLink className="w-3 h-3" />
                                    <span>Open Checkout</span>
                                  </button>
                                </>
                              )}
                              {canEdit && (
                                <>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => {
                                      setEditingId(prod.id);
                                      setEditName(prod.name);
                                      setEditDesc(prod.description);
                                      setEditPrice(
                                        (Number(prod.unitAmountMinor) / 100).toFixed(2)
                                      );
                                      setEditBillingType(prod.billingType);
                                      setEditInterval(prod.billingInterval || 'MONTHLY');
                                    }}
                                    className="px-2.5 py-1.5 min-h-[34px] text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                                  >
                                    <Pencil className="w-3 h-3" />
                                    <span>Edit</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => handleToggleActive(prod.id, !prod.active)}
                                    className="px-2.5 py-1.5 min-h-[34px] text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0"
                                  >
                                    {prod.active ? 'Pause' : 'Activate'}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                      setConfirmDeleteId(isConfirmingDel ? null : prod.id)
                                    }
                                    aria-label={`Delete ${prod.name}`}
                                    className="px-2.5 py-1.5 min-h-[34px] text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                    <span>Delete</span>
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      )}

                      {isConfirmingDel && (
                        <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 flex items-center justify-between gap-2 text-xs">
                          <span className="text-red-900 font-medium">
                            Remove &ldquo;{prod.name}&rdquo; ({prod.id})?
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleDeleteProduct(prod.id)}
                              className="px-2.5 py-1 font-semibold text-white bg-red-600 hover:bg-red-700 rounded-md"
                            >
                              Confirm Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 font-medium text-slate-700 bg-white border border-slate-200 rounded-md"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Third-Party Developer Product API Integration */}
          <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-3">
            <div className="flex items-center gap-2">
              <Code2 className="w-4 h-4 text-slate-700" />
              <h3 className="text-sm font-semibold text-slate-900">Third-Party Developer Product API</h3>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Third-party apps can fetch pricing metadata using your Publishable Key and create tamper-proof checkout forms from a{' '}
              <span className="font-mono text-slate-900">productId</span> using your Secret Key.
            </p>
            <pre className="p-4 rounded-xl bg-slate-900 text-slate-100 text-xs font-mono overflow-x-auto leading-relaxed">
{`// 1. Fetch product catalog entry (Publishable or Secret key)
GET /v1/developer/products/${sampleProductId}
X-Looma-Publishable-Key: lp_pub_test_...

// 2. Create server-priced checkout form (Secret key)
POST /v1/developer/checkout-forms
Authorization: Bearer lp_sec_test_...
{ "productId": "${sampleProductId}", "customerEmail": "customer@example.com", "successUrl": "https://yourstore.com/paid" }`}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
};
