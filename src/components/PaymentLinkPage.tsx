import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Lock,
  PauseCircle,
  QrCode,
  Smartphone,
  Wallet,
  AlertCircle,
  RefreshCw,
  Phone,
  Mail,
} from 'lucide-react';
import { QrCodeSvg } from './QrCodeSvg';
import { LoomaBrandMark } from './LoomaBrandMark';
import { buildAppDomainUrl, formatDisplayDomainUrl } from '../utils/url';
import { apiFetch } from '../utils/api';
import { CheckoutBrandBadge } from './CheckoutBrandBadge';
import {
  formatCardCvcInput,
  formatCardExpiryInput,
  formatCardNumberInput,
  validateCheckoutCardInput,
} from '../utils/cardValidation';

interface PublicPaymentLink {
  id: string;
  ownerType: 'PERSONAL' | 'BUSINESS';
  ownerName: string;
  brandIcon?: string;
  brandAccentColor?: string;
  customLogoUrl?: string;
  showPoweredBy?: boolean;
  poweredByLabel?: string;
  contactPhone?: string;
  contactEmail?: string;
  title: string;
  description: string;
  currency: string;
  amountMinor: string;
  formattedAmount: string;
  urlSlug: string;
  active: boolean;
  collectionsCount: number;
  createdAt: string;
}

interface PaymentReceipt {
  reference: string;
  formattedAmount: string;
  currency: string;
  payerName: string;
  paymentMethod: string;
  recipientName: string;
  title: string;
  paidAt: string;
  status: string;
}

interface PaymentLinkPageProps {
  slug: string;
  isAuthenticated: boolean;
  userAccountType?: 'PERSONAL' | 'BUSINESS';
  onBack: () => void;
  onPaymentCompleted?: () => void;
}

type ExpressRail = 'MOBILE_MONEY' | 'CARD' | 'LOOMA_WALLET';

function formatMethodName(method: string): string {
  switch (method) {
    case 'MTN_MOMO_GH':
      return 'MTN Mobile Money';
    case 'TELECEL_CASH_GH':
      return 'Telecel Cash';
    case 'CARD_3DS':
      return 'Visa / Mastercard';
    case 'LOOMA_WALLET':
      return 'Looma Wallet';
    default:
      return method;
  }
}

export const PaymentLinkPage: React.FC<PaymentLinkPageProps> = ({
  slug,
  isAuthenticated,
  userAccountType,
  onBack,
  onPaymentCompleted,
}) => {
  const [loading, setLoading] = useState(true);
  const [notFoundError, setNotFoundError] = useState<string | null>(null);
  const [link, setLink] = useState<PublicPaymentLink | null>(null);

  const [rail, setRail] = useState<ExpressRail>('MOBILE_MONEY');
  const [momoNetwork, setMomoNetwork] = useState<'MTN_MOMO_GH' | 'TELECEL_CASH_GH'>('MTN_MOMO_GH');
  const [momoPhone, setMomoPhone] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvc, setCardCvc] = useState('');
  const [walletHandle, setWalletHandle] = useState('');
  const [payerName, setPayerName] = useState('');
  const [receiptEmail, setReceiptEmail] = useState('');

  const [showQr, setShowQr] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<PaymentReceipt | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function loadLink() {
      setLoading(true);
      setNotFoundError(null);
      setFormError(null);
      setReceipt(null);
      try {
        const res = await fetch(`/v1/public/pay/${encodeURIComponent(slug)}`);
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'This payment link could not be found.');
        }
        if (!cancelled) {
          setLink(data.link);
        }
      } catch (err: any) {
        if (!cancelled) {
          setNotFoundError(err.message || 'Unable to load payment link.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    loadLink();
    return () => {
      cancelled = true;
    };
  }, [slug]);

  const relativePath = link?.urlSlug || `/pay/${slug}`;
  const fullAppUrl = buildAppDomainUrl(relativePath);
  const displayAppUrl = formatDisplayDomainUrl(relativePath);

  function handleCopyUrl() {
    navigator.clipboard?.writeText(fullAppUrl).catch(() => {});
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 1800);
  }

  async function handleExpressPay(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    const trimmedName = payerName.trim();
    if (!trimmedName) {
      setFormError('Enter your name to send this payment.');
      return;
    }

    const paymentMethod =
      rail === 'MOBILE_MONEY'
        ? momoNetwork
        : rail === 'CARD'
        ? 'CARD_3DS'
        : 'LOOMA_WALLET';

    let payerIdentifier =
      rail === 'MOBILE_MONEY'
        ? momoPhone.trim()
        : rail === 'CARD'
        ? cardNumber.trim()
        : walletHandle.trim();

    if (rail === 'CARD') {
      const cardCheck = validateCheckoutCardInput({
        cardNumber,
        cardExpiry,
        cardCvc,
      });
      if (!cardCheck.valid) {
        setFormError(cardCheck.error);
        return;
      }
      payerIdentifier = cardCheck.sanitizedNumber;
    } else if (!payerIdentifier) {
      setFormError(
        rail === 'MOBILE_MONEY'
          ? 'Enter your mobile money number.'
          : 'Enter your Looma email or phone.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch(`/v1/public/pay/${encodeURIComponent(slug)}/complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          payerName: trimmedName,
          receiptEmail: receiptEmail.trim() || undefined,
          paymentMethod,
          payerIdentifier,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Payment could not be completed.');
      }
      if (data.link) {
        setLink(data.link);
      }
      setReceipt(data.receipt);
      onPaymentCompleted?.();
    } catch (err: any) {
      setFormError(err.message || 'Payment failed.');
    } finally {
      setSubmitting(false);
    }
  }

  const backLabel = isAuthenticated
    ? userAccountType === 'BUSINESS'
      ? 'Back to Payment Links'
      : 'Back to Request Money'
    : 'Sign In';

  const isPersonal = link?.ownerType === 'PERSONAL';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Compact Centered Top Bar */}
      <header className="w-full max-w-[480px] mx-auto px-4 pt-6 pb-3 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors min-h-[36px]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{backLabel}</span>
        </button>

        <div className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
          <Lock className="w-3.5 h-3.5 text-slate-400" />
          <span>Looma Payment Link</span>
        </div>
      </header>

      <main className="w-full max-w-[480px] mx-auto px-4 pb-12 flex-1 flex flex-col justify-center">
        {loading ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
            Loading payment link...
          </div>
        ) : notFoundError || !link ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-4">
            <AlertCircle className="w-8 h-8 text-slate-400 mx-auto" />
            <div className="space-y-1">
              <h1 className="text-lg font-semibold text-slate-900">Payment link unavailable</h1>
              <p className="text-sm text-slate-600">
                {notFoundError || 'This payment link could not be found.'}
              </p>
            </div>
            <button
              type="button"
              onClick={onBack}
              className="px-5 py-2.5 min-h-[42px] text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl"
            >
              {backLabel}
            </button>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            {/* Centered Recipient & Request Hero */}
            <div className="px-6 pt-7 pb-6 text-center border-b border-slate-200 space-y-3">
              <div className="flex justify-center">
                <CheckoutBrandBadge
                  name={link.ownerName}
                  icon={link.brandIcon}
                  accent={link.brandAccentColor || 'blue'}
                  logoUrl={link.customLogoUrl}
                  size="lg"
                />
              </div>

              <div className="space-y-0.5">
                <div className="text-sm font-semibold text-slate-900">{link.ownerName}</div>
                <div className="text-xs text-slate-500">
                  {isPersonal ? 'Personal Payment Request' : 'Reusable Payment Link'} · {link.currency}
                </div>
                {(link.contactPhone || link.contactEmail) && (
                  <div className="pt-1 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                    {link.contactPhone && (
                      <a href={`tel:${link.contactPhone}`} className="inline-flex items-center gap-1 hover:text-slate-900">
                        <Phone className="w-3 h-3 text-slate-400" />
                        <span>{link.contactPhone}</span>
                      </a>
                    )}
                    {link.contactEmail && (
                      <a href={`mailto:${link.contactEmail}`} className="inline-flex items-center gap-1 hover:text-slate-900">
                        <Mail className="w-3 h-3 text-slate-400" />
                        <span>{link.contactEmail}</span>
                      </a>
                    )}
                  </div>
                )}
              </div>

              <div className="pt-1">
                <div className="text-4xl font-bold font-mono tabular-nums tracking-tight text-slate-900">
                  {link.formattedAmount}
                </div>
                <h1 className="text-base font-semibold text-slate-900 mt-2">{link.title}</h1>
                {link.description && (
                  <p className="text-sm text-slate-600 mt-1 leading-relaxed">{link.description}</p>
                )}
              </div>

              {/* Reusable Link Meta + Share/QR Strip */}
              <div className="pt-2 flex flex-wrap items-center justify-center gap-2 text-xs">
                <span className="text-slate-500">
                  {link.collectionsCount}{' '}
                  {link.collectionsCount === 1 ? 'payment' : 'payments'} received
                </span>
                <span className="text-slate-300">·</span>
                <button
                  type="button"
                  onClick={handleCopyUrl}
                  className="inline-flex items-center gap-1 font-medium text-blue-600 hover:text-blue-700"
                >
                  {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedUrl ? 'Link Copied' : 'Copy Link'}</span>
                </button>
                <span className="text-slate-300">·</span>
                <button
                  type="button"
                  onClick={() => setShowQr((prev) => !prev)}
                  className="inline-flex items-center gap-1 font-medium text-slate-700 hover:text-slate-900"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  <span>{showQr ? 'Hide QR' : 'Show QR'}</span>
                </button>
              </div>

              {showQr && (
                <div className="mt-3 p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col items-center gap-2.5">
                  <div className="p-2 bg-white border border-slate-200 rounded-xl">
                    <QrCodeSvg value={fullAppUrl} size={136} label={`QR code for ${link.title}`} />
                  </div>
                  <div className="text-[11px] font-mono text-slate-600 break-all">
                    {displayAppUrl}
                  </div>
                </div>
              )}
            </div>

            {/* Express Payment Body */}
            <div className="p-6">
              {receipt ? (
                <div className="space-y-5">
                  <div className="text-center space-y-2">
                    <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
                    <h2 className="text-lg font-bold text-slate-900">Payment sent</h2>
                    <p className="text-sm text-slate-600">
                      <span className="font-mono font-semibold text-slate-900">
                        {receipt.formattedAmount}
                      </span>{' '}
                      sent to <span className="font-medium text-slate-900">{receipt.recipientName}</span>.
                    </p>
                  </div>

                  <div className="border-t border-b border-slate-200 divide-y divide-slate-100 text-xs">
                    <div className="py-2.5 flex items-center justify-between gap-3">
                      <span className="text-slate-500">Reference</span>
                      <span className="font-mono font-medium text-slate-900">{receipt.reference}</span>
                    </div>
                    <div className="py-2.5 flex items-center justify-between gap-3">
                      <span className="text-slate-500">From</span>
                      <span className="font-medium text-slate-900">{receipt.payerName}</span>
                    </div>
                    <div className="py-2.5 flex items-center justify-between gap-3">
                      <span className="text-slate-500">Paid via</span>
                      <span className="text-slate-900">{formatMethodName(receipt.paymentMethod)}</span>
                    </div>
                    <div className="py-2.5 flex items-center justify-between gap-3">
                      <span className="text-slate-500">Time</span>
                      <span className="text-slate-900">{new Date(receipt.paidAt).toLocaleString()}</span>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setReceipt(null);
                        setPayerName('');
                        setReceiptEmail('');
                      }}
                      className="w-full py-2.5 px-4 min-h-[44px] text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl inline-flex items-center justify-center gap-2 transition-colors"
                    >
                      <RefreshCw className="w-4 h-4" />
                      <span>Send Another Payment</span>
                    </button>
                    <button
                      type="button"
                      onClick={onBack}
                      className="w-full py-2.5 px-4 min-h-[44px] text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl transition-colors"
                    >
                      {backLabel}
                    </button>
                  </div>
                </div>
              ) : !link.active ? (
                <div className="text-center space-y-4 py-4">
                  <PauseCircle className="w-9 h-9 text-amber-600 mx-auto" />
                  <div className="space-y-1">
                    <h2 className="text-base font-bold text-slate-900">Payment link paused</h2>
                    <p className="text-sm text-slate-600">
                      {link.ownerName} has paused this reusable link. Check back later or contact them directly.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onBack}
                    className="px-5 py-2.5 min-h-[42px] text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl"
                  >
                    {backLabel}
                  </button>
                </div>
              ) : (
                <form onSubmit={handleExpressPay} className="space-y-4">
                  {/* Quick Express Method Switcher */}
                  <div>
                    <span className="block text-xs font-medium text-slate-700 mb-1.5">
                      Pay with
                    </span>
                    <div
                      role="tablist"
                      aria-label="Express payment method"
                      className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl"
                    >
                      {(
                        [
                          { id: 'MOBILE_MONEY', label: 'MoMo', icon: Smartphone },
                          { id: 'CARD', label: 'Card', icon: CreditCard },
                          { id: 'LOOMA_WALLET', label: 'Looma', icon: Wallet },
                        ] as const
                      ).map((item) => {
                        const Icon = item.icon;
                        const active = rail === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            onClick={() => setRail(item.id)}
                            className={`flex items-center justify-center gap-1.5 py-2 px-2 min-h-[40px] text-xs font-semibold rounded-lg transition-colors ${
                              active
                                ? 'bg-white text-slate-900 shadow-xs border border-slate-200/80'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5 shrink-0" />
                            <span>{item.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Single-Column Compact Method Fields */}
                  {rail === 'MOBILE_MONEY' && (
                    <div className="space-y-3">
                      <div>
                        <label htmlFor="plink-momo-network" className="block text-xs font-medium text-slate-700 mb-1">
                          Mobile Money Network
                        </label>
                        <select
                          id="plink-momo-network"
                          value={momoNetwork}
                          onChange={(e) => setMomoNetwork(e.target.value as 'MTN_MOMO_GH' | 'TELECEL_CASH_GH')}
                          className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="MTN_MOMO_GH">MTN Mobile Money</option>
                          <option value="TELECEL_CASH_GH">Telecel Cash</option>
                        </select>
                      </div>
                      <div>
                        <label htmlFor="plink-momo-phone" className="block text-xs font-medium text-slate-700 mb-1">
                          Phone Number
                        </label>
                        <input
                          id="plink-momo-phone"
                          type="tel"
                          value={momoPhone}
                          onChange={(e) => setMomoPhone(e.target.value)}
                          placeholder="+233 24 000 0000"
                          className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                        />
                      </div>
                    </div>
                  )}

                  {rail === 'CARD' && (
                    <div className="space-y-3" data-testid="plink-card-fields">
                      <div>
                        <label htmlFor="plink-card-num" className="block text-xs font-medium text-slate-700 mb-1">
                          Card Number
                        </label>
                        <input
                          id="plink-card-num"
                          data-testid="plink-card-num"
                          type="text"
                          inputMode="numeric"
                          autoComplete="cc-number"
                          value={cardNumber}
                          onChange={(e) => setCardNumber(formatCardNumberInput(e.target.value))}
                          placeholder="1234 5678 9012 3456"
                          className="w-full px-3 py-2.5 min-h-[44px] text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label htmlFor="plink-card-exp" className="block text-xs font-medium text-slate-700 mb-1">
                            Expiration Date
                          </label>
                          <input
                            id="plink-card-exp"
                            data-testid="plink-card-exp"
                            type="text"
                            inputMode="numeric"
                            autoComplete="cc-exp"
                            maxLength={7}
                            value={cardExpiry}
                            onChange={(e) => setCardExpiry(formatCardExpiryInput(e.target.value))}
                            placeholder="MM/YY"
                            className="w-full px-3 py-2.5 min-h-[44px] text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                          />
                        </div>
                        <div>
                          <label htmlFor="plink-card-cvc" className="block text-xs font-medium text-slate-700 mb-1">
                            CVC / CVV
                          </label>
                          <input
                            id="plink-card-cvc"
                            data-testid="plink-card-cvc"
                            type="text"
                            inputMode="numeric"
                            autoComplete="cc-csc"
                            maxLength={4}
                            value={cardCvc}
                            onChange={(e) => setCardCvc(formatCardCvcInput(e.target.value))}
                            placeholder="123"
                            className="w-full px-3 py-2.5 min-h-[44px] text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                          />
                        </div>
                      </div>
                      <p className="text-[11px] text-slate-500">
                        Tokenized via 3-D Secure. Your CVC is used only for one-time authorization and never stored.
                      </p>
                    </div>
                  )}

                  {rail === 'LOOMA_WALLET' && (
                    <div>
                      <label htmlFor="plink-wallet" className="block text-xs font-medium text-slate-700 mb-1">
                        Looma Email or Phone
                      </label>
                      <input
                        id="plink-wallet"
                        type="text"
                        value={walletHandle}
                        onChange={(e) => setWalletHandle(e.target.value)}
                        placeholder="you@looma.com"
                        className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg"
                      />
                    </div>
                  )}

                  <div>
                    <label htmlFor="plink-payer-name" className="block text-xs font-medium text-slate-700 mb-1">
                      Your Name
                    </label>
                    <input
                      id="plink-payer-name"
                      type="text"
                      value={payerName}
                      onChange={(e) => setPayerName(e.target.value)}
                      placeholder="e.g. Ama Serwaa"
                      className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg"
                    />
                  </div>

                  <div>
                    <label htmlFor="plink-receipt-email" className="block text-xs font-medium text-slate-700 mb-1">
                      Email for Receipt <span className="text-slate-400 font-normal">(optional)</span>
                    </label>
                    <input
                      id="plink-receipt-email"
                      type="email"
                      value={receiptEmail}
                      onChange={(e) => setReceiptEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg"
                    />
                  </div>

                  {formError && (
                    <div
                      role="alert"
                      className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-800 flex items-center gap-2"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
                      <span>{formError}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-3 px-4 min-h-[48px] text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 rounded-xl transition-colors"
                  >
                    {submitting
                      ? 'Sending payment...'
                      : isPersonal
                      ? `Send ${link.formattedAmount} to ${link.ownerName}`
                      : `Pay ${link.formattedAmount}`}
                  </button>

                  <p className="text-[11px] text-slate-500 text-center flex items-center justify-center gap-1.5 flex-wrap">
                    <span>No customer fee</span>
                    {link.showPoweredBy !== false && (
                      <>
                        <span>· Powered by</span>
                        <LoomaBrandMark
                          label={link.poweredByLabel || 'Looma Pay'}
                          size="xs"
                          showWordmark
                        />
                      </>
                    )}
                  </p>
                </form>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

export default PaymentLinkPage;
