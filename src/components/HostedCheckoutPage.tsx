import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  CreditCard,
  Lock,
  ShieldCheck,
  Smartphone,
  Wallet,
  AlertCircle,
  Phone,
  Mail,
} from 'lucide-react';
import { apiFetch } from '../utils/api';
import { CheckoutBrandBadge } from './CheckoutBrandBadge';
import { LoomaBrandMark } from './LoomaBrandMark';
import { CheckoutSkeleton } from './CheckoutSkeleton';
import {
  CHECKOUT_SKELETON_DURATION_MS,
  resolveCheckoutSkeletonDurationMs,
} from '../utils/checkoutSkeleton';
import {
  CheckoutAddress,
  CheckoutCustomerFieldCode,
  CheckoutSource,
  CustomerIdentityRecord,
  formatCheckoutAddressLine,
  resolveHostedCheckoutCustomerMode,
} from '../core/checkoutHandoff';
import {
  ConnectPhoneResolution,
  mapDirectoryProviderToCheckoutRail,
} from '../utils/connectDirectoryClient';
import {
  formatCardCvcInput,
  formatCardExpiryInput,
  formatCardNumberInput,
  validateCheckoutCardInput,
} from '../utils/cardValidation';

interface PublicCheckoutLineItem {
  id: string;
  name: string;
  quantity: number;
  unitPriceMinor: string;
  lineTotalMinor: string;
  unitAmountMinor?: string;
  totalAmountMinor?: string;
  productId?: string;
  sku?: string;
}

interface PublicCheckoutIntent {
  id: string;
  ownerType?: 'PERSONAL' | 'BUSINESS';
  merchantName: string;
  brandIcon?: string;
  brandAccentColor?: string;
  customLogoUrl?: string;
  showPoweredBy?: boolean;
  poweredByLabel?: string;
  contactPhone?: string;
  contactEmail?: string;
  checkoutMode: 'FIXED_AMOUNT' | 'CUSTOMER_ENTERS_AMOUNT';
  pricingSource: 'MERCHANT_FIXED' | 'ORDER' | 'CART' | 'CUSTOMER_ENTERED';
  reference?: string;
  orderReference: string;
  transactionReference?: string;
  linkedInvoiceNumber?: string;
  generatedInvoiceNumber?: string;
  currency: string;
  amountMinor: string | null;
  formattedAmount: string;
  minAmountMinor?: string;
  maxAmountMinor?: string;
  subtotalMinor?: string;
  taxMinor?: string;
  shippingMinor?: string;
  discountMinor?: string;
  feeMinor?: string;
  lineItems?: PublicCheckoutLineItem[];
  description: string;
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  shippingAddress?: CheckoutAddress;
  billingAddress?: CheckoutAddress;
  note?: string;
  checkoutSource?: CheckoutSource;
  skipCustomerForm?: boolean;
  customerIdentity?: CustomerIdentityRecord;
  status: string;
  isAccountDefault?: boolean;
  paymentsCount?: number;
  callbackUrl?: string;
  callbackRedirectUrl?: string;
  successUrl?: string;
  cancelUrl?: string;
  supportedPaymentMethods?: ('MTN_MOMO_GH' | 'TELECEL_CASH_GH' | 'CARD_3DS' | 'LOOMA_WALLET')[];
  checkoutCustomerFields?: CheckoutCustomerFieldCode[];
  mobileCheckoutLayout?: '3in1' | '2in1';
  expiresAt?: string;
  checkoutPath: string;
  createdAt: string;
  completedAt?: string;
}

interface PaymentReceipt {
  reference: string;
  transactionId?: string;
  transactionReference?: string;
  orderReference?: string;
  invoiceNumber?: string;
  formattedAmount: string;
  currency: string;
  payerName: string;
  paymentMethod: string;
  recipientName: string;
  title: string;
  paidAt: string;
  status: string;
  callbackRedirectUrl?: string;
}

interface HostedCheckoutPageProps {
  checkoutId: string;
  isAuthenticated: boolean;
  userAccountType?: 'PERSONAL' | 'BUSINESS';
  onBack: () => void;
  onPaymentCompleted?: () => void;
}

type PaymentRailTab = 'MOBILE_MONEY' | 'CARD' | 'LOOMA_WALLET';

function getCurrencySymbol(currency: string): string {
  switch (currency) {
    case 'GHS':
      return 'GH₵';
    case 'USD':
      return '$';
    case 'EUR':
      return '€';
    case 'GBP':
      return '£';
    case 'NGN':
      return '₦';
    case 'KES':
      return 'KSh';
    default:
      return `${currency} `;
  }
}

function formatMinorUnits(minorStr: string | undefined, currency: string): string {
  if (!minorStr || !/^-?\d+$/.test(minorStr)) {
    return `${getCurrencySymbol(currency)}0.00`;
  }
  const minor = BigInt(minorStr);
  const abs = minor < 0n ? -minor : minor;
  const major = (abs / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const cents = (abs % 100n).toString().padStart(2, '0');
  return `${minor < 0n ? '-' : ''}${getCurrencySymbol(currency)}${major}.${cents}`;
}

function formatDisplayInput(raw: string, currency: string): string | null {
  const cleaned = raw.trim().replace(/,/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const [maj, frac = ''] = cleaned.split('.');
  const minorBig = BigInt(maj) * 100n + BigInt(frac.padEnd(2, '0'));
  if (minorBig <= 0n) return null;
  return formatMinorUnits(minorBig.toString(), currency);
}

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

function getSafeRedirectUrl(raw?: string | null): string | null {
  if (!raw || !raw.trim()) return null;
  try {
    const parsed = new URL(raw.trim());
    const isLocalHttp =
      parsed.protocol === 'http:' && (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
    if (parsed.protocol === 'https:' || isLocalHttp) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export const HostedCheckoutPage: React.FC<HostedCheckoutPageProps> = ({
  checkoutId,
  isAuthenticated,
  userAccountType,
  onBack,
  onPaymentCompleted,
}) => {
  const [loading, setLoading] = useState(true);
  const [skeletonElapsedMs, setSkeletonElapsedMs] = useState(0);
  const [skeletonDurationMs, setSkeletonDurationMs] = useState(CHECKOUT_SKELETON_DURATION_MS);
  const [notFoundError, setNotFoundError] = useState<string | null>(null);
  const [checkoutIntent, setCheckoutIntent] = useState<PublicCheckoutIntent | null>(null);
  const searchParams =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const isEmbedMode = searchParams?.get('embed') === '1';
  const disableAutoRedirect = isEmbedMode || searchParams?.get('noredirect') === '1';

  // Payment method & customer-entered amount state
  const [railTab, setRailTab] = useState<PaymentRailTab>('MOBILE_MONEY');
  const [momoNetwork, setMomoNetwork] = useState<'MTN_MOMO_GH' | 'TELECEL_CASH_GH'>('MTN_MOMO_GH');
  const [momoPhone, setMomoPhone] = useState('');
  const [cardDisplayNumber, setCardDisplayNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvc, setCardCvc] = useState('');
  const [walletHandle, setWalletHandle] = useState('');
  const [payerName, setPayerName] = useState('');
  const [receiptEmail, setReceiptEmail] = useState('');
  const [customerPhoneInput, setCustomerPhoneInput] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [billingAddress, setBillingAddress] = useState('');
  const [companyTaxId, setCompanyTaxId] = useState('');
  const [orderNote, setOrderNote] = useState('');
  const [customerAmountInput, setCustomerAmountInput] = useState('');
  const [mobileStep, setMobileStep] = useState<'details' | 'payment'>('details');

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<PaymentReceipt | null>(null);
  const [redirectSecondsLeft, setRedirectSecondsLeft] = useState<number | null>(null);
  const [autoRedirectCancelled, setAutoRedirectCancelled] = useState(false);
  const [momoResolution, setMomoResolution] = useState<ConnectPhoneResolution | null>(null);
  const [momoResolveError, setMomoResolveError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let progressIntervalId: number | null = null;
    let delayTimeoutId: number | null = null;

    const targetDurationMs = resolveCheckoutSkeletonDurationMs(
      typeof window !== 'undefined' ? window.location.search : ''
    );
    setSkeletonDurationMs(targetDurationMs);
    setSkeletonElapsedMs(0);

    async function loadResource() {
      const startedAt = Date.now();
      setLoading(true);
      setNotFoundError(null);
      setFormError(null);
      setReceipt(null);
      setCustomerAmountInput('');
      setMobileStep('details');

      if (targetDurationMs > 0) {
        progressIntervalId = window.setInterval(() => {
          if (cancelled) return;
          const elapsed = Date.now() - startedAt;
          setSkeletonElapsedMs(Math.min(elapsed, targetDurationMs));
          if (elapsed >= targetDurationMs && progressIntervalId !== null) {
            window.clearInterval(progressIntervalId);
            progressIntervalId = null;
          }
        }, 200);
      }

      try {
        const res = await fetch(`/v1/public/checkout/${encodeURIComponent(checkoutId)}`);
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'This checkout form could not be found.');
        }
        if (cancelled) return;
        setCheckoutIntent(data.intent);
        setPayerName(data.intent?.customerName || '');
        setReceiptEmail(data.intent?.customerEmail || '');
        setMomoPhone(data.intent?.customerPhone || '');
        setCustomerPhoneInput(data.intent?.customerPhone || '');
        setOrderNote(data.intent?.note || '');
        if (data.intent?.checkoutSource === 'looma_commerce' || data.intent?.skipCustomerForm === true) {
          setMobileStep('payment');
        }
        const enabledRails: ('MTN_MOMO_GH' | 'TELECEL_CASH_GH' | 'CARD_3DS' | 'LOOMA_WALLET')[] =
          Array.isArray(data.intent?.supportedPaymentMethods) && data.intent.supportedPaymentMethods.length > 0
            ? data.intent.supportedPaymentMethods
            : ['MTN_MOMO_GH', 'TELECEL_CASH_GH', 'CARD_3DS', 'LOOMA_WALLET'];
        if (enabledRails.includes('MTN_MOMO_GH')) {
          setRailTab('MOBILE_MONEY');
          setMomoNetwork('MTN_MOMO_GH');
        } else if (enabledRails.includes('TELECEL_CASH_GH')) {
          setRailTab('MOBILE_MONEY');
          setMomoNetwork('TELECEL_CASH_GH');
        } else if (enabledRails.includes('CARD_3DS')) {
          setRailTab('CARD');
        } else if (enabledRails.includes('LOOMA_WALLET')) {
          setRailTab('LOOMA_WALLET');
        }
      } catch (err: any) {
        if (!cancelled) {
          setNotFoundError(err.message || 'Unable to load checkout form.');
        }
      } finally {
        const remainingMs = Math.max(0, targetDurationMs - (Date.now() - startedAt));
        if (remainingMs > 0 && !cancelled) {
          await new Promise<void>((resolve) => {
            delayTimeoutId = window.setTimeout(() => {
              delayTimeoutId = null;
              resolve();
            }, remainingMs);
          });
        }
        if (!cancelled) {
          setSkeletonElapsedMs(targetDurationMs);
          setLoading(false);
        }
      }
    }
    loadResource();
    return () => {
      cancelled = true;
      if (progressIntervalId !== null) window.clearInterval(progressIntervalId);
      if (delayTimeoutId !== null) window.clearTimeout(delayTimeoutId);
    };
  }, [checkoutId]);

  const safeCallbackRedirectUrl = getSafeRedirectUrl(
    receipt?.callbackRedirectUrl || checkoutIntent?.callbackRedirectUrl || checkoutIntent?.successUrl
  );
  const safeCancelUrl = getSafeRedirectUrl(checkoutIntent?.cancelUrl);

  useEffect(() => {
    if (!receipt || !safeCallbackRedirectUrl || disableAutoRedirect || autoRedirectCancelled) {
      setRedirectSecondsLeft(null);
      return;
    }
    setRedirectSecondsLeft(2);
    const intervalId = window.setInterval(() => {
      setRedirectSecondsLeft((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          window.clearInterval(intervalId);
          window.location.assign(safeCallbackRedirectUrl);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(intervalId);
  }, [receipt, safeCallbackRedirectUrl, disableAutoRedirect, autoRedirectCancelled]);

  const recipientName = checkoutIntent?.merchantName || '';
  const title = checkoutIntent?.description || '';
  const currency = checkoutIntent?.currency || '';
  const isCustomerEntersMode = checkoutIntent?.checkoutMode === 'CUSTOMER_ENTERS_AMOUNT';

  const parsedCustomerFormatted =
    isCustomerEntersMode && currency ? formatDisplayInput(customerAmountInput, currency) : null;

  const formattedAmount = isCustomerEntersMode
    ? receipt?.formattedAmount || parsedCustomerFormatted || `Enter amount (${currency})`
    : checkoutIntent?.formattedAmount || '';

  const lineItems = checkoutIntent?.lineItems || [];
  const hasShipping = Boolean(checkoutIntent?.shippingMinor && checkoutIntent.shippingMinor !== '0');
  const hasTax = Boolean(checkoutIntent?.taxMinor && checkoutIntent.taxMinor !== '0');
  const hasDiscount = Boolean(checkoutIntent?.discountMinor && checkoutIntent.discountMinor !== '0');
  const hasFee = Boolean(checkoutIntent?.feeMinor && checkoutIntent.feeMinor !== '0');

  const metadataLabel = checkoutIntent?.linkedInvoiceNumber
    ? `Invoice ${checkoutIntent.linkedInvoiceNumber}`
    : checkoutIntent?.orderReference
    ? `Order ${checkoutIntent.orderReference}`
    : checkoutIntent?.transactionReference
    ? `Ref ${checkoutIntent.transactionReference}`
    : '';

  const isAlreadyPaidCheckout = checkoutIntent?.status === 'SUCCEEDED';
  const isCancelledCheckout = checkoutIntent?.status === 'CANCELLED';
  const isExpiredCheckout = checkoutIntent?.status === 'EXPIRED';

  const statusLabel = isAlreadyPaidCheckout || receipt
    ? 'Paid'
    : isExpiredCheckout
    ? 'Expired'
    : isCancelledCheckout
    ? 'Cancelled'
    : checkoutIntent?.isAccountDefault
    ? 'Active · Reusable checkout'
    : 'Awaiting payment';

  const supportedRails: ('MTN_MOMO_GH' | 'TELECEL_CASH_GH' | 'CARD_3DS' | 'LOOMA_WALLET')[] =
    checkoutIntent?.supportedPaymentMethods && checkoutIntent.supportedPaymentMethods.length > 0
      ? checkoutIntent.supportedPaymentMethods
      : ['MTN_MOMO_GH', 'TELECEL_CASH_GH', 'CARD_3DS', 'LOOMA_WALLET'];
  const allowMtn = supportedRails.includes('MTN_MOMO_GH');
  const allowTelecel = supportedRails.includes('TELECEL_CASH_GH');
  const allowMomoTab = allowMtn || allowTelecel;
  const allowCardTab = supportedRails.includes('CARD_3DS');
  const allowWalletTab = supportedRails.includes('LOOMA_WALLET');

  const customerMode = checkoutIntent
    ? resolveHostedCheckoutCustomerMode(checkoutIntent)
    : {
        isSkipCustomerForm: false,
        missingRequiredCustomerError: null,
        renderedCustomerFields: [] as CheckoutCustomerFieldCode[],
      };
  const { isSkipCustomerForm, missingRequiredCustomerError, renderedCustomerFields } = customerMode;
  const showExternalCustomerForm = !isSkipCustomerForm && renderedCustomerFields.length > 0;
  const activeMobileLayout: '3in1' | '2in1' =
    !isSkipCustomerForm && showExternalCustomerForm && checkoutIntent?.mobileCheckoutLayout === '2in1'
      ? '2in1'
      : '3in1';

  const formattedShippingAddress = formatCheckoutAddressLine(checkoutIntent?.shippingAddress);
  const formattedBillingAddress = formatCheckoutAddressLine(checkoutIntent?.billingAddress);

  useEffect(() => {
    if (railTab !== 'MOBILE_MONEY' || !allowMomoTab) {
      setMomoResolution(null);
      setMomoResolveError(null);
      return;
    }

    const rawPhone = momoPhone.trim();
    const compact = rawPhone.replace(/[\s\-().]/g, '');
    const digits = compact.replace(/[^0-9]/g, '');
    const isIntl = compact.startsWith('+') || compact.startsWith('00');
    const inferredCountry =
      currency === 'GHS' ? 'GH' : currency === 'KES' ? 'KE' : currency === 'NGN' ? 'NG' : null;

    if (digits.length < 6 || (!isIntl && !inferredCountry)) {
      setMomoResolution(null);
      setMomoResolveError(null);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams({ phone: rawPhone });
      if (!isIntl && inferredCountry) {
        params.set('country', inferredCountry);
      }

      fetch(`/v1/connect/directory/mobile-money/resolve?${params.toString()}`)
        .then(async (res) => {
          const data = await res.json();
          if (cancelled) return;
          if (!res.ok) {
            setMomoResolution(null);
            setMomoResolveError(digits.length >= 8 ? data.error || null : null);
            return;
          }
          setMomoResolveError(null);
          setMomoResolution(data);
          if (data.confidence === 'prefix_match' && Array.isArray(data.matches) && data.matches.length > 0) {
            const matchedRail = mapDirectoryProviderToCheckoutRail(
              String(data.matches[0].id || ''),
              supportedRails
            );
            if (matchedRail) {
              setMomoNetwork(matchedRail);
            }
          }
        })
        .catch(() => {
          if (!cancelled) {
            setMomoResolution(null);
          }
        });
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [railTab, allowMomoTab, momoPhone, currency, checkoutIntent?.id]);

  async function handleSubmitPayment(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    if (isSkipCustomerForm) {
      if (missingRequiredCustomerError) {
        setFormError(missingRequiredCustomerError);
        return;
      }
    } else {
      if (renderedCustomerFields.includes('FULL_NAME') && !payerName.trim()) {
        setFormError('Enter your full name to continue.');
        return;
      }
      if (renderedCustomerFields.includes('EMAIL') && !receiptEmail.trim()) {
        setFormError('Enter your email address to continue.');
        return;
      }
      if (renderedCustomerFields.includes('PHONE') && !customerPhoneInput.trim()) {
        setFormError('Enter your contact phone number to continue.');
        return;
      }
    }

    if (isCustomerEntersMode && !parsedCustomerFormatted) {
      setFormError(`Enter a valid positive amount in ${currency}.`);
      return;
    }

    const paymentMethod =
      railTab === 'MOBILE_MONEY'
        ? momoNetwork
        : railTab === 'CARD'
        ? 'CARD_3DS'
        : 'LOOMA_WALLET';

    let payerIdentifier =
      railTab === 'MOBILE_MONEY'
        ? momoPhone.trim()
        : railTab === 'CARD'
        ? cardDisplayNumber.trim()
        : walletHandle.trim();

    if (railTab === 'CARD') {
      const cardCheck = validateCheckoutCardInput({
        cardNumber: cardDisplayNumber,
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
        railTab === 'MOBILE_MONEY'
          ? 'Enter your mobile money number.'
          : 'Enter your Looma email or mobile handle.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const payload: Record<string, unknown> = isSkipCustomerForm
        ? {
            payerName: checkoutIntent?.customerName?.trim(),
            receiptEmail: checkoutIntent?.customerEmail?.trim(),
            customerPhone: checkoutIntent?.customerPhone?.trim() || undefined,
            paymentMethod,
            payerIdentifier,
          }
        : {
            payerName: payerName.trim() || undefined,
            receiptEmail: receiptEmail.trim() || undefined,
            customerPhone: customerPhoneInput.trim() || undefined,
            companyTaxId: companyTaxId.trim() || undefined,
            orderNote: orderNote.trim() || undefined,
            deliveryAddress: deliveryAddress.trim() || undefined,
            billingAddress: billingAddress.trim() || undefined,
            paymentMethod,
            payerIdentifier,
          };

      if (isCustomerEntersMode) {
        payload.customerAmountDisplay = customerAmountInput.trim();
      }

      const res = await apiFetch(`/v1/public/checkout/${encodeURIComponent(checkoutId)}/complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Payment could not be processed.');
      }
      if (data.intent) {
        setCheckoutIntent(data.intent);
      }
      setReceipt(data.receipt);
      setAutoRedirectCancelled(false);
      if (typeof window !== 'undefined' && window.parent && window.parent !== window) {
        window.parent.postMessage(
          {
            type: 'looma.checkout.completed',
            checkoutId: data.intent?.id || checkoutId,
            reference: data.reference || data.receipt?.reference || data.intent?.reference,
            transactionReference: data.receipt?.transactionReference || data.intent?.transactionReference,
            redirectUrl: data.callbackRedirectUrl || data.intent?.callbackRedirectUrl || data.intent?.successUrl,
            status: 'SUCCEEDED',
            receipt: data.receipt,
          },
          '*'
        );
      }
      onPaymentCompleted?.();
    } catch (err: any) {
      setFormError(err.message || 'Payment could not be completed.');
    } finally {
      setSubmitting(false);
    }
  }

  const isPreviewTemplate = checkoutIntent?.id === 'preview';
  const isBusinessContext =
    userAccountType === 'BUSINESS' || (!userAccountType && checkoutIntent?.ownerType !== 'PERSONAL');
  const backLabel = isAuthenticated
    ? userAccountType === 'BUSINESS'
      ? 'Back to Business'
      : 'Back to Personal'
    : isBusinessContext
    ? 'Back to Business'
    : `Return to ${recipientName}`;

  const isCompletedStep = Boolean(receipt || isAlreadyPaidCheckout);

  return (
    <div className={isEmbedMode ? 'bg-transparent text-slate-900 p-2 sm:p-4' : 'min-h-screen bg-slate-50 text-slate-900 flex flex-col'}>
      {/* Buying-Flow Top Bar (hidden when embedded in an iframe via ?embed=1) */}
      {!isEmbedMode && (
        <header className="w-full max-w-5xl mx-auto px-4 sm:px-6 pt-6 pb-4 flex flex-wrap items-center justify-between gap-4">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors min-h-[38px]"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{backLabel}</span>
          </button>

          <nav aria-label="Checkout progress" className="inline-flex items-center gap-1.5 text-xs">
            <span className="text-slate-400">Cart</span>
            <ChevronRight className="w-3.5 h-3.5 text-slate-300" />
            <span className={isCompletedStep ? 'text-slate-400' : 'font-semibold text-blue-600'}>
              Payment
            </span>
            <ChevronRight className="w-3.5 h-3.5 text-slate-300" />
            <span className={isCompletedStep ? 'font-semibold text-emerald-700' : 'text-slate-400'}>
              Confirmation
            </span>
            <span className="hidden sm:inline-flex items-center gap-1 text-slate-400 ml-3 pl-3 border-l border-slate-200">
              <Lock className="w-3 h-3" />
              <span>Looma Checkout</span>
            </span>
          </nav>
        </header>
      )}

      <main className={isEmbedMode ? 'w-full max-w-4xl mx-auto' : 'w-full max-w-5xl mx-auto px-4 sm:px-6 pb-12 flex-1 flex flex-col justify-center'}>
        {loading ? (
          <CheckoutSkeleton
            elapsedMs={skeletonElapsedMs}
            totalDurationMs={skeletonDurationMs}
          />
        ) : notFoundError ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 sm:p-12 max-w-lg mx-auto text-center space-y-4">
            <AlertCircle className="w-8 h-8 text-slate-400 mx-auto" />
            <div className="space-y-1.5">
              <h1 className="text-lg font-semibold text-slate-900">Payment page unavailable</h1>
              <p className="text-sm text-slate-600">{notFoundError}</p>
            </div>
            <button
              type="button"
              onClick={onBack}
              className="px-5 py-2.5 min-h-[42px] text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl transition-colors"
            >
              {backLabel}
            </button>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12">
            {/* Mobile Compact Order Header for 2-in-1 Mobile Form */}
            {activeMobileLayout === '2in1' && (
              <div className="lg:hidden bg-slate-50/90 border-b border-slate-200 px-5 py-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <CheckoutBrandBadge
                    name={recipientName}
                    icon={checkoutIntent?.brandIcon}
                    accent={checkoutIntent?.brandAccentColor}
                    logoUrl={checkoutIntent?.customLogoUrl}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 truncate">{recipientName}</div>
                    {title && <div className="text-[11px] text-slate-500 truncate">{title}</div>}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-[10px] text-slate-500">Total due</div>
                  <div className="text-sm font-bold font-mono tabular-nums text-slate-900">{formattedAmount}</div>
                </div>
              </div>
            )}

            {/* LEFT PANEL: Order / Cart / Payment Summary (shown on desktop or on mobile in 3-in-1 layout) */}
            <section
              className={`lg:col-span-5 bg-slate-50/70 border-b lg:border-b-0 lg:border-r border-slate-200 p-6 sm:p-8 flex flex-col justify-between gap-8 ${
                activeMobileLayout === '2in1' ? 'hidden lg:flex' : 'flex'
              }`}
            >
              <div className="space-y-6">
                {/* Merchant Identity */}
                <div className="flex items-center gap-3">
                  <CheckoutBrandBadge
                    name={recipientName}
                    icon={checkoutIntent?.brandIcon}
                    accent={checkoutIntent?.brandAccentColor}
                    logoUrl={checkoutIntent?.customLogoUrl}
                    size="lg"
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 truncate">{recipientName}</div>
                    {checkoutIntent?.orderReference && (
                      <div className="text-xs font-mono text-slate-500 mt-0.5 truncate">
                        {checkoutIntent.orderReference}
                      </div>
                    )}
                  </div>
                </div>

                {/* Hero Amount */}
                <div>
                  <div className="text-xs font-medium text-slate-500">
                    {receipt || isAlreadyPaidCheckout
                      ? 'Total paid'
                      : isCustomerEntersMode
                      ? 'Customer-entered amount'
                      : 'Amount due'}
                  </div>
                  <div
                    className={
                      isCustomerEntersMode && !parsedCustomerFormatted && !receipt
                        ? 'text-xl sm:text-2xl font-bold tracking-tight text-slate-900 mt-1'
                        : 'text-3xl sm:text-4xl font-bold font-mono tabular-nums tracking-tight text-slate-900 mt-1'
                    }
                  >
                    {formattedAmount}
                  </div>
                  {title && <h1 className="text-base font-semibold text-slate-900 mt-4">{title}</h1>}
                  {!isPreviewTemplate && (
                    <div className="mt-1.5 space-y-0.5 text-xs text-slate-500">
                      {metadataLabel && (
                        <p className="font-mono">{metadataLabel}</p>
                      )}
                      {checkoutIntent?.transactionReference &&
                        metadataLabel !== `Ref ${checkoutIntent.transactionReference}` && (
                          <p className="text-[11px] font-mono text-slate-400">
                            Session ref: {checkoutIntent.transactionReference}
                          </p>
                        )}
                      <p>
                        Status:{' '}
                        <span
                          className={`font-semibold ${
                            isAlreadyPaidCheckout || receipt
                              ? 'text-emerald-700'
                              : isExpiredCheckout || isCancelledCheckout
                              ? 'text-red-700'
                              : 'text-blue-700'
                          }`}
                        >
                          {statusLabel}
                        </span>
                      </p>
                      {checkoutIntent?.expiresAt && !checkoutIntent?.isAccountDefault && !isAlreadyPaidCheckout && !receipt && (
                        <p className="font-mono tabular-nums text-[11px] text-slate-500">
                          {isExpiredCheckout ? 'Expired' : 'Expires'}: {new Date(checkoutIntent.expiresAt).toLocaleString()}
                        </p>
                      )}
                      {(checkoutIntent?.customerName || checkoutIntent?.customerEmail || checkoutIntent?.customerPhone) && (
                        <p className="text-[11px] text-slate-500 truncate">
                          Customer:{' '}
                          {[checkoutIntent.customerName, checkoutIntent.customerEmail, checkoutIntent.customerPhone]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {/* Itemized Order / Cart Breakdown OR Summary */}
                <div className="pt-5 border-t border-slate-200 space-y-2.5 text-sm">
                  {lineItems.length > 0 && (
                    <div className="space-y-2 pb-3 border-b border-slate-200/80">
                      <div className="text-xs font-semibold text-slate-700">Items</div>
                      {lineItems.map((item) => {
                        const unitMinor = item.unitAmountMinor ?? item.unitPriceMinor;
                        const totalMinor = item.totalAmountMinor ?? item.lineTotalMinor;
                        return (
                          <div key={item.id} className="flex items-start justify-between gap-3 text-xs">
                            <div className="min-w-0">
                              <div className="font-medium text-slate-800">
                                {item.name}{' '}
                                <span className="text-slate-500 font-normal">× {item.quantity}</span>
                              </div>
                              <div className="text-[11px] font-mono text-slate-400">
                                {formatMinorUnits(unitMinor, currency)} each
                              </div>
                            </div>
                            <span className="font-mono tabular-nums text-slate-900 shrink-0">
                              {formatMinorUnits(totalMinor, currency)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-4 text-slate-600">
                    <span>Subtotal</span>
                    <span className="font-mono tabular-nums text-slate-900">
                      {checkoutIntent?.subtotalMinor
                        ? formatMinorUnits(checkoutIntent.subtotalMinor, currency)
                        : parsedCustomerFormatted || formattedAmount}
                    </span>
                  </div>
                  {hasShipping && (
                    <div className="flex items-center justify-between gap-4 text-slate-600">
                      <span>Shipping</span>
                      <span className="font-mono tabular-nums text-slate-900">
                        {formatMinorUnits(checkoutIntent?.shippingMinor, currency)}
                      </span>
                    </div>
                  )}
                  {hasTax && (
                    <div className="flex items-center justify-between gap-4 text-slate-600">
                      <span>Tax</span>
                      <span className="font-mono tabular-nums text-slate-900">
                        {formatMinorUnits(checkoutIntent?.taxMinor, currency)}
                      </span>
                    </div>
                  )}
                  {hasDiscount && (
                    <div className="flex items-center justify-between gap-4 text-emerald-700">
                      <span>Discount</span>
                      <span className="font-mono tabular-nums">
                        -{formatMinorUnits(checkoutIntent?.discountMinor, currency)}
                      </span>
                    </div>
                  )}
                  {hasFee && (
                    <div className="flex items-center justify-between gap-4 text-slate-600">
                      <span>Handling fee</span>
                      <span className="font-mono tabular-nums text-slate-900">
                        {formatMinorUnits(checkoutIntent?.feeMinor, currency)}
                      </span>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-4 text-slate-600">
                    <span>Customer processing fee</span>
                    <span className="font-mono tabular-nums text-slate-500">
                      {formatMinorUnits('0', currency)}
                    </span>
                  </div>
                  <div className="pt-2.5 border-t border-slate-200 flex items-center justify-between gap-4 font-semibold text-slate-900">
                    <span>{receipt || isAlreadyPaidCheckout ? 'Total paid' : 'Total due'}</span>
                    <span className="font-mono tabular-nums">{formattedAmount}</span>
                  </div>
                </div>
              </div>

              {/* Buying-Flow Return, Support Contact & Powered By Footer */}
              <div className="pt-5 border-t border-slate-200 space-y-2.5 text-xs text-slate-500">
                <div className="flex items-start gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                  <span className="leading-relaxed">
                    Secure checkout encrypted with bank-grade security and instant confirmation.
                  </span>
                </div>
                {(checkoutIntent?.contactPhone || checkoutIntent?.contactEmail) && (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600 pl-6">
                    {checkoutIntent.contactPhone && (
                      <a
                        href={`tel:${checkoutIntent.contactPhone}`}
                        className="inline-flex items-center gap-1 hover:text-slate-900"
                      >
                        <Phone className="w-3 h-3 text-slate-400" />
                        <span>{checkoutIntent.contactPhone}</span>
                      </a>
                    )}
                    {checkoutIntent.contactEmail && (
                      <a
                        href={`mailto:${checkoutIntent.contactEmail}`}
                        className="inline-flex items-center gap-1 hover:text-slate-900"
                      >
                        <Mail className="w-3 h-3 text-slate-400" />
                        <span>{checkoutIntent.contactEmail}</span>
                      </a>
                    )}
                  </div>
                )}
              </div>
            </section>

            {/* RIGHT PANEL: Payment Execution / Receipt / Status */}
            <section className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-center">
              {receipt ? (
                <div className="space-y-6">
                  <div className="space-y-2">
                    <CheckCircle2 className="w-9 h-9 text-emerald-600" />
                    <h2 className="text-xl font-bold text-slate-900">Payment received</h2>
                    <p className="text-sm text-slate-600">
                      Your payment of <span className="font-mono font-semibold text-slate-900">{receipt.formattedAmount}</span> to{' '}
                      <span className="font-medium text-slate-900">{receipt.recipientName}</span> is complete.
                    </p>
                  </div>

                  <div className="border-t border-b border-slate-200 divide-y divide-slate-100 text-sm">
                    <div className="py-3 flex items-center justify-between gap-4">
                      <span className="text-slate-500">Transaction reference</span>
                      <span className="font-mono font-medium text-slate-900">{receipt.reference}</span>
                    </div>
                    {(receipt.invoiceNumber || receipt.orderReference) && (
                      <div className="py-3 flex items-center justify-between gap-4">
                        <span className="text-slate-500">Order / Invoice</span>
                        <span className="font-mono text-slate-900">
                          {receipt.invoiceNumber || receipt.orderReference}
                        </span>
                      </div>
                    )}
                    <div className="py-3 flex items-center justify-between gap-4">
                      <span className="text-slate-500">Paid by</span>
                      <span className="font-medium text-slate-900">{receipt.payerName}</span>
                    </div>
                    <div className="py-3 flex items-center justify-between gap-4">
                      <span className="text-slate-500">Payment method</span>
                      <span className="text-slate-900">{formatMethodName(receipt.paymentMethod)}</span>
                    </div>
                    <div className="py-3 flex items-center justify-between gap-4">
                      <span className="text-slate-500">Date</span>
                      <span className="text-slate-900">{new Date(receipt.paidAt).toLocaleString()}</span>
                    </div>
                  </div>

                  {safeCallbackRedirectUrl && redirectSecondsLeft !== null && !autoRedirectCancelled && (
                    <div
                      role="status"
                      className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 flex flex-wrap items-center justify-between gap-2 text-xs text-blue-900"
                    >
                      <span>
                        Redirecting back to <strong className="font-semibold">{recipientName}</strong> in{' '}
                        <span className="font-mono font-semibold">{redirectSecondsLeft}s</span>…
                      </span>
                      <button
                        type="button"
                        onClick={() => setAutoRedirectCancelled(true)}
                        className="px-2.5 py-1 text-xs font-semibold text-blue-800 bg-white border border-blue-200 hover:bg-blue-100 rounded-lg"
                      >
                        Stay on receipt
                      </button>
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                    {safeCallbackRedirectUrl ? (
                      <a
                        href={safeCallbackRedirectUrl}
                        className="flex-1 py-2.5 px-4 min-h-[44px] text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl transition-colors inline-flex items-center justify-center"
                      >
                        Continue to {recipientName}
                      </a>
                    ) : (
                      !isEmbedMode && (
                        <button
                          type="button"
                          onClick={onBack}
                          className="flex-1 py-2.5 px-4 min-h-[44px] text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl transition-colors"
                        >
                          {backLabel}
                        </button>
                      )
                    )}
                    {safeCallbackRedirectUrl && !isEmbedMode && isAuthenticated && (
                      <button
                        type="button"
                        onClick={onBack}
                        className="py-2.5 px-4 min-h-[44px] text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl transition-colors"
                      >
                        {backLabel}
                      </button>
                    )}
                  </div>
                </div>
              ) : isAlreadyPaidCheckout ? (
                <div className="space-y-4 py-6">
                  <CheckCircle2 className="w-9 h-9 text-emerald-600" />
                  <h2 className="text-xl font-bold text-slate-900">Checkout already paid</h2>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Checkout <span className="font-mono text-slate-900">{checkoutIntent?.reference || checkoutIntent?.orderReference || checkoutIntent?.transactionReference}</span> for{' '}
                    <span className="font-mono font-semibold text-slate-900">{checkoutIntent?.formattedAmount}</span> has already been settled.
                  </p>
                  <div className="flex flex-wrap items-center gap-3">
                    {safeCallbackRedirectUrl && (
                      <a
                        href={safeCallbackRedirectUrl}
                        className="px-5 py-2.5 min-h-[44px] text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl inline-flex items-center"
                      >
                        Continue to {recipientName}
                      </a>
                    )}
                    {!isEmbedMode && (
                      <button
                        type="button"
                        onClick={onBack}
                        className="px-5 py-2.5 min-h-[44px] text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl"
                      >
                        {backLabel}
                      </button>
                    )}
                  </div>
                </div>
              ) : isCancelledCheckout || isExpiredCheckout ? (
                <div className="space-y-4 py-6">
                  <AlertCircle className="w-9 h-9 text-amber-600" />
                  <h2 className="text-xl font-bold text-slate-900">
                    {isExpiredCheckout ? 'Checkout session expired' : 'Checkout cancelled'}
                  </h2>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    {isExpiredCheckout
                      ? `${
                          checkoutIntent?.orderReference
                            ? `Checkout session ${checkoutIntent.orderReference}`
                            : 'This checkout session'
                        } expired${
                          checkoutIntent?.expiresAt
                            ? ` on ${new Date(checkoutIntent.expiresAt).toLocaleString()}`
                            : ''
                        } and can no longer accept payments. Request a fresh session from ${recipientName}.`
                      : `This checkout session is no longer active. Request a new checkout link from ${recipientName}.`}
                  </p>
                  <div className="flex flex-wrap items-center gap-3">
                    {safeCancelUrl && (
                      <a
                        href={safeCancelUrl}
                        className="px-5 py-2.5 min-h-[44px] text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl inline-flex items-center"
                      >
                        Return to {recipientName}
                      </a>
                    )}
                    {!isEmbedMode && (
                      <button
                        type="button"
                        onClick={onBack}
                        className="px-5 py-2.5 min-h-[44px] text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl"
                      >
                        {backLabel}
                      </button>
                    )}
                  </div>
                </div>
              ) : missingRequiredCustomerError ? (
                <div className="space-y-4 py-6" role="alert" data-testid="checkout-missing-customer-error">
                  <AlertCircle className="w-9 h-9 text-red-600" />
                  <h2 className="text-xl font-bold text-slate-900">Checkout session incomplete</h2>
                  <p className="text-sm text-slate-600 leading-relaxed">{missingRequiredCustomerError}</p>
                  <div className="flex flex-wrap items-center gap-3">
                    {safeCancelUrl && (
                      <a
                        href={safeCancelUrl}
                        className="px-5 py-2.5 min-h-[44px] text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl inline-flex items-center"
                      >
                        Return to {recipientName}
                      </a>
                    )}
                    {!isEmbedMode && (
                      <button
                        type="button"
                        onClick={onBack}
                        className="px-5 py-2.5 min-h-[44px] text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl"
                      >
                        {backLabel}
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmitPayment} className="space-y-5">
                  {/* 2-in-1 Mobile Step Switcher (only when capturing customer fields on external checkout) */}
                  {activeMobileLayout === '2in1' && showExternalCustomerForm && (
                    <div className="lg:hidden grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 border border-slate-200">
                      <button
                        type="button"
                        onClick={() => setMobileStep('details')}
                        className={`py-2 px-2.5 rounded-lg text-xs font-semibold transition-colors ${
                          mobileStep === 'details'
                            ? 'bg-white text-blue-700 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        1. Customer Info
                      </button>
                      <button
                        type="button"
                        onClick={() => setMobileStep('payment')}
                        className={`py-2 px-2.5 rounded-lg text-xs font-semibold transition-colors ${
                          mobileStep === 'payment'
                            ? 'bg-white text-blue-700 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        2. Payment Method
                      </button>
                    </div>
                  )}

                  {isCustomerEntersMode && (
                    <div className="p-4 rounded-xl bg-blue-50/60 border border-blue-200/80 space-y-2">
                      <label htmlFor="hosted-customer-amount" className="block text-xs font-semibold text-slate-900">
                        Enter payment amount ({currency})
                      </label>
                      <div className="flex items-center">
                        <span className="px-3.5 py-2.5 min-h-[44px] text-xs font-mono font-semibold bg-white border border-r-0 border-slate-300 rounded-l-lg text-slate-700 flex items-center whitespace-nowrap shrink-0">
                          {currency} ({getCurrencySymbol(currency).trim()})
                        </span>
                        <input
                          id="hosted-customer-amount"
                          type="text"
                          inputMode="decimal"
                          value={customerAmountInput}
                          onChange={(e) => setCustomerAmountInput(e.target.value)}
                          placeholder="0.00"
                          className="w-full px-3.5 py-2.5 min-h-[44px] text-base font-mono tabular-nums border border-slate-300 rounded-r-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                      </div>
                      {(checkoutIntent?.minAmountMinor || checkoutIntent?.maxAmountMinor) && (
                        <p className="text-[11px] text-slate-600">
                          {checkoutIntent.minAmountMinor
                            ? `Min ${formatMinorUnits(checkoutIntent.minAmountMinor, currency)}`
                            : ''}
                          {checkoutIntent.minAmountMinor && checkoutIntent.maxAmountMinor ? ' · ' : ''}
                          {checkoutIntent.maxAmountMinor
                            ? `Max ${formatMinorUnits(checkoutIntent.maxAmountMinor, currency)}`
                            : ''}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Read-Only Customer & Delivery Summary (when skipCustomerForm / looma_commerce handoff) */}
                  {isSkipCustomerForm ? (
                    <div
                      data-testid="checkout-customer-readonly-summary"
                      className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                          Customer &amp; delivery details
                        </h2>
                        <span className="text-[11px] font-medium text-slate-500">Verified from order</span>
                      </div>
                      <div className="text-sm font-semibold text-slate-900">
                        {checkoutIntent?.customerName}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                        {checkoutIntent?.customerEmail && <span>{checkoutIntent.customerEmail}</span>}
                        {checkoutIntent?.customerPhone && (
                          <span className="font-mono">{checkoutIntent.customerPhone}</span>
                        )}
                      </div>
                      {formattedShippingAddress && (
                        <div className="pt-2 border-t border-slate-200/80 text-xs text-slate-600 space-y-0.5">
                          <div className="font-medium text-slate-700">Shipping address</div>
                          {checkoutIntent?.shippingAddress?.name &&
                            checkoutIntent.shippingAddress.name !== checkoutIntent.customerName && (
                              <div className="text-slate-800">{checkoutIntent.shippingAddress.name}</div>
                            )}
                          <div>{formattedShippingAddress}</div>
                          {checkoutIntent?.shippingAddress?.phone &&
                            checkoutIntent.shippingAddress.phone !== checkoutIntent.customerPhone && (
                              <div className="font-mono text-slate-500">
                                {checkoutIntent.shippingAddress.phone}
                              </div>
                            )}
                        </div>
                      )}
                      {formattedBillingAddress && formattedBillingAddress !== formattedShippingAddress && (
                        <div className="pt-2 border-t border-slate-200/80 text-xs text-slate-600 space-y-0.5">
                          <div className="font-medium text-slate-700">Billing address</div>
                          <div>{formattedBillingAddress}</div>
                        </div>
                      )}
                      {checkoutIntent?.note && (
                        <div className="pt-2 border-t border-slate-200/80 text-xs text-slate-600">
                          <span className="font-medium text-slate-700">Note:</span> {checkoutIntent.note}
                        </div>
                      )}
                    </div>
                  ) : showExternalCustomerForm ? (
                    /* External Checkout Customer Information Form (Merchant/Session-configured fields) */
                    <div
                      data-testid="checkout-external-customer-form"
                      className={`space-y-3 ${
                        activeMobileLayout === '2in1' && mobileStep === 'payment' ? 'hidden lg:block' : 'block'
                      }`}
                    >
                      <div>
                        <h2 className="text-base font-semibold text-slate-900">Customer information</h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Details requested by {recipientName} for this checkout.
                        </p>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {renderedCustomerFields.includes('FULL_NAME') && (
                          <div>
                            <label htmlFor="hosted-payer-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                              Your Full Name
                            </label>
                            <input
                              id="hosted-payer-name"
                              type="text"
                              value={payerName}
                              onChange={(e) => setPayerName(e.target.value)}
                              placeholder="Enter full name"
                              className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                            />
                          </div>
                        )}
                        {renderedCustomerFields.includes('EMAIL') && (
                          <div>
                            <label htmlFor="hosted-receipt-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                              Email Address
                            </label>
                            <input
                              id="hosted-receipt-email"
                              type="email"
                              value={receiptEmail}
                              onChange={(e) => setReceiptEmail(e.target.value)}
                              placeholder="Enter email address"
                              className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                            />
                          </div>
                        )}
                        {renderedCustomerFields.includes('PHONE') && (
                          <div>
                            <label htmlFor="hosted-customer-phone" className="block text-xs font-medium text-slate-700 mb-1.5">
                              Contact Phone Number
                            </label>
                            <input
                              id="hosted-customer-phone"
                              type="tel"
                              value={customerPhoneInput}
                              onChange={(e) => setCustomerPhoneInput(e.target.value)}
                              placeholder="Enter phone number"
                              className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                            />
                          </div>
                        )}
                        {renderedCustomerFields.includes('COMPANY_TAX_ID') && (
                          <div>
                            <label htmlFor="hosted-company-tax" className="block text-xs font-medium text-slate-700 mb-1.5">
                              Company Name &amp; Tax ID
                            </label>
                            <input
                              id="hosted-company-tax"
                              type="text"
                              value={companyTaxId}
                              onChange={(e) => setCompanyTaxId(e.target.value)}
                              placeholder="Enter company name and tax ID"
                              className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                            />
                          </div>
                        )}
                        {renderedCustomerFields.includes('DELIVERY_ADDRESS') && (
                          <div className="sm:col-span-2">
                            <label htmlFor="hosted-delivery-address" className="block text-xs font-medium text-slate-700 mb-1.5">
                              Delivery / Shipping Address
                            </label>
                            <input
                              id="hosted-delivery-address"
                              type="text"
                              value={deliveryAddress}
                              onChange={(e) => setDeliveryAddress(e.target.value)}
                              placeholder="Street address, neighborhood & city"
                              className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                            />
                          </div>
                        )}
                        {renderedCustomerFields.includes('BILLING_ADDRESS') && (
                          <div className="sm:col-span-2">
                            <label htmlFor="hosted-billing-address" className="block text-xs font-medium text-slate-700 mb-1.5">
                              Billing Address
                            </label>
                            <input
                              id="hosted-billing-address"
                              type="text"
                              value={billingAddress}
                              onChange={(e) => setBillingAddress(e.target.value)}
                              placeholder="Billing street, city & postal code"
                              className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                            />
                          </div>
                        )}
                        {renderedCustomerFields.includes('ORDER_NOTE') && (
                          <div className="sm:col-span-2">
                            <label htmlFor="hosted-order-note" className="block text-xs font-medium text-slate-700 mb-1.5">
                              Order Note / Instructions
                            </label>
                            <input
                              id="hosted-order-note"
                              type="text"
                              value={orderNote}
                              onChange={(e) => setOrderNote(e.target.value)}
                              placeholder="Add delivery instructions or order reference"
                              className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                            />
                          </div>
                        )}
                      </div>

                      {activeMobileLayout === '2in1' && (
                        <div className="lg:hidden pt-1">
                          <button
                            type="button"
                            onClick={() => setMobileStep('payment')}
                            className="w-full py-2.5 px-4 min-h-[44px] text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl transition-colors"
                          >
                            Continue to Payment Method →
                          </button>
                        </div>
                      )}
                    </div>
                  ) : null}

                  {/* Payment Method Section */}
                  <div
                    className={`space-y-4 ${
                      isSkipCustomerForm || showExternalCustomerForm ? 'pt-3 border-t border-slate-100' : ''
                    } ${
                      activeMobileLayout === '2in1' && showExternalCustomerForm && mobileStep === 'details'
                        ? 'hidden lg:block'
                        : 'block'
                    }`}
                  >
                    <div>
                      <h2 className="text-base font-semibold text-slate-900">Payment method</h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Choose how you want to pay {recipientName}.
                      </p>
                    </div>

                    {/* Segmented Method Switcher */}
                    <div className="flex flex-wrap gap-2">
                      {allowMomoTab && (
                        <button
                          type="button"
                          onClick={() => {
                            setRailTab('MOBILE_MONEY');
                            if (!allowMtn && allowTelecel) setMomoNetwork('TELECEL_CASH_GH');
                            if (allowMtn && !allowTelecel) setMomoNetwork('MTN_MOMO_GH');
                          }}
                          className={`flex-1 min-w-[115px] px-3 py-2.5 min-h-[46px] rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                            railTab === 'MOBILE_MONEY'
                              ? 'bg-blue-50 border-blue-600 text-blue-700'
                              : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          <Smartphone className="w-4 h-4 shrink-0" />
                          <span>Mobile Money</span>
                        </button>
                      )}
                      {allowCardTab && (
                        <button
                          type="button"
                          onClick={() => setRailTab('CARD')}
                          className={`flex-1 min-w-[115px] px-3 py-2.5 min-h-[46px] rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                            railTab === 'CARD'
                              ? 'bg-blue-50 border-blue-600 text-blue-700'
                              : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          <CreditCard className="w-4 h-4 shrink-0" />
                          <span>Card</span>
                        </button>
                      )}
                      {allowWalletTab && (
                        <button
                          type="button"
                          onClick={() => setRailTab('LOOMA_WALLET')}
                          className={`flex-1 min-w-[115px] px-3 py-2.5 min-h-[46px] rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                            railTab === 'LOOMA_WALLET'
                              ? 'bg-blue-50 border-blue-600 text-blue-700'
                              : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          <Wallet className="w-4 h-4 shrink-0" />
                          <span>Looma Wallet</span>
                        </button>
                      )}
                    </div>

                    {/* Method-Specific Inputs */}
                    {railTab === 'MOBILE_MONEY' && allowMomoTab && (
                      <div className="space-y-2">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label htmlFor="hosted-momo-network" className="block text-xs font-medium text-slate-700 mb-1.5">
                              Network
                            </label>
                            <select
                              id="hosted-momo-network"
                              value={momoNetwork}
                              onChange={(e) => setMomoNetwork(e.target.value as 'MTN_MOMO_GH' | 'TELECEL_CASH_GH')}
                              className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                            >
                              {allowMtn && <option value="MTN_MOMO_GH">MTN Mobile Money</option>}
                              {allowTelecel && <option value="TELECEL_CASH_GH">Telecel Cash</option>}
                            </select>
                          </div>
                          <div>
                            <label htmlFor="hosted-momo-phone" className="block text-xs font-medium text-slate-700 mb-1.5">
                              Mobile Number
                            </label>
                            <input
                              id="hosted-momo-phone"
                              type="tel"
                              value={momoPhone}
                              onChange={(e) => setMomoPhone(e.target.value)}
                              placeholder="Enter mobile money number"
                              className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                            />
                          </div>
                        </div>
                        {(momoResolution || momoResolveError) && (
                          <div
                            data-testid="hosted-momo-resolve-hint"
                            className={`text-xs ${
                              momoResolveError
                                ? 'text-amber-700'
                                : momoResolution?.confidence === 'prefix_match'
                                ? 'text-emerald-700'
                                : 'text-slate-500'
                            }`}
                          >
                            {momoResolveError ? (
                              momoResolveError
                            ) : momoResolution?.confidence === 'prefix_match' &&
                              momoResolution.matches.length > 0 ? (
                              <>
                                Detected: <strong>{momoResolution.matches.map((m) => m.name).join(' / ')}</strong> ·{' '}
                                {momoResolution.country_name} ({momoResolution.calling_code}, prefix{' '}
                                {momoResolution.matched_prefix})
                                {!mapDirectoryProviderToCheckoutRail(momoResolution.matches[0].id, supportedRails) &&
                                  ' — select a supported checkout network above'}
                              </>
                            ) : momoResolution ? (
                              `Verified country format: ${momoResolution.country_name} (${momoResolution.normalized_phone})`
                            ) : null}
                          </div>
                        )}
                      </div>
                    )}

                    {railTab === 'CARD' && (
                      <div className="space-y-3" data-testid="hosted-card-fields">
                        <div>
                          <label htmlFor="hosted-card-number" className="block text-xs font-medium text-slate-700 mb-1.5">
                            Card Number
                          </label>
                          <input
                            id="hosted-card-number"
                            data-testid="hosted-card-number"
                            type="text"
                            inputMode="numeric"
                            autoComplete="cc-number"
                            value={cardDisplayNumber}
                            onChange={(e) => setCardDisplayNumber(formatCardNumberInput(e.target.value))}
                            placeholder="1234 5678 9012 3456"
                            className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label htmlFor="hosted-card-exp" className="block text-xs font-medium text-slate-700 mb-1.5">
                              Expiration Date
                            </label>
                            <input
                              id="hosted-card-exp"
                              data-testid="hosted-card-exp"
                              type="text"
                              inputMode="numeric"
                              autoComplete="cc-exp"
                              maxLength={7}
                              value={cardExpiry}
                              onChange={(e) => setCardExpiry(formatCardExpiryInput(e.target.value))}
                              placeholder="MM/YY"
                              className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                            />
                          </div>
                          <div>
                            <label htmlFor="hosted-card-cvc" className="block text-xs font-medium text-slate-700 mb-1.5">
                              CVC / CVV
                            </label>
                            <input
                              id="hosted-card-cvc"
                              data-testid="hosted-card-cvc"
                              type="text"
                              inputMode="numeric"
                              autoComplete="cc-csc"
                              maxLength={4}
                              value={cardCvc}
                              onChange={(e) => setCardCvc(formatCardCvcInput(e.target.value))}
                              placeholder="123"
                              className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                            />
                          </div>
                        </div>
                        <p className="text-xs text-slate-500">
                          Cards are verified via 3-D Secure tokenization. Your CVC is used only for one-time authorization and never stored.
                        </p>
                      </div>
                    )}

                    {railTab === 'LOOMA_WALLET' && (
                      <div className="space-y-1.5">
                        <label htmlFor="hosted-wallet-handle" className="block text-xs font-medium text-slate-700">
                          Looma Email or Phone
                        </label>
                        <input
                          id="hosted-wallet-handle"
                          type="text"
                          value={walletHandle}
                          onChange={(e) => setWalletHandle(e.target.value)}
                          placeholder="Enter your registered Looma email or phone"
                          className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                        <p className="text-[11px] text-slate-500">
                          Requires an existing signed-in Looma Pay account in {currency}. Non-Looma users should pay via Mobile Money or Card.
                        </p>
                      </div>
                    )}

                    {formError && (
                      <div
                        role="alert"
                        className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-800 flex items-center gap-2"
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
                        ? 'Processing payment...'
                        : isCustomerEntersMode
                        ? parsedCustomerFormatted
                          ? `Pay ${parsedCustomerFormatted}`
                          : `Enter amount to pay`
                        : `Pay ${formattedAmount}`}
                    </button>

                    <div className="text-xs text-slate-500 text-center space-y-1.5">
                      <p className="inline-flex items-center justify-center gap-1.5 flex-wrap">
                        <span>Instant settlement to {recipientName}</span>
                        {checkoutIntent?.showPoweredBy !== false && (
                          <>
                            <span>· Powered by</span>
                            <LoomaBrandMark
                              label={checkoutIntent?.poweredByLabel || 'Looma Pay'}
                              size="xs"
                              showWordmark
                            />
                          </>
                        )}
                      </p>
                      {safeCancelUrl && (
                        <p>
                          <a
                            href={safeCancelUrl}
                            className="font-medium text-slate-600 hover:text-slate-900 underline underline-offset-2"
                          >
                            Cancel and return to {recipientName}
                          </a>
                        </p>
                      )}
                    </div>
                  </div>
                </form>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
};

export default HostedCheckoutPage;
