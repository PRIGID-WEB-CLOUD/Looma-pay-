import React, { useEffect, useState } from 'react';
import { PlatformSnapshot } from '../types';
import { apiFetch, readApiJson } from '../utils/api';
import { buildAppDomainUrl, extractAppPayPath, formatDisplayDomainUrl } from '../utils/url';
import { detectPreviewDevice } from '../utils/devicePreview';
import {
  countOpenAwaitingCheckouts,
  getCollectionDisplayStatus,
  isCollectedReusableCheckout,
  matchesCollectionFilter,
} from '../utils/collectionStatus';
import { QrCodeSvg } from './QrCodeSvg';
import {
  CheckoutBrandBadge,
  CHECKOUT_ICON_OPTIONS,
  CHECKOUT_ACCENT_OPTIONS,
  renderCheckoutIconGlyph,
} from './CheckoutBrandBadge';
import {
  CheckCircle2,
  AlertCircle,
  Lock,
  Download,
  QrCode,
  UserPlus,
  Copy,
  ArrowUpRight,
  ShoppingBag,
  BarChart3,
  Plug,
  Pencil,
  Trash2,
  Pause,
  Play,
  Check,
  X,
  ExternalLink,
  Code2,
  ChevronRight,
  Monitor,
  Smartphone,
  Wallet,
  ShieldCheck,
  Palette,
  Phone,
  Mail,
  Upload,
  Building2,
} from 'lucide-react';
import { BusinessApiKeysView } from './BusinessApiKeysView';
import { BusinessSubscriptionsView } from './BusinessSubscriptionsView';
import { BusinessCheckoutIntegrationView } from './BusinessCheckoutIntegrationView';
import {
  getProvidersForType,
  findPaymentProvider,
  extractLast4Digits,
  formatMaskedPaymentIdentifier,
} from '../core/paymentProviders';
import {
  BusinessSettlementMethodType,
  filterBusinessSettlementMethods,
} from '../utils/businessSettlementMethods';
import { CurrencyCode, isSupportedCurrency } from '../core/money';
import {
  BUSINESS_ANNUAL_REVENUE_OPTIONS,
  BUSINESS_EMPLOYEE_COUNT_OPTIONS,
  BUSINESS_INDUSTRY_OPTIONS,
  BUSINESS_SOCIAL_PLATFORMS,
  BusinessSocialLink,
  BusinessSocialPlatform,
} from '../core/businessOnboarding';
import {
  buildBusinessPayoutPayloadDetails,
  ConnectBankRecord,
  ConnectCountrySummary,
  ConnectMobileMoneyProvider,
  ConnectPhoneResolution,
  GLOBAL_BANK_REGION_OPTIONS,
  isGlobalBankRegion,
  resolveInitialBusinessPayoutCountry,
  resolveInitialSettlementRegion,
  resolveSettlementCurrencyForDirectoryCountry,
} from '../utils/connectDirectoryClient';

interface BusinessWorkspaceProps {
  snapshot: PlatformSnapshot;
  subRoute: string;
  onNavigate: (path: string) => void;
  onRefreshSnapshot: (snap: PlatformSnapshot) => void;
  onSwitchUser?: (userId: string) => void;
}

function formatRoleBadge(role: string): string {
  switch (role) {
    case 'OWNER':
      return 'Owner';
    case 'ADMIN':
      return 'Admin';
    case 'FINANCE_STAFF':
      return 'Finance';
    case 'VIEWER':
      return 'Viewer';
    default:
      return role;
  }
}

function formatStatus(status: string): string {
  switch (status) {
    case 'SUCCEEDED':
      return 'Paid';
    case 'REQUIRES_ACTION':
      return 'Awaiting Payment';
    case 'EXPIRED':
      return 'Expired';
    case 'CANCELLED':
      return 'Cancelled';
    case 'FAILED':
      return 'Declined';
    case 'PENDING_APPROVAL':
      return 'Needs Approval';
    case 'APPROVED':
      return 'Approved';
    case 'REJECTED':
      return 'Rejected';
    case 'REFUNDED':
    case 'REVERSED':
      return 'Refunded';
    case 'ACTIVE':
      return 'Connected';
    case 'DISABLED':
      return 'Paused';
    default:
      return status.replace(/_/g, ' ');
  }
}

export const BusinessWorkspace: React.FC<BusinessWorkspaceProps> = ({
  snapshot,
  subRoute,
  onNavigate,
  onRefreshSnapshot,
  onSwitchUser,
}) => {
  const business = snapshot.businesses[0];
  const businessAccounts = snapshot.accounts.filter((a) => a.ownerType === 'BUSINESS');
  const primaryMerchantAcc = businessAccounts[0];
  const role = snapshot.activeBusinessRole;
  const perms = snapshot.activePermissions;

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Checkout confirmation & collections filter state
  const [checkoutMethod] = useState<'MTN_MOMO_GH' | 'TELECEL_CASH_GH' | 'CARD_3DS' | 'LOOMA_WALLET'>('MTN_MOMO_GH');
  const [payerWalletNumber] = useState('');
  const [collectionFilter, setCollectionFilter] = useState<'ALL' | 'REQUIRES_ACTION' | 'SUCCEEDED' | 'FAILED'>('ALL');
  const [editingIntentId, setEditingIntentId] = useState<string | null>(null);
  const [editIntentDesc, setEditIntentDesc] = useState('');
  const [editIntentCustomer, setEditIntentCustomer] = useState('');

  // Settlement Methods state (Bank Accounts & Mobile Money only)
  const [pmType, setPmType] = useState<BusinessSettlementMethodType>('BANK_ACCOUNT');
  const [pmRegion, setPmRegion] = useState<string>(() =>
    resolveInitialSettlementRegion(business?.countryCode)
  );
  const [pmProviderId, setPmProviderId] = useState<string>('bank_ecobank_gh');
  const [pmCustomProvider, setPmCustomProvider] = useState<string>('');
  const [pmHolderName, setPmHolderName] = useState<string>(business?.displayName || '');
  const [pmAccountOrCardInput, setPmAccountOrCardInput] = useState<string>('');
  const [pmRoutingOrCode, setPmRoutingOrCode] = useState<string>('');
  const [pmBankAccountKind, setPmBankAccountKind] = useState<'Checking' | 'Savings'>('Checking');
  const [pmLabel, setPmLabel] = useState<string>('');
  const [pmCurrency, setPmCurrency] = useState<CurrencyCode>(() =>
    resolveSettlementCurrencyForDirectoryCountry(business?.defaultCurrency, 'GHS')
  );
  const [editingPmId, setEditingPmId] = useState<string | null>(null);
  const [editPmLabel, setEditPmLabel] = useState<string>('');
  const [editPmProvider, setEditPmProvider] = useState<string>('');

  // Dynamic Connect Directory state (54 African countries + banks + mobile money)
  const [connectCountries, setConnectCountries] = useState<ConnectCountrySummary[]>([]);
  const [connectCountriesLoading, setConnectCountriesLoading] = useState<boolean>(false);
  const [connectCountriesError, setConnectCountriesError] = useState<string | null>(null);
  const [connectBanks, setConnectBanks] = useState<ConnectBankRecord[]>([]);
  const [connectMomoProviders, setConnectMomoProviders] = useState<ConnectMobileMoneyProvider[]>([]);
  const [connectProvidersLoading, setConnectProvidersLoading] = useState<boolean>(false);
  const [connectProvidersError, setConnectProvidersError] = useState<string | null>(null);
  const [connectPhoneResolution, setConnectPhoneResolution] = useState<ConnectPhoneResolution | null>(null);

  useEffect(() => {
    setPmHolderName((prev) => (prev.trim() ? prev : business?.displayName || ''));
  }, [business?.displayName]);

  useEffect(() => {
    if (
      (subRoute !== '/business/payment-methods' && subRoute !== '/business/payouts') ||
      connectCountries.length > 0
    ) {
      return;
    }
    let cancelled = false;
    setConnectCountriesLoading(true);
    setConnectCountriesError(null);
    fetch('/v1/connect/directory/countries')
      .then(async (res) => {
        const data = await readApiJson(res);
        if (!res.ok) throw new Error(data.error || 'Unable to load country directory.');
        if (!cancelled && Array.isArray(data.countries)) {
          setConnectCountries(data.countries);
        }
      })
      .catch((err: any) => {
        if (!cancelled) {
          setConnectCountriesError(err?.message || 'Unable to load country directory.');
        }
      })
      .finally(() => {
        if (!cancelled) setConnectCountriesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [subRoute, connectCountries.length]);

  useEffect(() => {
    if (subRoute !== '/business/payment-methods' || isGlobalBankRegion(pmRegion)) {
      setConnectBanks([]);
      setConnectMomoProviders([]);
      setConnectProvidersError(null);
      return;
    }

    let cancelled = false;
    setConnectProvidersLoading(true);
    setConnectProvidersError(null);

    const endpoint =
      pmType === 'BANK_ACCOUNT'
        ? `/v1/connect/directory/countries/${encodeURIComponent(pmRegion)}/banks`
        : `/v1/connect/directory/countries/${encodeURIComponent(pmRegion)}/mobile-money`;

    fetch(endpoint)
      .then(async (res) => {
        const data = await readApiJson(res);
        if (!res.ok) throw new Error(data.error || 'Unable to load directory providers.');
        if (cancelled) return;
        if (pmType === 'BANK_ACCOUNT') {
          const banks: ConnectBankRecord[] = Array.isArray(data.banks) ? data.banks : [];
          setConnectBanks(banks);
          setConnectMomoProviders([]);
          setPmProviderId((prev) =>
            banks.some((b) => b.slug === prev) || prev === 'bank_custom'
              ? prev
              : banks[0]?.slug || 'bank_custom'
          );
        } else {
          const providers: ConnectMobileMoneyProvider[] = Array.isArray(data.providers)
            ? data.providers
            : [];
          setConnectMomoProviders(providers);
          setConnectBanks([]);
          setPmProviderId((prev) =>
            providers.some((p) => p.id === prev) ? prev : providers[0]?.id || ''
          );
        }
      })
      .catch((err: any) => {
        if (!cancelled) {
          setConnectBanks([]);
          setConnectMomoProviders([]);
          setConnectProvidersError(err?.message || 'Unable to load directory providers.');
        }
      })
      .finally(() => {
        if (!cancelled) setConnectProvidersLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [subRoute, pmRegion, pmType]);

  useEffect(() => {
    if (
      subRoute !== '/business/payment-methods' ||
      pmType !== 'MOBILE_MONEY' ||
      isGlobalBankRegion(pmRegion)
    ) {
      setConnectPhoneResolution(null);
      return;
    }

    const digits = pmAccountOrCardInput.replace(/[^0-9]/g, '');
    if (digits.length < 4) {
      setConnectPhoneResolution(null);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      const qs = new URLSearchParams({
        phone: pmAccountOrCardInput.trim(),
        country: pmRegion,
      });
      fetch(`/v1/connect/directory/mobile-money/resolve?${qs.toString()}`)
        .then(async (res) => {
          const data = await readApiJson(res);
          if (!res.ok || cancelled) {
            if (!cancelled) setConnectPhoneResolution(null);
            return;
          }
          setConnectPhoneResolution(data);
        })
        .catch(() => {
          if (!cancelled) setConnectPhoneResolution(null);
        });
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [subRoute, pmType, pmRegion, pmAccountOrCardInput]);

  const settlementPaymentMethods = filterBusinessSettlementMethods(snapshot.paymentMethods);
  const isGlobalRegion = isGlobalBankRegion(pmRegion);
  const selectedGlobalOption = GLOBAL_BANK_REGION_OPTIONS.find((g) => g.id === pmRegion);
  const selectedConnectCountry = !isGlobalRegion
    ? connectCountries.find((c) => c.code === pmRegion) || null
    : null;

  const globalRailProviders = getProvidersForType('BANK_ACCOUNT').filter((p) =>
    selectedGlobalOption ? p.bankRail === selectedGlobalOption.bankRail : true
  );
  const selectedGlobalProvider =
    findPaymentProvider(pmProviderId, pmType) || globalRailProviders[0] || getProvidersForType(pmType)[0];

  const selectedDirectoryBank =
    !isGlobalRegion && pmType === 'BANK_ACCOUNT'
      ? connectBanks.find((b) => b.slug === pmProviderId) || null
      : null;
  const selectedDirectoryMomo =
    !isGlobalRegion && pmType === 'MOBILE_MONEY'
      ? connectMomoProviders.find((p) => p.id === pmProviderId) || null
      : null;

  const isUsingCustomBank =
    pmType === 'BANK_ACCOUNT' &&
    (pmProviderId === 'bank_custom' || (isGlobalRegion && selectedGlobalProvider?.id === 'bank_custom'));

  const effectivePmProviderId = isGlobalRegion
    ? selectedGlobalProvider.id
    : pmType === 'BANK_ACCOUNT'
    ? isUsingCustomBank
      ? 'bank_custom'
      : selectedDirectoryBank?.slug || pmProviderId || 'bank_custom'
    : selectedDirectoryMomo?.id || pmProviderId;

  const effectivePmProviderName = isUsingCustomBank
    ? pmCustomProvider.trim() || 'Other Bank'
    : isGlobalRegion
    ? selectedGlobalProvider.name
    : pmType === 'BANK_ACCOUNT'
    ? selectedDirectoryBank?.name || 'Selected Bank'
    : selectedDirectoryMomo?.name || 'Mobile Money';

  const effectiveDialPrefix =
    pmType === 'MOBILE_MONEY'
      ? selectedConnectCountry?.calling_code ||
        selectedGlobalProvider?.dialPrefix ||
        '+233'
      : undefined;

  const effectiveDefaultNickname = isGlobalRegion
    ? selectedGlobalProvider.defaultNickname
    : pmType === 'BANK_ACCOUNT'
    ? isUsingCustomBank
      ? 'Linked Bank Account'
      : `${selectedDirectoryBank?.short_name || effectivePmProviderName} Settlement`
    : `${selectedDirectoryMomo?.name || effectivePmProviderName} Wallet`;

  const supportedSettlementCurrencies: CurrencyCode[] = isGlobalRegion
    ? selectedGlobalProvider.supportedCurrencies
    : ['GHS', 'USD', 'EUR', 'GBP', 'NGN', 'KES'];

  const previewLast4 = extractLast4Digits(pmAccountOrCardInput) || '0000';
  const previewMaskedIdentifier = formatMaskedPaymentIdentifier({
    methodType: pmType,
    provider: effectivePmProviderName,
    providerId: effectivePmProviderId,
    identifierLast4: previewLast4,
    currency: pmCurrency,
    dialPrefix: effectiveDialPrefix,
    bankRail:
      pmType === 'BANK_ACCOUNT'
        ? isGlobalRegion
          ? selectedGlobalProvider.bankRail
          : pmRegion
        : undefined,
  });

  function handleSelectPmType(nextType: BusinessSettlementMethodType) {
    setPmType(nextType);
    setPmCustomProvider('');
    setPmAccountOrCardInput('');
    setPmRoutingOrCode('');
    setPmLabel('');
    setConnectPhoneResolution(null);
    setFeedback(null);

    if (nextType === 'MOBILE_MONEY' && isGlobalBankRegion(pmRegion)) {
      const fallbackAfricanCountry =
        connectCountries.find((c) => c.code === (business?.countryCode || '').toUpperCase())?.code ||
        connectCountries.find((c) => c.mobile_money_available)?.code ||
        'GH';
      setPmRegion(fallbackAfricanCountry);
      const matched = connectCountries.find((c) => c.code === fallbackAfricanCountry);
      setPmCurrency(
        resolveSettlementCurrencyForDirectoryCountry(
          matched?.currency,
          isSupportedCurrency(business?.defaultCurrency || '') ? (business?.defaultCurrency as CurrencyCode) : 'GHS'
        )
      );
      return;
    }

    if (isGlobalBankRegion(pmRegion)) {
      const targetRail = GLOBAL_BANK_REGION_OPTIONS.find((g) => g.id === pmRegion)?.bankRail;
      const first =
        getProvidersForType(nextType).find((p) => !targetRail || p.bankRail === targetRail) ||
        getProvidersForType(nextType)[0];
      if (first) {
        setPmProviderId(first.id);
        setPmCurrency(first.defaultCurrency);
      }
    }
  }

  function handleSelectPmRegion(nextRegion: string) {
    setPmRegion(nextRegion);
    setPmCustomProvider('');
    setPmAccountOrCardInput('');
    setPmRoutingOrCode('');
    setPmLabel('');
    setConnectPhoneResolution(null);
    setFeedback(null);

    if (isGlobalBankRegion(nextRegion)) {
      if (pmType !== 'BANK_ACCOUNT') {
        setPmType('BANK_ACCOUNT');
      }
      const targetRail = GLOBAL_BANK_REGION_OPTIONS.find((g) => g.id === nextRegion)?.bankRail;
      const first = getProvidersForType('BANK_ACCOUNT').find((p) => p.bankRail === targetRail);
      if (first) {
        setPmProviderId(first.id);
        setPmCurrency(first.defaultCurrency);
      }
    } else {
      const matchedCountry = connectCountries.find((c) => c.code === nextRegion);
      const fallbackCurr = isSupportedCurrency(business?.defaultCurrency || '')
        ? (business?.defaultCurrency as CurrencyCode)
        : 'USD';
      setPmCurrency(resolveSettlementCurrencyForDirectoryCountry(matchedCountry?.currency, fallbackCurr));
      setPmProviderId('');
    }
  }

  function handleSelectPmProvider(nextProviderId: string) {
    setPmProviderId(nextProviderId);
    if (isGlobalRegion) {
      const nextProvider = findPaymentProvider(nextProviderId, pmType);
      if (nextProvider) {
        setPmCurrency(nextProvider.defaultCurrency);
      }
    }
    setPmCustomProvider('');
    setPmAccountOrCardInput('');
    setPmRoutingOrCode('');
    setPmLabel('');
    setConnectPhoneResolution(null);
    setFeedback(null);
  }

  async function handleAddPaymentMethod(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);

    if (isUsingCustomBank && pmCustomProvider.trim().length < 2) {
      setFeedback({ type: 'error', message: 'Enter your bank name.' });
      return;
    }
    if (!isGlobalRegion && pmType === 'MOBILE_MONEY' && !selectedDirectoryMomo) {
      setFeedback({ type: 'error', message: 'Select a mobile money provider for this country.' });
      return;
    }
    if (!pmHolderName.trim()) {
      setFeedback({ type: 'error', message: 'Enter the account holder name.' });
      return;
    }
    if (isGlobalRegion && pmType === 'BANK_ACCOUNT' && selectedGlobalProvider.codeRequired) {
      const codeDigits = pmRoutingOrCode.replace(/\D/g, '');
      if (selectedGlobalProvider.bankRail === 'US_ACH' && codeDigits.length !== 9) {
        setFeedback({ type: 'error', message: 'Enter a valid 9-digit US ABA routing number.' });
        return;
      }
      if (selectedGlobalProvider.bankRail === 'UK_FPS' && codeDigits.length !== 6) {
        setFeedback({ type: 'error', message: 'Enter a valid 6-digit UK sort code.' });
        return;
      }
    }
    const cleanLast4 = extractLast4Digits(pmAccountOrCardInput);
    if (cleanLast4.length < 4) {
      setFeedback({ type: 'error', message: 'Enter a valid bank account or mobile money number (at least 4 digits).' });
      return;
    }

    const fallbackLabel =
      pmType === 'BANK_ACCOUNT' && isGlobalRegion && selectedGlobalProvider.bankRail === 'US_ACH'
        ? `${effectivePmProviderName.replace(/\s*\(ACH\)$/i, '')} ${pmBankAccountKind}`
        : isUsingCustomBank
        ? `${effectivePmProviderName} Account`
        : effectiveDefaultNickname;
    const effectiveLabel = pmLabel.trim() || fallbackLabel;

    setSubmitting(true);
    try {
      const res = await apiFetch('/v1/payment-methods', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          methodType: pmType,
          provider: effectivePmProviderName,
          providerId: effectivePmProviderId,
          label: effectiveLabel,
          identifierLast4: cleanLast4,
          currency: pmCurrency,
          dialPrefix: effectiveDialPrefix,
          bankRail:
            pmType === 'BANK_ACCOUNT'
              ? isGlobalRegion
                ? selectedGlobalProvider.bankRail
                : pmRegion
              : undefined,
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Could not link settlement method.');
      onRefreshSnapshot(data.snapshot);
      setPmLabel('');
      setPmAccountOrCardInput('');
      setPmRoutingOrCode('');
      setPmCustomProvider('');
      setConnectPhoneResolution(null);
      setFeedback({
        type: 'success',
        message: `Added ${data.method.label} (${data.method.maskedIdentifier}).`,
      });
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUpdatePaymentMethod(id: string) {
    setFeedback(null);
    if (!editPmLabel.trim() || !editPmProvider.trim()) {
      setFeedback({ type: 'error', message: 'Nickname and provider are required.' });
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch(`/v1/payment-methods/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label: editPmLabel.trim(), provider: editPmProvider.trim() }),
      });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Could not update payment method.');
      onRefreshSnapshot(data.snapshot);
      setEditingPmId(null);
      setFeedback({ type: 'success', message: `Updated ${data.method.label}.` });
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSetDefaultMethod(id: string) {
    const res = await apiFetch(`/v1/payment-methods/${id}/default`, { method: 'POST' });
    const data = await readApiJson(res);
    if (res.ok) {
      onRefreshSnapshot(data.snapshot);
      setFeedback({ type: 'success', message: 'Default settlement destination updated.' });
    }
  }

  async function handleDeleteMethod(id: string) {
    const res = await apiFetch(`/v1/payment-methods/${id}`, { method: 'DELETE' });
    const data = await readApiJson(res);
    if (res.ok) {
      onRefreshSnapshot(data.snapshot);
      setConfirmDeleteId(null);
      setFeedback({ type: 'success', message: 'Settlement destination removed.' });
    }
  }

  // New Business Account & Account CRUD state
  const [newBizAccLabel, setNewBizAccLabel] = useState('');
  const [newBizAccCurrency, setNewBizAccCurrency] = useState<'GHS' | 'USD' | 'EUR' | 'GBP'>('EUR');
  const [editingAccountId, setEditingAccountId] = useState<string | null>(null);
  const [editAccountLabel, setEditAccountLabel] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Payment Links state, live preview & edit state
  const [bizLinkTitle, setBizLinkTitle] = useState('');
  const [bizLinkAmount, setBizLinkAmount] = useState('');
  const [bizLinkDesc, setBizLinkDesc] = useState('');
  const [bizLinkCustomBrand, setBizLinkCustomBrand] = useState('');
  const [selectedBizLinkId, setSelectedBizLinkId] = useState<string | null>(null);
  const [bizLinkPreviewSource, setBizLinkPreviewSource] = useState<'saved' | 'draft'>('saved');
  const [paymentLinkPreviewDevice, setPaymentLinkPreviewDevice] = useState<'desktop' | 'mobile'>(() =>
    detectPreviewDevice()
  );
  const [paymentLinkPreviewRail, setPaymentLinkPreviewRail] = useState<'MOMO' | 'CARD' | 'LOOMA'>('MOMO');
  const [showLinkBranding, setShowLinkBranding] = useState<boolean>(false);
  const [copiedLinkId, setCopiedLinkId] = useState<string | null>(null);
  const [expandedQrLinkId, setExpandedQrLinkId] = useState<string | null>(null);
  const [editingLinkId, setEditingLinkId] = useState<string | null>(null);
  const [editLinkTitle, setEditLinkTitle] = useState('');
  const [editLinkDesc, setEditLinkDesc] = useState('');
  const [editLinkAmount, setEditLinkAmount] = useState('');
  const [editLinkCustomBrand, setEditLinkCustomBrand] = useState('');

  // Payout state (Connect Bank Account & Mobile Money discovery)
  const [payoutSourceAccountId, setPayoutSourceAccountId] = useState(primaryMerchantAcc?.id || '');
  const [payoutDestType, setPayoutDestType] = useState<'BANK_ACCOUNT' | 'MOBILE_MONEY'>('BANK_ACCOUNT');
  const [payoutCountryCode, setPayoutCountryCode] = useState<string>('');
  const [payoutBanks, setPayoutBanks] = useState<ConnectBankRecord[]>([]);
  const [payoutBankSlug, setPayoutBankSlug] = useState<string>('');
  const [payoutMomoProviders, setPayoutMomoProviders] = useState<ConnectMobileMoneyProvider[]>([]);
  const [payoutMomoProviderId, setPayoutMomoProviderId] = useState<string>('');
  const [payoutProvidersLoading, setPayoutProvidersLoading] = useState<boolean>(false);
  const [payoutProvidersError, setPayoutProvidersError] = useState<string | null>(null);
  const [payoutBankCode, setPayoutBankCode] = useState<string>('');
  const [payoutMomoResolution, setPayoutMomoResolution] = useState<ConnectPhoneResolution | null>(null);
  const [payoutMomoResolveError, setPayoutMomoResolveError] = useState<string | null>(null);
  const [payoutAmount, setPayoutAmount] = useState('');
  const [payoutDestName, setPayoutDestName] = useState(business?.displayName || '');
  const [payoutProvider, setPayoutProvider] = useState('');
  const [payoutMaskedAcc, setPayoutMaskedAcc] = useState('');

  useEffect(() => {
    if (
      businessAccounts.length > 0 &&
      !businessAccounts.some((acc) => acc.id === payoutSourceAccountId)
    ) {
      setPayoutSourceAccountId(businessAccounts[0].id);
    }
  }, [businessAccounts, payoutSourceAccountId]);

  const activePayoutSourceAccount =
    businessAccounts.find((acc) => acc.id === payoutSourceAccountId) || primaryMerchantAcc;

  useEffect(() => {
    if (subRoute !== '/business/payouts' || connectCountries.length === 0) return;
    if (
      payoutDestType === 'MOBILE_MONEY' &&
      (!payoutCountryCode ||
        payoutCountryCode === 'INTL' ||
        !connectCountries.some((c) => c.code === payoutCountryCode && c.mobile_money_available))
    ) {
      const next = resolveInitialBusinessPayoutCountry(
        connectCountries,
        'MOBILE_MONEY',
        business?.countryCode,
        activePayoutSourceAccount?.currency
      );
      if (next) setPayoutCountryCode(next);
      return;
    }
    if (
      payoutDestType === 'BANK_ACCOUNT' &&
      (!payoutCountryCode ||
        (payoutCountryCode !== 'INTL' &&
          !connectCountries.some((c) => c.code === payoutCountryCode && c.banks_available)))
    ) {
      const next = resolveInitialBusinessPayoutCountry(
        connectCountries,
        'BANK_ACCOUNT',
        business?.countryCode,
        activePayoutSourceAccount?.currency
      );
      if (next) setPayoutCountryCode(next);
    }
  }, [
    subRoute,
    connectCountries,
    payoutDestType,
    payoutCountryCode,
    business?.countryCode,
    activePayoutSourceAccount?.currency,
  ]);

  useEffect(() => {
    if (subRoute !== '/business/payouts' || !payoutCountryCode || payoutCountryCode === 'INTL') {
      setPayoutBanks([]);
      setPayoutMomoProviders([]);
      setPayoutProvidersError(null);
      if (payoutCountryCode === 'INTL') {
        setPayoutBankSlug('INTL');
      }
      return;
    }

    let cancelled = false;
    setPayoutProvidersLoading(true);
    setPayoutProvidersError(null);

    const endpoint =
      payoutDestType === 'BANK_ACCOUNT'
        ? `/v1/connect/directory/countries/${encodeURIComponent(payoutCountryCode)}/banks`
        : `/v1/connect/directory/countries/${encodeURIComponent(payoutCountryCode)}/mobile-money`;

    fetch(endpoint)
      .then(async (res) => {
        const data = await readApiJson(res);
        if (!res.ok) throw new Error(data.error || 'Unable to load payout directory providers.');
        if (cancelled) return;
        if (payoutDestType === 'BANK_ACCOUNT') {
          const banks: ConnectBankRecord[] = Array.isArray(data.banks) ? data.banks : [];
          setPayoutBanks(banks);
          setPayoutMomoProviders([]);
          if (banks.length > 0) {
            const firstBank = banks[0];
            setPayoutBankSlug(firstBank.slug);
            setPayoutProvider(firstBank.name);
            setPayoutBankCode(firstBank.code || '');
          } else {
            setPayoutBankSlug('OTHER');
            setPayoutProvider('');
            setPayoutBankCode('');
          }
        } else {
          const providers: ConnectMobileMoneyProvider[] = Array.isArray(data.providers)
            ? data.providers
            : [];
          setPayoutMomoProviders(providers);
          setPayoutBanks([]);
          if (providers.length > 0) {
            setPayoutMomoProviderId(providers[0].id);
            setPayoutProvider(providers[0].name);
          } else {
            setPayoutMomoProviderId('');
            setPayoutProvider('');
          }
        }
      })
      .catch((err: any) => {
        if (!cancelled) {
          setPayoutBanks([]);
          setPayoutMomoProviders([]);
          setPayoutProvidersError(err?.message || 'Unable to load payout directory providers.');
        }
      })
      .finally(() => {
        if (!cancelled) setPayoutProvidersLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [subRoute, payoutCountryCode, payoutDestType]);

  useEffect(() => {
    if (
      subRoute !== '/business/payouts' ||
      payoutDestType !== 'MOBILE_MONEY' ||
      !payoutCountryCode ||
      payoutCountryCode === 'INTL'
    ) {
      setPayoutMomoResolution(null);
      setPayoutMomoResolveError(null);
      return;
    }

    const digits = payoutMaskedAcc.replace(/[^0-9]/g, '');
    if (digits.length < 4) {
      setPayoutMomoResolution(null);
      setPayoutMomoResolveError(null);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      const qs = new URLSearchParams({
        phone: payoutMaskedAcc.trim(),
        country: payoutCountryCode,
      });
      fetch(`/v1/connect/directory/mobile-money/resolve?${qs.toString()}`)
        .then(async (res) => {
          const data = await readApiJson(res);
          if (cancelled) return;
          if (!res.ok) {
            setPayoutMomoResolution(null);
            setPayoutMomoResolveError(data.error || 'Number does not match selected country.');
            return;
          }
          setPayoutMomoResolveError(null);
          setPayoutMomoResolution(data);
          if (data.confidence === 'prefix_match' && Array.isArray(data.matches) && data.matches.length > 0) {
            setPayoutMomoProviderId(data.matches[0].id);
            setPayoutProvider(data.matches[0].name);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setPayoutMomoResolution(null);
            setPayoutMomoResolveError(null);
          }
        });
    }, 240);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [subRoute, payoutDestType, payoutCountryCode, payoutMaskedAcc]);

  const payoutSelectedCountry =
    payoutCountryCode && payoutCountryCode !== 'INTL'
      ? connectCountries.find((c) => c.code === payoutCountryCode) || null
      : null;
  const payoutSelectedBank =
    payoutDestType === 'BANK_ACCOUNT' && payoutBankSlug !== 'OTHER' && payoutBankSlug !== 'INTL'
      ? payoutBanks.find((b) => b.slug === payoutBankSlug) || null
      : null;
  const payoutSelectedMomo =
    payoutDestType === 'MOBILE_MONEY'
      ? payoutMomoProviders.find((p) => p.id === payoutMomoProviderId) || null
      : null;

  // Team invite state
  const [inviteName, setInviteName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'ADMIN' | 'FINANCE_STAFF' | 'VIEWER'>('FINANCE_STAFF');

  // Transactions filter & details
  const [txSearch, setTxSearch] = useState('');
  const [txTypeFilter, setTxTypeFilter] = useState('ALL');
  const [selectedTxId, setSelectedTxId] = useState<string | null>(null);

  // Reports period filter
  const [reportPeriod, setReportPeriod] = useState<'MONTH' | 'QUARTER' | 'ALL'>('MONTH');

  // Business Settings & Branding form state
  const [bizDisplayName, setBizDisplayName] = useState(business?.displayName || '');
  const [bizIndustry, setBizIndustry] = useState(
    business?.industry || business?.mcc || 'Retail & Commerce'
  );
  const [bizAnnualRevenue, setBizAnnualRevenue] = useState(business?.annualRevenue || '');
  const [bizEmployeeCount, setBizEmployeeCount] = useState(business?.employeeCount || '');
  const [bizWebsiteUrl, setBizWebsiteUrl] = useState(business?.websiteUrl || '');
  const [bizSocialLinks, setBizSocialLinks] = useState<BusinessSocialLink[]>(
    Array.isArray(business?.socialLinks) ? business.socialLinks : []
  );
  const [bizBankName, setBizBankName] = useState(business?.payoutDestinationBank || '');
  const [bizBankAccount, setBizBankAccount] = useState(business?.payoutDestinationAccountMasked || '');
  const [bizCheckoutBrandName, setBizCheckoutBrandName] = useState(
    business?.checkoutBrandName || business?.displayName || ''
  );
  const [bizPaymentLinkBrandName, setBizPaymentLinkBrandName] = useState(
    business?.paymentLinkBrandName || business?.displayName || ''
  );
  const [bizCheckoutIcon, setBizCheckoutIcon] = useState(business?.checkoutIcon || 'initials');
  const [bizCheckoutAccentColor, setBizCheckoutAccentColor] = useState(business?.checkoutAccentColor || 'slate');
  const [bizCustomLogoUrl, setBizCustomLogoUrl] = useState(business?.customLogoUrl || '');
  const [bizShowPoweredBy, setBizShowPoweredBy] = useState(business?.showPoweredBy !== false);
  const [bizPoweredByLabel, setBizPoweredByLabel] = useState(business?.poweredByLabel || 'Looma Pay');
  const [bizContactPhone, setBizContactPhone] = useState(business?.contactPhone || '');
  const [bizContactEmail, setBizContactEmail] = useState(business?.contactEmail || '');

  useEffect(() => {
    if (business) {
      setBizDisplayName(business.displayName);
      setBizIndustry(business.industry || business.mcc || 'Retail & Commerce');
      setBizAnnualRevenue(business.annualRevenue || '');
      setBizEmployeeCount(business.employeeCount || '');
      setBizWebsiteUrl(business.websiteUrl || '');
      setBizSocialLinks(Array.isArray(business.socialLinks) ? business.socialLinks : []);
      setBizBankName(business.payoutDestinationBank);
      setBizBankAccount(business.payoutDestinationAccountMasked);
      setBizCheckoutBrandName(business.checkoutBrandName || business.displayName);
      setBizPaymentLinkBrandName(business.paymentLinkBrandName || business.displayName);
      setBizCheckoutIcon(business.checkoutIcon || 'initials');
      setBizCheckoutAccentColor(business.checkoutAccentColor || 'slate');
      setBizCustomLogoUrl(business.customLogoUrl || '');
      setBizShowPoweredBy(business.showPoweredBy !== false);
      setBizPoweredByLabel(business.poweredByLabel || 'Looma Pay');
      setBizContactPhone(business.contactPhone || '');
      setBizContactEmail(business.contactEmail || '');
    }
  }, [
    business?.id,
    business?.displayName,
    business?.industry,
    business?.mcc,
    business?.annualRevenue,
    business?.employeeCount,
    business?.websiteUrl,
    business?.socialLinks,
    business?.payoutDestinationBank,
    business?.payoutDestinationAccountMasked,
    business?.checkoutBrandName,
    business?.paymentLinkBrandName,
    business?.checkoutIcon,
    business?.checkoutAccentColor,
    business?.customLogoUrl,
    business?.showPoweredBy,
    business?.poweredByLabel,
    business?.contactPhone,
    business?.contactEmail,
  ]);

  function handleLogoFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type)) {
      setFeedback({ type: 'error', message: 'Upload a PNG, JPEG, WebP, or GIF logo image.' });
      return;
    }
    if (file.size > 250 * 1024) {
      setFeedback({ type: 'error', message: 'Logo file must be 250 KB or smaller.' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setBizCustomLogoUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  }

  // Refunds state — auto-synced to valid refundable transactions
  const succeededPayments = snapshot.transactions.filter(
    (t) => (t.transactionType === 'PAYMENT' || t.transactionType === 'TRANSFER') && t.status === 'SUCCEEDED'
  );
  const refundHistory = snapshot.transactions.filter(
    (t) => t.transactionType === 'REFUND' || t.status === 'REFUNDED' || t.status === 'REVERSED'
  );
  const [refundTxId, setRefundTxId] = useState<string>(succeededPayments[0]?.id || '');
  const [refundReason, setRefundReason] = useState<string>('Customer requested order cancellation');

  useEffect(() => {
    if (succeededPayments.length > 0 && !succeededPayments.some((t) => t.id === refundTxId)) {
      setRefundTxId(succeededPayments[0].id);
    } else if (succeededPayments.length === 0) {
      setRefundTxId('');
    }
  }, [succeededPayments, refundTxId]);

  // Access Gate if user has no Business membership
  if (!perms.canAccessBusiness || role === 'NONE') {
    return (
      <div className="p-6 sm:p-8 bg-white rounded-2xl border border-slate-200 max-w-2xl space-y-5">
        <div className="flex items-center gap-2.5 text-slate-700">
          <Lock className="w-5 h-5 text-blue-600 shrink-0" />
          <span className="text-sm font-semibold">Business Access Required</span>
        </div>
        <h1 className="text-2xl font-bold text-slate-900">
          {snapshot.user.fullName} does not have a Business account
        </h1>
        <p className="text-sm text-slate-600 leading-relaxed">
          Your current profile is a Personal account. Switch to a Business team member profile or return to your Personal wallet to continue.
        </p>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => onNavigate('/personal')}
            className="px-5 py-2.5 min-h-[44px] text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl"
          >
            Go to Personal Home
          </button>
        </div>
      </div>
    );
  }

  async function handleConfirmPaymentIntent(
    intentId: string,
    simulateOutcome: 'SUCCEED' | 'FAIL' = 'SUCCEED'
  ) {
    setFeedback(null);
    setSubmitting(true);
    try {
      const bodyPayload: Record<string, unknown> = {
        paymentMethod: checkoutMethod,
        payerIdentifier: payerWalletNumber,
        simulateOutcome,
      };
      const res = await apiFetch(`/v1/payment-intents/${intentId}/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyPayload),
      });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Could not process checkout payment.');
      onRefreshSnapshot(data.snapshot);
      const generatedInv = data.intent?.generatedInvoiceNumber;
      const isReusableDefault = Boolean(data.intent?.isAccountDefault);
      setFeedback({
        type: simulateOutcome === 'SUCCEED' ? 'success' : 'error',
        message:
          simulateOutcome === 'SUCCEED'
            ? `Payment received (${data.transaction.formattedNet} net after ${data.transaction.formattedFee} fee)${generatedInv ? ` · Invoice ${generatedInv} generated.` : '.'}${isReusableDefault ? ' Reusable Account Default checkout remains open for additional payments.' : ''}`
            : 'Payment was declined. No funds were charged.',
      });
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateBusinessAccount(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    if (!newBizAccLabel.trim()) {
      setFeedback({ type: 'error', message: 'Enter a name for your new business account.' });
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch('/v1/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ownerType: 'BUSINESS',
          accountType: 'MERCHANT',
          currency: newBizAccCurrency,
          label: newBizAccLabel,
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Could not open business account.');
      onRefreshSnapshot(data.snapshot);
      setNewBizAccLabel('');
      setFeedback({
        type: 'success',
        message: data.account.defaultCheckoutId
          ? `Opened ${data.account.label} (${data.account.currency}) with permanent Checkout ID ${data.account.defaultCheckoutId}.`
          : `Opened ${data.account.label} (${data.account.currency}). Your existing default checkout form remains active.`,
      });
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateBusinessPaymentLink(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    if (!bizLinkTitle.trim() || !bizLinkAmount.trim()) {
      setFeedback({ type: 'error', message: 'Enter a title and amount for the payment link.' });
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch('/v1/payment-links', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ownerType: 'BUSINESS',
          destinationAccountId: primaryMerchantAcc.id,
          title: bizLinkTitle,
          description: bizLinkDesc,
          currency: primaryMerchantAcc.currency,
          amountDisplay: bizLinkAmount,
          customBrandName: bizLinkCustomBrand.trim() || undefined,
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Could not create payment link.');
      onRefreshSnapshot(data.snapshot);
      setSelectedBizLinkId(data.link.id);
      setBizLinkPreviewSource('saved');
      setExpandedQrLinkId(data.link.id);
      setBizLinkCustomBrand('');
      setFeedback({
        type: 'success',
        message: `Payment link is live at ${buildAppDomainUrl(data.link.urlSlug)} (${data.link.formattedAmount}).`,
      });
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCollectBusinessLink(linkId: string) {
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await apiFetch(`/v1/payment-links/${linkId}/collect`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          payerName: 'Osu Hospitality Group',
          paymentMethod: 'MTN_MOMO_GH',
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Collection failed.');
      onRefreshSnapshot(data.snapshot);
      setFeedback({
        type: 'success',
        message: `Collected ${data.transaction.formattedAmount} (Net ${data.transaction.formattedNet} settled to account).`,
      });
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleInitiatePayout(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    if (!activePayoutSourceAccount) {
      setFeedback({ type: 'error', message: 'No active business source account available.' });
      return;
    }
    if (!payoutAmount.trim()) {
      setFeedback({ type: 'error', message: 'Enter a payout amount.' });
      return;
    }
    if (!payoutCountryCode) {
      setFeedback({ type: 'error', message: 'Select a destination country or international rail.' });
      return;
    }
    if (!payoutDestName.trim()) {
      setFeedback({ type: 'error', message: 'Enter the recipient or beneficiary name.' });
      return;
    }

    let resolvedProvider = payoutProvider.trim();
    if (payoutDestType === 'MOBILE_MONEY') {
      if (payoutMomoResolveError) {
        setFeedback({ type: 'error', message: payoutMomoResolveError });
        return;
      }
      resolvedProvider = (payoutSelectedMomo?.name || payoutProvider).trim();
      if (!resolvedProvider) {
        setFeedback({ type: 'error', message: 'Select a mobile money operator.' });
        return;
      }
      if (!payoutMaskedAcc.trim() || payoutMaskedAcc.replace(/[^0-9]/g, '').length < 6) {
        setFeedback({ type: 'error', message: 'Enter a valid mobile money phone number.' });
        return;
      }
    } else {
      if (!resolvedProvider) {
        setFeedback({ type: 'error', message: 'Select or enter the destination bank name.' });
        return;
      }
      if (!payoutMaskedAcc.trim()) {
        setFeedback({ type: 'error', message: 'Enter the destination bank account number or IBAN.' });
        return;
      }
    }

    const payload = buildBusinessPayoutPayloadDetails({
      destinationType: payoutDestType,
      recipientName: payoutDestName,
      providerName: resolvedProvider,
      accountOrPhone:
        payoutDestType === 'MOBILE_MONEY'
          ? payoutMomoResolution?.normalized_phone || payoutMaskedAcc
          : payoutMaskedAcc,
      bankCodeOrSwift: payoutBankCode,
      countryCode: payoutCountryCode,
      countryName: payoutSelectedCountry?.name,
    });

    setSubmitting(true);
    try {
      const res = await apiFetch(`/v1/businesses/${business.id}/payouts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceAccountId: activePayoutSourceAccount.id,
          ...payload,
          amountDisplay: payoutAmount,
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Could not initiate payout.');
      onRefreshSnapshot(data.snapshot);
      setPayoutAmount('');
      setFeedback({
        type: 'success',
        message: data.payout.requiresDualApproval
          ? `Payout of ${data.payout.formattedAmount} submitted and awaiting approval from a second team officer.`
          : `Payout of ${data.payout.formattedAmount} sent to ${payload.destinationProvider}.`,
      });
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleApproveDualPayout(payoutId: string) {
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await apiFetch(`/v1/payouts/${payoutId}/approve`, { method: 'POST' });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Approval failed.');
      onRefreshSnapshot(data.snapshot);
      setFeedback({
        type: 'success',
        message: `Payout of ${data.payout.formattedAmount} approved and sent.`,
      });
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRejectDualPayout(payoutId: string) {
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await apiFetch(`/v1/payouts/${payoutId}/reject`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'Declined during team review' }),
      });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Could not reject payout.');
      onRefreshSnapshot(data.snapshot);
      setFeedback({
        type: 'success',
        message: `Payout cancelled and funds returned to your available balance.`,
      });
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleIssueRefund(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    if (!refundTxId) {
      setFeedback({ type: 'error', message: 'Select a completed payment to refund.' });
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch(`/v1/businesses/${business.id}/refunds`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transactionId: refundTxId, reason: refundReason }),
      });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Could not process refund.');
      onRefreshSnapshot(data.snapshot);
      setFeedback({
        type: 'success',
        message: `Refund of ${data.refundTransaction.formattedAmount} completed (${data.refundTransaction.reference}).`,
      });
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleInviteMember(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    if (!inviteName.trim() || !inviteEmail.trim()) {
      setFeedback({ type: 'error', message: 'Enter both a name and email address.' });
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch(`/v1/businesses/${business.id}/members`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullName: inviteName, email: inviteEmail, role: inviteRole }),
      });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Could not invite member.');
      onRefreshSnapshot(data.snapshot);
      setInviteName('');
      setInviteEmail('');
      setFeedback({
        type: 'success',
        message: `Invited ${inviteName} as ${formatRoleBadge(inviteRole)}.`,
      });
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRenameBusinessAccount(accountId: string) {
    setFeedback(null);
    if (!editAccountLabel.trim()) {
      setFeedback({ type: 'error', message: 'Account name cannot be empty.' });
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch(`/v1/accounts/${accountId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label: editAccountLabel.trim() }),
      });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Could not rename account.');
      onRefreshSnapshot(data.snapshot);
      setEditingAccountId(null);
      setFeedback({ type: 'success', message: `Account renamed to "${data.account.label}".` });
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCloseBusinessAccount(accountId: string) {
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await apiFetch(`/v1/accounts/${accountId}`, { method: 'DELETE' });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Could not close account.');
      onRefreshSnapshot(data.snapshot);
      setConfirmDeleteId(null);
      setFeedback({ type: 'success', message: 'Business account closed.' });
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
      setConfirmDeleteId(null);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUpdatePaymentIntent(intentId: string) {
    setFeedback(null);
    if (!editIntentDesc.trim()) {
      setFeedback({ type: 'error', message: 'Description is required.' });
      return;
    }
    setSubmitting(true);
    try {
      const patchBody: Record<string, unknown> = {
        description: editIntentDesc.trim(),
        customerName: editIntentCustomer.trim(),
      };
      const res = await apiFetch(`/v1/payment-intents/${intentId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patchBody),
      });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Could not update checkout session.');
      onRefreshSnapshot(data.snapshot);
      setEditingIntentId(null);
      setFeedback({ type: 'success', message: `Checkout session ${data.intent.id} updated.` });
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeletePaymentIntent(intentId: string) {
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await apiFetch(`/v1/payment-intents/${intentId}`, { method: 'DELETE' });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Could not cancel checkout.');
      onRefreshSnapshot(data.snapshot);
      setConfirmDeleteId(null);
      setFeedback({ type: 'success', message: 'Open checkout cancelled and removed.' });
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancelPendingPayout(payoutId: string) {
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await apiFetch(`/v1/payouts/${payoutId}`, { method: 'DELETE' });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Could not cancel payout.');
      onRefreshSnapshot(data.snapshot);
      setConfirmDeleteId(null);
      setFeedback({ type: 'success', message: 'Pending payout cancelled and reserved funds released.' });
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUpdateBusinessLink(linkId: string) {
    setFeedback(null);
    if (!editLinkTitle.trim() || !editLinkAmount.trim()) {
      setFeedback({ type: 'error', message: 'Title and amount are required.' });
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch(`/v1/payment-links/${linkId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: editLinkTitle.trim(),
          description: editLinkDesc.trim(),
          amountDisplay: editLinkAmount.trim(),
          customBrandName: editLinkCustomBrand.trim(),
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Could not update payment link.');
      onRefreshSnapshot(data.snapshot);
      setEditingLinkId(null);
      setFeedback({ type: 'success', message: `Updated payment link "${data.link.title}".` });
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleBusinessLink(linkId: string, active: boolean) {
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await apiFetch(`/v1/payment-links/${linkId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active }),
      });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Could not update link status.');
      onRefreshSnapshot(data.snapshot);
      setFeedback({ type: 'success', message: active ? 'Payment link resumed.' : 'Payment link paused.' });
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteBusinessLink(linkId: string) {
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await apiFetch(`/v1/payment-links/${linkId}`, { method: 'DELETE' });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Could not delete payment link.');
      onRefreshSnapshot(data.snapshot);
      setConfirmDeleteId(null);
      setFeedback({ type: 'success', message: 'Payment link deleted.' });
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUpdateMemberRole(memberId: string, newRole: string) {
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await apiFetch(`/v1/businesses/${business.id}/members/${memberId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: newRole }),
      });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Could not update member role.');
      onRefreshSnapshot(data.snapshot);
      setFeedback({ type: 'success', message: `Member role updated to ${formatRoleBadge(newRole)}.` });
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRemoveMember(memberId: string) {
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await apiFetch(`/v1/businesses/${business.id}/members/${memberId}`, {
        method: 'DELETE',
      });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Could not remove team member.');
      onRefreshSnapshot(data.snapshot);
      setConfirmDeleteId(null);
      setFeedback({ type: 'success', message: 'Team member removed.' });
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  }



  async function handleSaveBusinessSettings(e?: React.FormEvent) {
    if (e) e.preventDefault();
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await apiFetch(`/v1/businesses/${business.id}/settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          displayName: bizDisplayName,
          ...(bizIndustry && bizAnnualRevenue && bizEmployeeCount
            ? {
                industry: bizIndustry,
                annualRevenue: bizAnnualRevenue,
                employeeCount: bizEmployeeCount,
              }
            : {}),
          websiteUrl: bizWebsiteUrl.trim() || null,
          socialLinks: bizSocialLinks,
          payoutDestinationBank: bizBankName,
          payoutDestinationAccountMasked: bizBankAccount,
          checkoutBrandName: bizCheckoutBrandName,
          paymentLinkBrandName: bizPaymentLinkBrandName,
          checkoutIcon: bizCheckoutIcon,
          checkoutAccentColor: bizCheckoutAccentColor,
          customLogoUrl: bizCustomLogoUrl.trim() || null,
          showPoweredBy: bizShowPoweredBy,
          poweredByLabel: bizPoweredByLabel.trim() || 'Looma Pay',
          contactPhone: bizContactPhone.trim() || null,
          contactEmail: bizContactEmail.trim() || null,
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Could not update business settings.');
      onRefreshSnapshot(data.snapshot);
      setShowLinkBranding(false);
      setFeedback({
        type: 'success',
        message: 'Business profile, checkout branding, and payout settings saved.',
      });
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  function handleExportSettlementCsv() {
    const headers = ['Date', 'Reference', 'Type', 'Currency', 'Amount', 'Fee', 'Net', 'Status'];
    const rows = snapshot.transactions.map((t) => [
      new Date(t.createdAt).toISOString().slice(0, 10),
      t.reference,
      t.transactionType,
      t.currency,
      t.formattedAmount,
      t.formattedFee,
      t.formattedNet,
      formatStatus(t.status),
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `looma-business-statement-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setFeedback({ type: 'success', message: 'Downloaded business statement CSV.' });
  }

  const filteredBizTx = snapshot.transactions.filter((t) => {
    const matchesSearch =
      txSearch.trim() === '' ||
      t.reference.toLowerCase().includes(txSearch.toLowerCase()) ||
      t.description.toLowerCase().includes(txSearch.toLowerCase());
    const matchesType = txTypeFilter === 'ALL' || t.transactionType === txTypeFilter;
    return matchesSearch && matchesType;
  });

  const filteredCollections = snapshot.paymentIntents.filter((pi) =>
    matchesCollectionFilter(pi, collectionFilter)
  );

  const pendingPayoutsCount = snapshot.payouts.filter((p) => p.status === 'PENDING_APPROVAL').length;
  const openCheckoutsCount = countOpenAwaitingCheckouts(snapshot.paymentIntents);
  const inspectedTx = snapshot.transactions.find((t) => t.id === selectedTxId);

  const pageHeaders: Record<string, { title: string; subtitle: string }> = {
    '/business': { title: business.displayName, subtitle: `Business Overview · ${formatRoleBadge(role)} access` },
    '/business/checkout': { title: 'Checkout Integration', subtitle: 'Configure API keys, checkout branding, supported payment methods, webhooks, and settlement settings for API-driven hosted checkout' },
    '/business/accounts': { title: 'Business Accounts', subtitle: 'Manage your operating and multi-currency treasury balances' },
    '/business/payment-methods': { title: 'Settlement Banks & MoMo', subtitle: 'Manage your linked bank accounts and mobile money wallets for business settlement' },
    '/business/collections': { title: 'Collections', subtitle: 'Track customer checkouts and incoming invoice payments' },
    '/business/payouts': { title: 'Payouts', subtitle: 'Transfer funds to your business bank account with team approval' },
    '/business/refunds': { title: 'Refunds', subtitle: 'Issue full refunds to customers and review refund history' },
    '/business/payment-links': { title: 'Payment Links', subtitle: 'Shareable URLs and QR codes to collect payment anywhere' },
    '/business/subscriptions': { title: 'Subscriptions & Products', subtitle: 'Create products, descriptions, and Product IDs for Looma and third-party apps' },
    '/business/transactions': { title: 'Transactions', subtitle: 'Search, inspect, and export all business transactions' },
    '/business/team': { title: 'Team & Permissions', subtitle: 'Manage team access and preview role permissions' },
    '/business/reports': { title: 'Financial Reports', subtitle: 'Review volume, fees, reserves, and download statements' },
    '/business/api-keys': { title: 'API Keys & OAuth Connect', subtitle: 'Manage Publishable, Secret, and Encrypted keys alongside OAuth 2.0 Connect clients and authorized platforms' },
    '/business/integrations': { title: 'Checkout Integration', subtitle: 'Configure API keys, checkout branding, supported payment methods, webhooks, and settlement settings for API-driven hosted checkout' },
    '/business/settings': { title: 'Business Settings', subtitle: 'Update company profile, branding, and verified payout bank details' },
  };
  const headerInfo = pageHeaders[subRoute] || pageHeaders['/business'];

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="pb-5 border-b border-slate-200">
        <div className="min-w-0">
          <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>{business.legalEntityName}</span>
            <span aria-hidden="true">·</span>
            <span className="font-medium text-blue-700">{formatRoleBadge(role)}</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 mt-1">
            {headerInfo.title}
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">{headerInfo.subtitle}</p>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          role="status"
          className={`p-4 rounded-xl border text-sm flex items-start sm:items-center justify-between gap-3 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <div className="flex items-start sm:items-center gap-2.5">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5 sm:mt-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5 sm:mt-0" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button type="button" onClick={() => setFeedback(null)} className="text-xs font-semibold underline shrink-0">
            Dismiss
          </button>
        </div>
      )}

      {/* 1. BUSINESS OVERVIEW (/business) */}
      {subRoute === '/business' && (
        <div className="space-y-6">
          {/* KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {businessAccounts.slice(0, 2).map((acc) => (
              <div key={acc.id} className="p-5 bg-white rounded-2xl border border-slate-200">
                <div className="text-xs font-medium text-slate-500">{acc.label}</div>
                <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1.5">
                  {acc.balance.formattedAvailable}
                </div>
                <div className="text-xs text-slate-500 mt-2">
                  Pending: <span className="font-mono">{acc.balance.formattedPending}</span>
                </div>
              </div>
            ))}

            <button
              type="button"
              onClick={() => onNavigate('/business/payouts')}
              className="text-left p-5 bg-white rounded-2xl border border-slate-200 hover:border-blue-400 transition-colors"
            >
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Pending Approvals</span>
                <ArrowUpRight className="w-4 h-4 text-blue-600" />
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1.5">
                {pendingPayoutsCount}
              </div>
              <div className="text-xs text-blue-600 font-medium mt-2">Review payout queue</div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('/business/collections')}
              className="text-left p-5 bg-white rounded-2xl border border-slate-200 hover:border-blue-400 transition-colors"
            >
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Open Checkouts</span>
                <ShoppingBag className="w-4 h-4 text-blue-600" />
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1.5">
                {openCheckoutsCount}
              </div>
              <div className="text-xs text-blue-600 font-medium mt-2">View collections</div>
            </button>
          </div>

          {/* Quick Actions + Recent Business Activity */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
              <h2 className="text-base font-semibold text-slate-900">Quick Actions</h2>
              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => onNavigate('/business/checkout')}
                  className="w-full px-4 py-3 min-h-[44px] text-left text-sm font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 rounded-xl flex items-center justify-between"
                >
                  <span>Checkout Integration</span>
                  <Plug className="w-4 h-4 text-slate-500" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/business/payment-links')}
                  className="w-full px-4 py-3 min-h-[44px] text-left text-sm font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 rounded-xl flex items-center justify-between"
                >
                  <span>Share Invoice Payment Link</span>
                  <QrCode className="w-4 h-4 text-slate-500" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/business/payouts')}
                  className="w-full px-4 py-3 min-h-[44px] text-left text-sm font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 rounded-xl flex items-center justify-between"
                >
                  <span>Initiate Bank Payout</span>
                  <ArrowUpRight className="w-4 h-4 text-slate-500" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/business/reports')}
                  className="w-full px-4 py-3 min-h-[44px] text-left text-sm font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 rounded-xl flex items-center justify-between"
                >
                  <span>Download Settlement Report</span>
                  <BarChart3 className="w-4 h-4 text-slate-500" />
                </button>
              </div>
              <div className="pt-3 border-t border-slate-100 text-xs text-slate-500">
                Payouts over{' '}
                {business?.defaultCurrency === 'GHS'
                  ? 'GH₵5,000.00'
                  : business?.defaultCurrency === 'EUR'
                  ? '€1,000.00'
                  : business?.defaultCurrency === 'GBP'
                  ? '£1,000.00'
                  : '$1,000.00'}{' '}
                require approval from a second Owner or Admin.
              </div>
            </div>

            <div className="lg:col-span-2 p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-900">Recent Business Activity</h2>
                <button
                  type="button"
                  onClick={() => onNavigate('/business/transactions')}
                  className="text-xs font-semibold text-blue-600 hover:text-blue-700"
                >
                  View all
                </button>
              </div>
              {snapshot.transactions.length === 0 ? (
                <div className="py-10 text-center space-y-3">
                  <p className="text-sm text-slate-500">
                    No business transactions yet. Configure your Checkout Integration or share a payment link to start collecting payments.
                  </p>
                  <button
                    type="button"
                    onClick={() => onNavigate('/business/checkout')}
                    className="px-4 py-2 min-h-[40px] text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
                  >
                    Configure Checkout Integration
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {snapshot.transactions.slice(0, 6).map((tx) => (
                    <div key={tx.id} className="py-3.5 flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900 truncate">{tx.description}</div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {new Date(tx.createdAt).toLocaleDateString()} · {tx.reference} · {formatStatus(tx.status)}
                        </div>
                      </div>
                      <div className="text-right font-mono tabular-nums shrink-0">
                        <div className="text-sm font-semibold text-slate-900">{tx.formattedAmount}</div>
                        <div className="text-[11px] text-slate-500">Net {tx.formattedNet}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2. CHECKOUT INTEGRATION (/business/checkout) */}
      {subRoute === '/business/checkout' && (
        <BusinessCheckoutIntegrationView
          snapshot={snapshot}
          onSnapshotUpdated={onRefreshSnapshot}
          onNavigate={onNavigate}
        />
      )}

      {/* SETTLEMENT BANKS & MOMO (/business/payment-methods) */}
      {subRoute === '/business/payment-methods' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Linked Settlement Banks &amp; MoMo</h2>
              <p className="text-xs text-slate-500 mt-1">
                Funds from your business collections and payouts settle directly into your linked bank accounts or mobile money wallets.
              </p>
            </div>
            {settlementPaymentMethods.length === 0 ? (
              <div className="p-8 text-center border border-dashed border-slate-200 rounded-xl text-sm text-slate-500">
                No settlement destinations added yet. Link a bank account or mobile money wallet on the right.
              </div>
            ) : (
              <div className="space-y-3">
                {settlementPaymentMethods.map((pm) => {
                  const isEditing = editingPmId === pm.id;
                  const isConfirmingDel = confirmDeleteId === `pm:${pm.id}`;
                  return (
                    <div
                      key={pm.id}
                      className="p-4 rounded-xl border border-slate-200 space-y-3"
                    >
                      {isEditing ? (
                        <div className="space-y-3">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <input
                              type="text"
                              aria-label="Edit settlement destination nickname"
                              value={editPmLabel}
                              onChange={(e) => setEditPmLabel(e.target.value)}
                              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                              placeholder="Nickname"
                            />
                            <input
                              type="text"
                              aria-label="Edit settlement destination provider"
                              value={editPmProvider}
                              onChange={(e) => setEditPmProvider(e.target.value)}
                              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                              placeholder="Bank or MoMo Provider"
                            />
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={submitting}
                              onClick={() => handleUpdatePaymentMethod(pm.id)}
                              className="px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
                            >
                              Save Changes
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingPmId(null)}
                              className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                          <div className="flex items-start gap-3">
                            <div className="p-2.5 rounded-xl bg-slate-100 text-slate-700 shrink-0">
                              {pm.methodType === 'BANK_ACCOUNT' ? (
                                <Building2 className="w-5 h-5" />
                              ) : (
                                <Smartphone className="w-5 h-5" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-slate-900 flex flex-wrap items-center gap-2">
                                <span>{pm.label}</span>
                                {pm.isDefault && (
                                  <span className="text-xs font-medium text-blue-600">· Default Settlement</span>
                                )}
                              </div>
                              <div className="text-xs text-slate-500 mt-0.5">
                                {pm.provider} · {pm.methodType === 'BANK_ACCOUNT' ? 'Bank Account' : 'Mobile Money'}
                              </div>
                              <div className="text-xs font-mono tabular-nums text-slate-600 mt-1">
                                {pm.maskedIdentifier} · {pm.currency}
                              </div>
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {!pm.isDefault && (
                              <button
                                type="button"
                                onClick={() => handleSetDefaultMethod(pm.id)}
                                className="px-3 py-2 min-h-[38px] text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                              >
                                Set Default
                              </button>
                            )}
                            <button
                              type="button"
                              aria-label={`Edit ${pm.label}`}
                              onClick={() => {
                                setEditingPmId(pm.id);
                                setEditPmLabel(pm.label);
                                setEditPmProvider(pm.provider);
                                setConfirmDeleteId(null);
                              }}
                              className="px-3 py-2 min-h-[38px] text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(isConfirmingDel ? null : `pm:${pm.id}`)}
                              aria-label={`Remove ${pm.label}`}
                              className="px-3 py-2 min-h-[38px] text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Remove
                            </button>
                          </div>
                        </div>
                      )}

                      {isConfirmingDel && (
                        <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 flex items-center justify-between gap-2 text-xs">
                          <span className="text-red-800 font-medium">Remove {pm.label}?</span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={submitting}
                              onClick={() => handleDeleteMethod(pm.id)}
                              className="px-2.5 py-1 font-semibold text-white bg-red-600 hover:bg-red-700 rounded-md"
                            >
                              Confirm Remove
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

          <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Add Settlement Destination</h2>
              <p className="text-xs text-slate-500 mt-1">
                Link a bank account or mobile money wallet to receive settled business payouts.
              </p>
            </div>

            <form onSubmit={handleAddPaymentMethod} className="space-y-4">
              <div>
                <span className="block text-xs font-medium text-slate-700 mb-1.5">
                  Settlement Rail
                </span>
                <div
                  role="tablist"
                  aria-label="Settlement Method Type"
                  className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl"
                >
                  {(
                    [
                      { id: 'BANK_ACCOUNT', label: 'Bank Account', ariaLabel: 'Bank Account', icon: Building2 },
                      { id: 'MOBILE_MONEY', label: 'Mobile Money', ariaLabel: 'Mobile Money Wallet', icon: Smartphone },
                    ] as const
                  ).map((item) => {
                    const Icon = item.icon;
                    const active = pmType === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="tab"
                        aria-label={item.ariaLabel}
                        aria-selected={active}
                        onClick={() => handleSelectPmType(item.id)}
                        className={`flex items-center justify-center gap-1.5 px-2 py-2 min-h-[40px] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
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

              <div>
                <label htmlFor="bus-pm-region" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Country / Payment Rail
                </label>
                <select
                  id="bus-pm-region"
                  value={pmRegion}
                  onChange={(e) => handleSelectPmRegion(e.target.value)}
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
                >
                  {pmType === 'BANK_ACCOUNT' && (
                    <optgroup label="Global Bank Rails">
                      {GLOBAL_BANK_REGION_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  <optgroup label={`Africa Directory (${connectCountries.length || 54} Countries)`}>
                    {connectCountries.length === 0 ? (
                      <option value={pmRegion}>
                        {connectCountriesLoading ? 'Loading country directory...' : pmRegion}
                      </option>
                    ) : (
                      connectCountries
                        .filter((c) => pmType === 'BANK_ACCOUNT' || c.mobile_money_available)
                        .map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.name} ({c.currency}) · {pmType === 'BANK_ACCOUNT' ? `${c.bank_count} banks` : `${c.mobile_money_provider_count} wallets`}
                          </option>
                        ))
                    )}
                  </optgroup>
                </select>
                {connectCountriesError && (
                  <p className="text-[11px] text-red-600 mt-1.5">{connectCountriesError}</p>
                )}
              </div>

              <div>
                <label htmlFor="bus-pm-provider" className="block text-xs font-medium text-slate-700 mb-1.5">
                  {pmType === 'BANK_ACCOUNT' ? 'Bank Provider' : 'Mobile Money Provider'}
                </label>
                {isGlobalRegion ? (
                  <>
                    <select
                      id="bus-pm-provider"
                      value={selectedGlobalProvider.id}
                      onChange={(e) => handleSelectPmProvider(e.target.value)}
                      className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
                    >
                      {globalRailProviders.map((prov) => (
                        <option key={prov.id} value={prov.id}>
                          {prov.name} ({prov.defaultCurrency})
                        </option>
                      ))}
                    </select>
                    <p className="text-[11px] text-slate-500 mt-1.5 leading-relaxed">
                      {selectedGlobalProvider.helperText}
                    </p>
                  </>
                ) : pmType === 'BANK_ACCOUNT' ? (
                  <>
                    <select
                      id="bus-pm-provider"
                      value={isUsingCustomBank ? 'bank_custom' : selectedDirectoryBank?.slug || 'bank_custom'}
                      disabled={connectProvidersLoading}
                      onChange={(e) => handleSelectPmProvider(e.target.value)}
                      className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg bg-white text-slate-900 disabled:bg-slate-50"
                    >
                      {connectProvidersLoading ? (
                        <option value="">Loading verified banks...</option>
                      ) : (
                        <>
                          {connectBanks.map((bank) => (
                            <option key={bank.slug} value={bank.slug}>
                              {bank.name} ({bank.code})
                            </option>
                          ))}
                          <option value="bank_custom">Other Bank in {selectedConnectCountry?.name || pmRegion}</option>
                        </>
                      )}
                    </select>
                    {connectProvidersError ? (
                      <p className="text-[11px] text-red-600 mt-1.5">{connectProvidersError}</p>
                    ) : selectedDirectoryBank ? (
                      <div className="mt-1.5 text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        {selectedDirectoryBank.logo_url && (
                          <img
                            src={selectedDirectoryBank.logo_url}
                            alt=""
                            className="w-5 h-5 rounded object-contain bg-white border border-slate-200 p-0.5 shrink-0"
                            onError={(e) => {
                              e.currentTarget.style.display = 'none';
                            }}
                          />
                        )}
                        <span className="capitalize">{selectedDirectoryBank.type} bank</span>
                        {selectedDirectoryBank.ussd && (
                          <span className="font-mono">USSD {selectedDirectoryBank.ussd}</span>
                        )}
                        {selectedDirectoryBank.brand_domain && (
                          <span>{selectedDirectoryBank.brand_domain}</span>
                        )}
                      </div>
                    ) : (
                      <p className="text-[11px] text-slate-500 mt-1.5 leading-relaxed">
                        Enter your local bank details for {selectedConnectCountry?.name || pmRegion}.
                      </p>
                    )}
                  </>
                ) : (
                  <>
                    <select
                      id="bus-pm-provider"
                      value={selectedDirectoryMomo?.id || ''}
                      disabled={connectProvidersLoading || connectMomoProviders.length === 0}
                      onChange={(e) => handleSelectPmProvider(e.target.value)}
                      className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg bg-white text-slate-900 disabled:bg-slate-50"
                    >
                      {connectProvidersLoading ? (
                        <option value="">Loading mobile money providers...</option>
                      ) : connectMomoProviders.length === 0 ? (
                        <option value="">No mobile money providers listed</option>
                      ) : (
                        connectMomoProviders.map((prov) => (
                          <option key={prov.id} value={prov.id}>
                            {prov.name} ({prov.currency})
                          </option>
                        ))
                      )}
                    </select>
                    {connectProvidersError ? (
                      <p className="text-[11px] text-red-600 mt-1.5">{connectProvidersError}</p>
                    ) : selectedDirectoryMomo ? (
                      <div className="mt-1.5 text-[11px] text-slate-500 space-y-0.5">
                        <div>
                          Operator: <span className="text-slate-700 font-medium">{selectedDirectoryMomo.operator}</span>
                          {selectedDirectoryMomo.ussd_code ? ` · USSD ${selectedDirectoryMomo.ussd_code}` : ''}
                        </div>
                        <div>
                          Integration: <span className="font-medium text-slate-700">{selectedDirectoryMomo.integration_status.replace(/_/g, ' ')}</span>
                          {selectedDirectoryMomo.msisdn_prefixes && selectedDirectoryMomo.msisdn_prefixes.length > 0
                            ? ` · Prefixes: ${selectedDirectoryMomo.msisdn_prefixes.slice(0, 6).join(', ')}${selectedDirectoryMomo.msisdn_prefixes.length > 6 ? '…' : ''}`
                            : ''}
                        </div>
                      </div>
                    ) : null}
                  </>
                )}
              </div>

              {isUsingCustomBank && (
                <div>
                  <label htmlFor="bus-pm-custom-bank" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Bank Name
                  </label>
                  <input
                    id="bus-pm-custom-bank"
                    type="text"
                    value={pmCustomProvider}
                    onChange={(e) => setPmCustomProvider(e.target.value)}
                    placeholder="Enter bank name"
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              )}

              <div>
                <label htmlFor="bus-pm-holder-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                  {pmType === 'MOBILE_MONEY' ? 'Registered Wallet Name' : 'Account Holder Name'}
                </label>
                <input
                  id="bus-pm-holder-name"
                  type="text"
                  value={pmHolderName}
                  onChange={(e) => setPmHolderName(e.target.value)}
                  placeholder="Business or legal account name"
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg"
                />
              </div>

              {pmType === 'BANK_ACCOUNT' && (
                <>
                  {isGlobalRegion && selectedGlobalProvider.bankRail === 'US_ACH' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                      <div>
                        <label htmlFor="bus-pm-routing-code" className="block text-xs font-medium text-slate-700 mb-1.5">
                          {selectedGlobalProvider.codeLabel}
                        </label>
                        <input
                          id="bus-pm-routing-code"
                          type="text"
                          inputMode="numeric"
                          maxLength={9}
                          value={pmRoutingOrCode}
                          onChange={(e) => setPmRoutingOrCode(e.target.value.replace(/[^0-9]/g, '').slice(0, 9))}
                          placeholder={selectedGlobalProvider.codePlaceholder}
                          className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label htmlFor="bus-pm-account-kind" className="block text-xs font-medium text-slate-700 mb-1.5">
                          Account Type
                        </label>
                        <select
                          id="bus-pm-account-kind"
                          value={pmBankAccountKind}
                          onChange={(e) => setPmBankAccountKind(e.target.value as 'Checking' | 'Savings')}
                          className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="Checking">Checking</option>
                          <option value="Savings">Savings</option>
                        </select>
                      </div>
                    </div>
                  )}

                  {isGlobalRegion && selectedGlobalProvider.bankRail === 'UK_FPS' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                      <div>
                        <label htmlFor="bus-pm-routing-code-uk" className="block text-xs font-medium text-slate-700 mb-1.5">
                          {selectedGlobalProvider.codeLabel}
                        </label>
                        <input
                          id="bus-pm-routing-code-uk"
                          type="text"
                          inputMode="numeric"
                          maxLength={8}
                          value={pmRoutingOrCode}
                          onChange={(e) => setPmRoutingOrCode(e.target.value)}
                          placeholder={selectedGlobalProvider.codePlaceholder}
                          className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label htmlFor="bus-pm-account-input-uk" className="block text-xs font-medium text-slate-700 mb-1.5">
                          Account Number
                        </label>
                        <input
                          id="bus-pm-account-input-uk"
                          type="text"
                          inputMode="numeric"
                          maxLength={12}
                          value={pmAccountOrCardInput}
                          onChange={(e) => setPmAccountOrCardInput(e.target.value)}
                          placeholder={selectedGlobalProvider.accountPlaceholder}
                          className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                        />
                      </div>
                    </div>
                  )}

                  {(!isGlobalRegion || selectedGlobalProvider.bankRail !== 'UK_FPS') && (
                    <div>
                      <label htmlFor="bus-pm-account-input" className="block text-xs font-medium text-slate-700 mb-1.5">
                        {isGlobalRegion && selectedGlobalProvider.bankRail === 'EU_SEPA'
                          ? 'IBAN'
                          : isUsingCustomBank
                          ? 'Account Number or IBAN'
                          : 'Account Number'}
                      </label>
                      <input
                        id="bus-pm-account-input"
                        type="text"
                        value={pmAccountOrCardInput}
                        onChange={(e) => setPmAccountOrCardInput(e.target.value)}
                        placeholder={
                          isGlobalRegion
                            ? selectedGlobalProvider.accountPlaceholder
                            : 'Enter account number'
                        }
                        className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                      />
                    </div>
                  )}

                  {isGlobalRegion &&
                    selectedGlobalProvider.bankRail !== 'US_ACH' &&
                    selectedGlobalProvider.bankRail !== 'UK_FPS' &&
                    selectedGlobalProvider.codeLabel && (
                      <div>
                        <label htmlFor="bus-pm-routing-code-gen" className="block text-xs font-medium text-slate-700 mb-1.5">
                          {selectedGlobalProvider.codeLabel}
                        </label>
                        <input
                          id="bus-pm-routing-code-gen"
                          type="text"
                          value={pmRoutingOrCode}
                          onChange={(e) => setPmRoutingOrCode(e.target.value)}
                          placeholder={selectedGlobalProvider.codePlaceholder}
                          className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                        />
                      </div>
                    )}

                  {!isGlobalRegion && (
                    <div>
                      <label htmlFor="bus-pm-routing-code-gen" className="block text-xs font-medium text-slate-700 mb-1.5">
                        Branch / SWIFT Code <span className="text-slate-400 font-normal">(optional)</span>
                      </label>
                      <input
                        id="bus-pm-routing-code-gen"
                        type="text"
                        value={pmRoutingOrCode}
                        onChange={(e) => setPmRoutingOrCode(e.target.value)}
                        placeholder={selectedDirectoryBank?.code || 'Branch or SWIFT code'}
                        className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                      />
                    </div>
                  )}

                  {supportedSettlementCurrencies.length > 1 && (
                    <div>
                      <label htmlFor="bus-pm-curr" className="block text-xs font-medium text-slate-700 mb-1.5">
                        Settlement Currency
                      </label>
                      <select
                        id="bus-pm-curr"
                        value={pmCurrency}
                        onChange={(e) => setPmCurrency(e.target.value as CurrencyCode)}
                        className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg bg-white"
                      >
                        {supportedSettlementCurrencies.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                      {selectedConnectCountry && selectedConnectCountry.currency !== pmCurrency && (
                        <p className="text-[11px] text-slate-500 mt-1">
                          Local bank currency: {selectedConnectCountry.currency}. Settled from your {pmCurrency} wallet.
                        </p>
                      )}
                    </div>
                  )}
                </>
              )}

              {pmType === 'MOBILE_MONEY' && (
                <div className="space-y-2">
                  <label htmlFor="bus-pm-momo" className="block text-xs font-medium text-slate-700">
                    Mobile Money Number
                  </label>
                  <div className="flex items-stretch border border-slate-300 rounded-lg overflow-hidden focus-within:ring-2 focus-within:ring-blue-500/25">
                    <span className="inline-flex items-center px-3 bg-slate-50 border-r border-slate-200 text-xs font-mono font-semibold text-slate-700 select-none">
                      {effectiveDialPrefix || '+233'}
                    </span>
                    <input
                      id="bus-pm-momo"
                      type="tel"
                      inputMode="tel"
                      value={pmAccountOrCardInput}
                      onChange={(e) => setPmAccountOrCardInput(e.target.value)}
                      placeholder="Enter wallet phone number"
                      className="flex-1 min-w-0 px-3 py-2.5 min-h-[44px] text-sm font-mono tabular-nums bg-white focus:outline-none"
                    />
                    <span className="inline-flex items-center px-2.5 bg-slate-50 border-l border-slate-200 text-[11px] font-semibold text-slate-500 select-none">
                      {pmCurrency}
                    </span>
                  </div>
                  {connectPhoneResolution && (
                    <div
                      data-testid="bus-momo-resolve-hint"
                      className={`text-[11px] ${
                        connectPhoneResolution.confidence === 'prefix_match'
                          ? 'text-emerald-700'
                          : 'text-slate-500'
                      }`}
                    >
                      {connectPhoneResolution.confidence === 'prefix_match' &&
                      connectPhoneResolution.matches.length > 0
                        ? `Prefix ${connectPhoneResolution.matched_prefix} matches ${connectPhoneResolution.matches.map((m) => m.name).join(' / ')} (${connectPhoneResolution.country_name})`
                        : `Valid ${connectPhoneResolution.country_name} number (${connectPhoneResolution.normalized_phone})`}
                    </div>
                  )}
                  {supportedSettlementCurrencies.length > 1 && (
                    <div>
                      <label htmlFor="bus-pm-momo-curr" className="block text-xs font-medium text-slate-700 mb-1">
                        Settlement Currency
                      </label>
                      <select
                        id="bus-pm-momo-curr"
                        value={pmCurrency}
                        onChange={(e) => setPmCurrency(e.target.value as CurrencyCode)}
                        className="w-full px-3.5 py-2 min-h-[40px] text-sm border border-slate-300 rounded-lg bg-white"
                      >
                        {supportedSettlementCurrencies.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              )}

              <div>
                <label htmlFor="bus-pm-label" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Nickname <span className="text-slate-400 font-normal">(optional)</span>
                </label>
                <input
                  id="bus-pm-label"
                  type="text"
                  value={pmLabel}
                  onChange={(e) => setPmLabel(e.target.value)}
                  placeholder={`e.g. ${effectiveDefaultNickname}`}
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
                  Saved Preview
                </div>
                <div className="text-sm font-semibold text-slate-900 truncate">
                  {pmLabel.trim() || effectiveDefaultNickname}
                </div>
                <div className="text-xs text-slate-600 truncate">
                  {effectivePmProviderName}
                </div>
                <div className="text-xs font-mono tabular-nums text-slate-700">
                  {previewMaskedIdentifier} · {pmCurrency}
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 min-h-[44px] text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-xl transition-colors"
              >
                {submitting
                  ? 'Saving...'
                  : pmType === 'BANK_ACCOUNT'
                  ? 'Save Bank Account'
                  : 'Save Mobile Money'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* 3. BUSINESS ACCOUNTS (/business/accounts) */}
      {subRoute === '/business/accounts' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-slate-900">Operating &amp; Settlement Accounts</h2>
              <button
                type="button"
                onClick={() => onNavigate('/business/payouts')}
                className="px-3.5 py-2 min-h-[38px] text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
              >
                Send Payout
              </button>
            </div>
            <div className="md:hidden divide-y divide-slate-100">
              {businessAccounts.map((acc) => {
                const isEditing = editingAccountId === acc.id;
                const isConfirmingClose = confirmDeleteId === `bacc:${acc.id}`;
                return (
                  <div key={acc.id} className="py-3.5 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      {isEditing ? (
                        <div className="flex items-center gap-1.5 flex-1">
                          <input
                            type="text"
                            aria-label="Edit business account name"
                            value={editAccountLabel}
                            onChange={(e) => setEditAccountLabel(e.target.value)}
                            className="flex-1 min-w-0 px-2.5 py-1.5 text-sm border border-blue-400 rounded-lg"
                          />
                          <button
                            type="button"
                            disabled={submitting}
                            aria-label="Save account name"
                            onClick={() => handleRenameBusinessAccount(acc.id)}
                            className="p-1.5 text-white bg-blue-600 rounded-lg"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label="Cancel rename"
                            onClick={() => setEditingAccountId(null)}
                            className="p-1.5 text-slate-600 bg-slate-100 rounded-lg"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="font-semibold text-sm text-slate-900">{acc.label}</div>
                      )}
                      <div className="font-mono font-bold text-sm text-slate-900">{acc.balance.formattedAvailable}</div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                      <div className="space-y-0.5">
                        <div>{acc.currency} · Pending {acc.balance.formattedPending}</div>
                        {acc.defaultCheckoutId && (
                          <button
                            type="button"
                            onClick={() => {
                              onNavigate('/business/checkout');
                            }}
                            className="font-mono text-[11px] text-blue-600 hover:underline"
                          >
                            Checkout: {acc.defaultCheckoutId}
                          </button>
                        )}
                      </div>
                      {perms.canManageTeam && !isEditing && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingAccountId(acc.id);
                              setEditAccountLabel(acc.label);
                              setConfirmDeleteId(null);
                            }}
                            className="text-blue-600 font-semibold"
                          >
                            Rename
                          </button>
                          {businessAccounts.length > 1 && (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(isConfirmingClose ? null : `bacc:${acc.id}`)}
                              className="text-red-600 font-semibold"
                            >
                              Close
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                    {isConfirmingClose && (
                      <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 flex items-center justify-between gap-2 text-xs">
                        <span className="text-red-800 font-medium">Close this account?</span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() => handleCloseBusinessAccount(acc.id)}
                            className="px-2.5 py-1 font-semibold text-white bg-red-600 rounded-md"
                          >
                            Confirm Close
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1 text-slate-700 bg-white border border-slate-200 rounded-md"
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
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500">
                    <th className="py-2.5 pr-4 font-medium">Account</th>
                    <th className="py-2.5 px-3 font-medium">Currency</th>
                    <th className="py-2.5 px-3 font-medium text-right">Total Balance</th>
                    <th className="py-2.5 px-3 font-medium text-right">Pending</th>
                    <th className="py-2.5 px-3 font-medium text-right">Available</th>
                    {perms.canManageTeam && <th className="py-2.5 pl-3 font-medium text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {businessAccounts.map((acc) => {
                    const isEditing = editingAccountId === acc.id;
                    const isConfirmingClose = confirmDeleteId === `bacc:${acc.id}`;
                    return (
                      <tr key={acc.id} className="hover:bg-slate-50/80">
                        <td className="py-3.5 pr-4 font-semibold text-slate-900">
                          {isEditing ? (
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                aria-label="Edit business account name"
                                value={editAccountLabel}
                                onChange={(e) => setEditAccountLabel(e.target.value)}
                                className="w-full min-w-[160px] px-2.5 py-1.5 text-sm font-normal border border-blue-400 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                              />
                              <button
                                type="button"
                                disabled={submitting}
                                aria-label="Save account name"
                                onClick={() => handleRenameBusinessAccount(acc.id)}
                                className="p-1.5 text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                aria-label="Cancel rename"
                                onClick={() => setEditingAccountId(null)}
                                className="p-1.5 text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <div>
                              <div>{acc.label}</div>
                              {acc.defaultCheckoutId && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onNavigate('/business/checkout');
                                  }}
                                  className="mt-0.5 text-[11px] font-mono font-normal text-blue-600 hover:underline inline-flex items-center gap-1"
                                >
                                  <span>Checkout ID: {acc.defaultCheckoutId}</span>
                                  <ExternalLink className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-3 text-xs font-mono text-slate-600">{acc.currency}</td>
                        <td className="py-3.5 px-3 font-mono tabular-nums text-right text-slate-700">
                          {acc.balance.formattedPosted}
                        </td>
                        <td className="py-3.5 px-3 font-mono tabular-nums text-right text-amber-700">
                          {acc.balance.formattedPending}
                        </td>
                        <td className="py-3.5 px-3 font-mono tabular-nums text-right font-bold text-slate-900">
                          {acc.balance.formattedAvailable}
                        </td>
                        {perms.canManageTeam && (
                          <td className="py-3.5 pl-3 text-right whitespace-nowrap">
                            {isConfirmingClose ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={submitting}
                                  onClick={() => handleCloseBusinessAccount(acc.id)}
                                  className="px-2.5 py-1 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-md"
                                >
                                  Confirm Close
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  aria-label={`Rename ${acc.label}`}
                                  onClick={() => {
                                    setEditingAccountId(acc.id);
                                    setEditAccountLabel(acc.label);
                                    setConfirmDeleteId(null);
                                  }}
                                  className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md"
                                  title="Rename account"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                {businessAccounts.length > 1 && (
                                  <button
                                    type="button"
                                    aria-label={`Close ${acc.label}`}
                                    onClick={() => {
                                      setConfirmDeleteId(`bacc:${acc.id}`);
                                      setEditingAccountId(null);
                                    }}
                                    className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md"
                                    title="Close account"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Open Business Account</h2>
            <p className="text-xs text-slate-500">
              Create a dedicated balance for international settlements or department budgets.
            </p>
            <form onSubmit={handleCreateBusinessAccount} className="space-y-4">
              <div>
                <label htmlFor="new-biz-acc-label" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Account Name
                </label>
                <input
                  id="new-biz-acc-label"
                  type="text"
                  value={newBizAccLabel}
                  onChange={(e) => setNewBizAccLabel(e.target.value)}
                  placeholder="e.g. Europe Receivables"
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="new-biz-acc-curr" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Currency
                </label>
                <select
                  id="new-biz-acc-curr"
                  value={newBizAccCurrency}
                  onChange={(e) => setNewBizAccCurrency(e.target.value as any)}
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="USD">USD — US Dollar</option>
                  <option value="EUR">EUR — Euro</option>
                  <option value="GBP">GBP — British Pound</option>
                  <option value="GHS">GHS — Ghana Cedi</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={submitting || !perms.canManageTeam}
                className="w-full py-2.5 px-4 min-h-[44px] text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 rounded-xl"
              >
                {perms.canManageTeam ? 'Open Account' : `Owner or Admin Only`}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* 4. COLLECTIONS (/business/collections) */}
      {subRoute === '/business/collections' && (
        <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <h2 className="text-base font-semibold text-slate-900">Customer Payment Collections</h2>
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="p-1 bg-slate-100 rounded-lg inline-flex items-center gap-1">
                {[
                  { id: 'ALL', label: 'All' },
                  { id: 'REQUIRES_ACTION', label: 'Awaiting' },
                  { id: 'SUCCEEDED', label: 'Completed' },
                  { id: 'FAILED', label: 'Declined' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setCollectionFilter(tab.id as any)}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                      collectionFilter === tab.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => onNavigate('/business/checkout')}
                className="px-4 py-2 min-h-[38px] text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
              >
                Checkout Integration
              </button>
            </div>
          </div>

          <div
            id="collect-now-funds-note"
            className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 leading-relaxed space-y-1"
          >
            <div className="font-semibold text-slate-900">How &ldquo;Collect Now&rdquo; settles funds</div>
            <p>
              Clicking <strong className="font-semibold text-slate-800">Collect Now</strong> on an awaiting checkout
              immediately captures the payment in Sandbox mode, deducts the standard{' '}
              <span className="font-mono tabular-nums font-medium text-slate-800">1.50%</span> checkout processing fee,
              and credits the net funds directly into your{' '}
              <strong className="font-semibold text-slate-800">Business Account Available Balance</strong>. Each
              collection records a balanced double-entry ledger entry, marks one-time checkouts as Completed, and
              generates an invoice number. Your permanent{' '}
              <strong className="font-semibold text-slate-800">Account Default</strong> checkout stays reusable for
              repeat payments and tracks total collected payments instead of closing after one payment.
            </p>
          </div>

          {filteredCollections.length === 0 ? (
            <div className="p-8 text-center border border-dashed border-slate-200 rounded-xl text-sm text-slate-500">
              No collections match this status filter.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredCollections.map((pi) => {
                const isEditing = editingIntentId === pi.id;
                const isConfirmingDel = confirmDeleteId === `pi:${pi.id}`;
                const displayStatus = getCollectionDisplayStatus(pi);
                const isCollectedDefault = isCollectedReusableCheckout(pi);
                const statusToneClass =
                  displayStatus.tone === 'completed'
                    ? 'text-emerald-700 font-medium'
                    : displayStatus.tone === 'awaiting'
                    ? 'text-blue-700 font-medium'
                    : displayStatus.tone === 'failed'
                    ? 'text-red-700 font-medium'
                    : 'text-slate-500';
                const collectButtonLabel = pi.isAccountDefault
                  ? isCollectedDefault
                    ? 'Collect Another'
                    : 'Collect Test Payment'
                  : 'Collect Now';
                const collectButtonTitle = isCollectedDefault
                  ? 'This reusable Account Default checkout has already settled previous payments. Click to simulate another payment into your Business Account Available Balance.'
                  : 'Capture this awaiting checkout in Sandbox and credit net funds (after 1.50% fee) to your Business Account Available Balance';
                return (
                  <div key={pi.id} className="py-4 space-y-3">
                    {isEditing ? (
                      <div className="space-y-3 p-4 rounded-xl bg-slate-50 border border-slate-200">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <input
                            type="text"
                            aria-label="Edit checkout description"
                            value={editIntentDesc}
                            onChange={(e) => setEditIntentDesc(e.target.value)}
                            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                            placeholder="Description"
                          />
                          <input
                            type="text"
                            aria-label="Edit checkout customer name"
                            value={editIntentCustomer}
                            onChange={(e) => setEditIntentCustomer(e.target.value)}
                            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                            placeholder="Customer name"
                          />
                        </div>
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={submitting}
                              onClick={() => handleUpdatePaymentIntent(pi.id)}
                              className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
                            >
                              Save Changes
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingIntentId(null)}
                              className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900">{pi.description}</div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            <span className="font-mono">{pi.id}</span>
                            {pi.isAccountDefault && ' · Account Default (Protected)'}
                            {(pi.linkedInvoiceNumber || pi.orderReference) &&
                              ` · ${pi.linkedInvoiceNumber || pi.orderReference}`}
                            {pi.customerName && ` · ${pi.customerName}`}
                            {' · '}
                            <span className={statusToneClass}>{displayStatus.label}</span>
                            {isCollectedDefault && pi.paidAt && (
                              <span>{` · Last paid ${new Date(pi.paidAt).toLocaleString()}`}</span>
                            )}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <span className="font-mono tabular-nums font-bold text-sm text-slate-900 mr-1">
                            {pi.formattedAmount}
                          </span>
                          {(pi.status === 'REQUIRES_ACTION' || pi.isAccountDefault) && (
                            <>
                              {role !== 'VIEWER' && (
                                <>
                                  <button
                                    type="button"
                                    aria-label={`Edit checkout ${pi.id}`}
                                    onClick={() => {
                                      setEditingIntentId(pi.id);
                                      setEditIntentDesc(pi.description);
                                      setEditIntentCustomer(pi.customerName || '');
                                      setConfirmDeleteId(null);
                                    }}
                                    className="px-2.5 py-2 min-h-[38px] text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1 whitespace-nowrap"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                    Modify
                                  </button>
                                  {pi.deletable && !pi.isAccountDefault && (
                                    <button
                                      type="button"
                                      aria-label={`Cancel checkout ${pi.id}`}
                                      onClick={() => setConfirmDeleteId(isConfirmingDel ? null : `pi:${pi.id}`)}
                                      className="px-2.5 py-2 min-h-[38px] text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg inline-flex items-center gap-1 whitespace-nowrap"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                      Cancel
                                    </button>
                                  )}
                                </>
                              )}
                              <button
                                type="button"
                                disabled={submitting}
                                aria-describedby="collect-now-funds-note"
                                title={collectButtonTitle}
                                onClick={() => handleConfirmPaymentIntent(pi.id, 'SUCCEED')}
                                className={
                                  isCollectedDefault
                                    ? 'px-3.5 py-2 min-h-[38px] text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg whitespace-nowrap shrink-0'
                                    : 'px-3.5 py-2 min-h-[38px] text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg whitespace-nowrap shrink-0'
                                }
                              >
                                {collectButtonLabel}
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    )}

                    {isConfirmingDel && pi.deletable && !pi.isAccountDefault && (
                      <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 flex items-center justify-between gap-2 text-xs">
                        <span className="text-red-800 font-medium">Cancel and remove open checkout {pi.id}?</span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() => handleDeletePaymentIntent(pi.id)}
                            className="px-2.5 py-1 font-semibold text-white bg-red-600 hover:bg-red-700 rounded-md"
                          >
                            Confirm Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1 font-medium text-slate-700 bg-white border border-slate-200 rounded-md"
                          >
                            Keep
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
      )}

      {/* 5. PAYOUTS (/business/payouts) */}
      {subRoute === '/business/payouts' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Send Business Payout</h2>
              <p className="text-xs text-slate-500 mt-1">
                Payouts over GH₵5,000.00 require approval from a second Owner or Admin before transfer.
              </p>
            </div>
            <form onSubmit={handleInitiatePayout} className="space-y-4">
              <div>
                <span className="block text-xs font-medium text-slate-700 mb-1.5">
                  Payout Rail
                </span>
                <div
                  role="tablist"
                  aria-label="Business Payout Rail"
                  className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl"
                >
                  {(
                    [
                      { id: 'BANK_ACCOUNT', label: 'Bank Account', icon: Building2 },
                      { id: 'MOBILE_MONEY', label: 'Mobile Money', icon: Smartphone },
                    ] as const
                  ).map((item) => {
                    const Icon = item.icon;
                    const active = payoutDestType === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => {
                          setPayoutDestType(item.id);
                          setPayoutMaskedAcc('');
                          setPayoutBankCode('');
                          setPayoutMomoResolution(null);
                          setPayoutMomoResolveError(null);
                          if (item.id === 'MOBILE_MONEY' && payoutCountryCode === 'INTL') {
                            setPayoutCountryCode('');
                          }
                        }}
                        className={`flex items-center justify-center gap-1.5 px-2 py-2 min-h-[40px] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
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

              {businessAccounts.length > 1 && (
                <div>
                  <label htmlFor="po-source-account" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Source Merchant Account
                  </label>
                  <select
                    id="po-source-account"
                    value={activePayoutSourceAccount?.id || ''}
                    onChange={(e) => setPayoutSourceAccountId(e.target.value)}
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
                  >
                    {businessAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.label} ({acc.currency} · {acc.balance.formattedAvailable})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label htmlFor="po-amount" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Amount ({activePayoutSourceAccount?.currency})
                </label>
                <input
                  id="po-amount"
                  type="text"
                  inputMode="decimal"
                  required
                  value={payoutAmount}
                  onChange={(e) => setPayoutAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label htmlFor="po-country" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Destination Country {payoutDestType === 'BANK_ACCOUNT' ? '/ Rail' : ''}
                </label>
                <select
                  id="po-country"
                  value={payoutCountryCode}
                  disabled={connectCountriesLoading && connectCountries.length === 0}
                  onChange={(e) => {
                    const nextCode = e.target.value;
                    setPayoutCountryCode(nextCode);
                    setPayoutProvider('');
                    setPayoutBankCode('');
                    setPayoutBankSlug('');
                    setPayoutMomoProviderId('');
                    setPayoutMomoResolution(null);
                    setPayoutMomoResolveError(null);
                  }}
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg bg-white text-slate-900 disabled:bg-slate-50"
                >
                  {connectCountriesLoading && connectCountries.length === 0 ? (
                    <option value="">Loading destination countries...</option>
                  ) : (
                    <>
                      <optgroup label={`Africa Directory (${connectCountries.length} Countries)`}>
                        {connectCountries
                          .filter((c) =>
                            payoutDestType === 'MOBILE_MONEY' ? c.mobile_money_available : c.banks_available
                          )
                          .map((c) => (
                            <option key={c.code} value={c.code}>
                              {c.name} ({c.currency}) ·{' '}
                              {payoutDestType === 'MOBILE_MONEY'
                                ? `${c.mobile_money_provider_count} MoMo`
                                : `${c.bank_count} banks`}
                            </option>
                          ))}
                      </optgroup>
                      {payoutDestType === 'BANK_ACCOUNT' && (
                        <optgroup label="Global Rails">
                          <option value="INTL">International Bank Transfer (SWIFT / IBAN / ACH)</option>
                        </optgroup>
                      )}
                    </>
                  )}
                </select>
                {connectCountriesError && (
                  <p className="text-[11px] text-red-600 mt-1">{connectCountriesError}</p>
                )}
              </div>

              {payoutDestType === 'BANK_ACCOUNT' ? (
                <>
                  {payoutCountryCode && payoutCountryCode !== 'INTL' && (
                    <div>
                      <label htmlFor="po-bank-select" className="block text-xs font-medium text-slate-700 mb-1.5">
                        Verified Bank Directory
                      </label>
                      <select
                        id="po-bank-select"
                        value={payoutBankSlug}
                        disabled={payoutProvidersLoading || !payoutCountryCode}
                        onChange={(e) => {
                          const slug = e.target.value;
                          setPayoutBankSlug(slug);
                          if (slug === 'OTHER') {
                            setPayoutProvider('');
                            setPayoutBankCode('');
                            return;
                          }
                          const found = payoutBanks.find((b) => b.slug === slug);
                          if (found) {
                            setPayoutProvider(found.name);
                            setPayoutBankCode(found.code || '');
                          }
                        }}
                        className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg bg-white text-slate-900 disabled:bg-slate-50"
                      >
                        {payoutProvidersLoading ? (
                          <option value="">Loading verified banks...</option>
                        ) : (
                          <>
                            {payoutBanks.map((bank) => (
                              <option key={bank.slug} value={bank.slug}>
                                {bank.name} ({bank.code})
                              </option>
                            ))}
                            <option value="OTHER">
                              Other Bank in {payoutSelectedCountry?.name || payoutCountryCode}
                            </option>
                          </>
                        )}
                      </select>
                      {payoutProvidersError ? (
                        <p className="text-[11px] text-red-600 mt-1">{payoutProvidersError}</p>
                      ) : payoutSelectedBank ? (
                        <div className="mt-1.5 flex items-center gap-2 text-[11px] text-slate-500">
                          {payoutSelectedBank.logo_url && (
                            <img
                              src={payoutSelectedBank.logo_url}
                              alt=""
                              className="w-5 h-5 rounded object-contain bg-white border border-slate-200 p-0.5 shrink-0"
                              onError={(e) => {
                                e.currentTarget.style.display = 'none';
                              }}
                            />
                          )}
                          <p className="min-w-0">
                            <span className="capitalize">{payoutSelectedBank.type} bank</span>
                            {payoutSelectedBank.brand_domain ? ` · ${payoutSelectedBank.brand_domain}` : ''}
                            {payoutSelectedBank.ussd ? ` · USSD ${payoutSelectedBank.ussd}` : ''}
                          </p>
                        </div>
                      ) : null}
                    </div>
                  )}

                  <div>
                    <label htmlFor="po-bank" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Destination Bank Name
                    </label>
                    <input
                      id="po-bank"
                      type="text"
                      required
                      value={payoutProvider}
                      onChange={(e) => {
                        setPayoutProvider(e.target.value);
                        if (payoutSelectedBank && e.target.value !== payoutSelectedBank.name) {
                          setPayoutBankSlug('OTHER');
                        }
                      }}
                      placeholder="Select bank above or enter bank name"
                      className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="po-account" className="block text-xs font-medium text-slate-700 mb-1.5">
                        Account Number / IBAN
                      </label>
                      <input
                        id="po-account"
                        type="text"
                        required
                        value={payoutMaskedAcc}
                        onChange={(e) => setPayoutMaskedAcc(e.target.value)}
                        placeholder="Recipient account number"
                        className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label htmlFor="po-bank-code" className="block text-xs font-medium text-slate-700 mb-1.5">
                        Bank Code / SWIFT
                      </label>
                      <input
                        id="po-bank-code"
                        type="text"
                        value={payoutBankCode}
                        onChange={(e) => setPayoutBankCode(e.target.value)}
                        placeholder={payoutSelectedBank?.code || 'Sort code / SWIFT'}
                        className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono uppercase border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label htmlFor="po-momo-provider" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Mobile Money Operator
                    </label>
                    <select
                      id="po-momo-provider"
                      value={payoutMomoProviderId}
                      disabled={payoutProvidersLoading || payoutMomoProviders.length === 0}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setPayoutMomoProviderId(nextId);
                        const match = payoutMomoProviders.find((p) => p.id === nextId);
                        if (match) setPayoutProvider(match.name);
                      }}
                      className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg bg-white text-slate-900 disabled:bg-slate-50"
                    >
                      {payoutProvidersLoading ? (
                        <option value="">Loading operators...</option>
                      ) : payoutMomoProviders.length === 0 ? (
                        <option value="">No mobile money operators listed</option>
                      ) : (
                        payoutMomoProviders.map((prov) => (
                          <option key={prov.id} value={prov.id}>
                            {prov.name} ({prov.currency})
                          </option>
                        ))
                      )}
                    </select>
                    {payoutProvidersError ? (
                      <p className="text-[11px] text-red-600 mt-1">{payoutProvidersError}</p>
                    ) : payoutSelectedMomo ? (
                      <p className="text-[11px] text-slate-500 mt-1">
                        {payoutSelectedMomo.operator}
                        {payoutSelectedMomo.ussd_code ? ` · USSD ${payoutSelectedMomo.ussd_code}` : ''}
                        {payoutSelectedMomo.msisdn_prefixes && payoutSelectedMomo.msisdn_prefixes.length > 0
                          ? ` · Prefixes: ${payoutSelectedMomo.msisdn_prefixes.join(', ')}`
                          : ''}
                      </p>
                    ) : null}
                  </div>

                  <div>
                    <label htmlFor="po-momo-phone" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Mobile Money Number
                    </label>
                    <div className="flex">
                      {payoutSelectedCountry?.calling_code && (
                        <span className="inline-flex items-center px-3 text-xs font-mono font-semibold text-slate-700 bg-slate-100 border border-r-0 border-slate-300 rounded-l-lg">
                          {payoutSelectedCountry.calling_code}
                        </span>
                      )}
                      <input
                        id="po-momo-phone"
                        type="tel"
                        required
                        value={payoutMaskedAcc}
                        onChange={(e) => setPayoutMaskedAcc(e.target.value)}
                        placeholder={
                          payoutSelectedCountry?.calling_code
                            ? `Local or ${payoutSelectedCountry.calling_code} number`
                            : 'Recipient wallet phone number'
                        }
                        className={`w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono border border-slate-300 ${
                          payoutSelectedCountry?.calling_code ? 'rounded-r-lg' : 'rounded-lg'
                        }`}
                      />
                    </div>
                    {payoutMomoResolveError ? (
                      <p data-testid="biz-momo-resolve-error" className="text-[11px] text-red-600 mt-1">
                        {payoutMomoResolveError}
                      </p>
                    ) : payoutMomoResolution ? (
                      <p
                        data-testid="biz-momo-resolve-hint"
                        className={`text-[11px] mt-1 ${
                          payoutMomoResolution.confidence === 'prefix_match'
                            ? 'text-emerald-700'
                            : 'text-slate-500'
                        }`}
                      >
                        {payoutMomoResolution.confidence === 'prefix_match' && payoutMomoResolution.matches.length > 0
                          ? `Prefix ${payoutMomoResolution.matched_prefix} matches ${payoutMomoResolution.matches.map((m) => m.name).join(' / ')} (${payoutMomoResolution.country_name})`
                          : `Valid ${payoutMomoResolution.country_name} number (${payoutMomoResolution.normalized_phone})`}
                      </p>
                    ) : null}
                  </div>
                </>
              )}

              <div>
                <label htmlFor="po-dest-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Recipient / Beneficiary Name
                </label>
                <input
                  id="po-dest-name"
                  type="text"
                  required
                  value={payoutDestName}
                  onChange={(e) => setPayoutDestName(e.target.value)}
                  placeholder="Recipient full name or business entity"
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <button
                type="submit"
                disabled={submitting || !perms.canInitiatePayout}
                className="w-full py-2.5 px-4 min-h-[44px] text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 rounded-xl"
              >
                {perms.canInitiatePayout ? 'Submit Payout' : 'Read-Only Access'}
              </button>
            </form>
          </div>

          <div className="lg:col-span-2 p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Payouts &amp; Team Approvals</h2>
            <div className="divide-y divide-slate-100">
              {snapshot.payouts.length === 0 ? (
                <div className="py-8 text-center text-sm text-slate-500">
                  No payouts recorded yet. Submit a bank payout on the left.
                </div>
              ) : (
                snapshot.payouts.map((po) => {
                  const isConfirmingCancel = confirmDeleteId === `po:${po.id}`;
                  return (
                    <div key={po.id} className="py-4 space-y-2.5">
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900">{po.destinationName}</div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            {po.destinationProvider} · {po.destinationAccountMasked}
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            Requested by {po.initiatedBy} · {formatStatus(po.status)}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <span className="font-mono font-bold text-sm text-slate-900 mr-1">{po.formattedAmount}</span>
                          {po.status === 'PENDING_APPROVAL' ? (
                            <div className="flex flex-wrap items-center gap-2">
                              {perms.canApprovePayout ? (
                                <>
                                  <button
                                    type="button"
                                    disabled={submitting}
                                    onClick={() => handleApproveDualPayout(po.id)}
                                    className="px-3.5 py-2 min-h-[38px] text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
                                  >
                                    Approve
                                  </button>
                                  <button
                                    type="button"
                                    disabled={submitting}
                                    onClick={() => handleRejectDualPayout(po.id)}
                                    className="px-3 py-2 min-h-[38px] text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 rounded-lg"
                                  >
                                    Reject
                                  </button>
                                </>
                              ) : (
                                <span className="text-xs font-medium text-amber-700">Needs Owner/Admin</span>
                              )}
                              {perms.canInitiatePayout && (
                                <button
                                  type="button"
                                  aria-label={`Delete pending payout ${po.destinationName}`}
                                  onClick={() => setConfirmDeleteId(isConfirmingCancel ? null : `po:${po.id}`)}
                                  className="px-2.5 py-2 min-h-[38px] text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg inline-flex items-center gap-1"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  Cancel
                                </button>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs font-medium text-slate-500">{formatStatus(po.status)}</span>
                          )}
                        </div>
                      </div>
                      {isConfirmingCancel && (
                        <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 flex items-center justify-between gap-2 text-xs">
                          <span className="text-red-800 font-medium">Cancel this pending payout and release the hold?</span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={submitting}
                              onClick={() => handleCancelPendingPayout(po.id)}
                              className="px-2.5 py-1 font-semibold text-white bg-red-600 hover:bg-red-700 rounded-md"
                            >
                              Confirm Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 font-medium text-slate-700 bg-white border border-slate-200 rounded-md"
                            >
                              Keep
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* 6. REFUNDS (/business/refunds) */}
      {subRoute === '/business/refunds' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Issue Customer Refund</h2>
            <p className="text-xs text-slate-500">
              Select a completed customer payment to return the full amount cleanly to their account.
            </p>
            <form onSubmit={handleIssueRefund} className="space-y-4">
              <div>
                <label htmlFor="refund-tx-select" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Completed Payment
                </label>
                <select
                  id="refund-tx-select"
                  value={refundTxId}
                  onChange={(e) => setRefundTxId(e.target.value)}
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {succeededPayments.length === 0 ? (
                    <option value="">No refundable payments available</option>
                  ) : (
                    succeededPayments.map((tx) => (
                      <option key={tx.id} value={tx.id}>
                        {tx.reference} — {tx.formattedAmount} ({tx.description.slice(0, 24)})
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div>
                <label htmlFor="refund-reason" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Reason
                </label>
                <input
                  id="refund-reason"
                  type="text"
                  value={refundReason}
                  onChange={(e) => setRefundReason(e.target.value)}
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <button
                type="submit"
                disabled={submitting || succeededPayments.length === 0 || !perms.canIssueRefund}
                className="w-full py-2.5 px-4 min-h-[44px] text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 rounded-xl"
              >
                {perms.canIssueRefund ? 'Send Refund' : 'Read-Only Access'}
              </button>
            </form>
          </div>

          <div className="lg:col-span-2 p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Refund History</h2>
            {refundHistory.length === 0 ? (
              <div className="p-8 text-center border border-dashed border-slate-200 rounded-xl text-sm text-slate-500">
                No refunds have been issued yet. Refunds you process will appear here immediately.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {refundHistory.map((tx) => (
                  <div key={tx.id} className="py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900">{tx.description}</div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {new Date(tx.createdAt).toLocaleDateString()} · {tx.reference} · {formatStatus(tx.status)}
                      </div>
                    </div>
                    <span className="font-mono font-bold text-sm text-slate-900 shrink-0">
                      {tx.formattedAmount}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 7. PAYMENT LINKS (/business/payment-links) */}
      {subRoute === '/business/payment-links' && (() => {
        const businessLinks = snapshot.paymentLinks.filter((l) => l.ownerType === 'BUSINESS');
        const previewSlug =
          bizLinkTitle
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .slice(0, 36) || 'invoice-link';
        const activeLink =
          businessLinks.find((l) => l.id === selectedBizLinkId) ||
          businessLinks[0] ||
          null;
        const showDraftBizLink = bizLinkPreviewSource === 'draft' || !activeLink;
        const isEditingActiveBizLink =
          !showDraftBizLink && !!activeLink && editingLinkId === activeLink.id;
        const formatBizLinkAmt = (curr: string, raw: string) => {
          const num = Number.parseFloat(raw.replace(/[^0-9.]/g, ''));
          const sym =
            curr === 'GHS' ? 'GH₵' : curr === 'USD' ? '$' : curr === 'EUR' ? '€' : curr === 'GBP' ? '£' : `${curr} `;
          return Number.isFinite(num)
            ? `${sym}${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
            : `${sym}0.00`;
        };
        const isMobileLinkPreview = paymentLinkPreviewDevice === 'mobile';
        const activeLinkPath = showDraftBizLink
          ? `/pay/${previewSlug}`
          : extractAppPayPath(activeLink.urlSlug);
        const activeLinkFullUrl = buildAppDomainUrl(activeLinkPath);
        const resolvedLinkBrandName = showDraftBizLink
          ? bizLinkCustomBrand.trim() ||
            (showLinkBranding ? bizPaymentLinkBrandName.trim() : '') ||
            business?.paymentLinkBrandName ||
            business?.displayName ||
            'Business Payment Link'
          : isEditingActiveBizLink
          ? editLinkCustomBrand.trim() ||
            (showLinkBranding ? bizPaymentLinkBrandName.trim() : '') ||
            business?.paymentLinkBrandName ||
            business?.displayName ||
            'Business Payment Link'
          : activeLink.customBrandName ||
            (showLinkBranding ? bizPaymentLinkBrandName.trim() : '') ||
            business?.paymentLinkBrandName ||
            business?.displayName ||
            'Business Payment Link';
        const resolvedLinkIcon = showLinkBranding
          ? bizCheckoutIcon
          : activeLink?.brandIcon || business?.checkoutIcon || 'initials';
        const resolvedLinkAccent = showLinkBranding
          ? bizCheckoutAccentColor
          : activeLink?.brandAccentColor || business?.checkoutAccentColor || 'blue';
        const resolvedLinkLogoUrl = showLinkBranding
          ? bizCustomLogoUrl.trim() || undefined
          : activeLink?.customLogoUrl || business?.customLogoUrl;
        const resolvedLinkShowPoweredBy = showLinkBranding
          ? bizShowPoweredBy
          : activeLink?.showPoweredBy ?? business?.showPoweredBy ?? true;
        const resolvedLinkPoweredByLabel = showLinkBranding
          ? bizPoweredByLabel.trim() || 'Looma Pay'
          : activeLink?.poweredByLabel || business?.poweredByLabel || 'Looma Pay';
        const resolvedLinkPhone = showLinkBranding
          ? bizContactPhone.trim() || undefined
          : activeLink?.contactPhone || business?.contactPhone;
        const resolvedLinkEmail = showLinkBranding
          ? bizContactEmail.trim() || undefined
          : activeLink?.contactEmail || business?.contactEmail;
        const previewAmountDisplay = showDraftBizLink
          ? formatBizLinkAmt(primaryMerchantAcc.currency, bizLinkAmount)
          : isEditingActiveBizLink
          ? formatBizLinkAmt(activeLink.currency, editLinkAmount)
          : activeLink.formattedAmount;
        const previewTitleDisplay = showDraftBizLink
          ? bizLinkTitle.trim() || 'Payment Request'
          : isEditingActiveBizLink
          ? editLinkTitle.trim() || 'Payment Request'
          : activeLink.title;
        const previewDescDisplay = showDraftBizLink
          ? bizLinkDesc
          : isEditingActiveBizLink
          ? editLinkDesc
          : activeLink.description;

        return (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Studio: Create Payment Link */}
            <div className="lg:col-span-5 p-6 bg-white rounded-2xl border border-slate-200 space-y-5">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Create Payment Link</h2>
                <p className="text-xs text-slate-500 mt-1">
                  Shareable hosted URL to collect payment anywhere. Settles into {primaryMerchantAcc.label}.
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                <div className="text-[11px] font-medium text-slate-500">App-domain link preview</div>
                <div className="text-xs font-mono text-blue-700 break-all">
                  {formatDisplayDomainUrl(`/pay/${previewSlug}`)}
                </div>
              </div>

              <form onSubmit={handleCreateBusinessPaymentLink} className="space-y-4">
                <div>
                  <label htmlFor="biz-link-title" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Title
                  </label>
                  <input
                    id="biz-link-title"
                    type="text"
                    value={bizLinkTitle}
                    onChange={(e) => {
                      setBizLinkTitle(e.target.value);
                      setBizLinkPreviewSource('draft');
                    }}
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="biz-link-brand" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Custom Display Name <span className="text-slate-400 font-normal">(optional)</span>
                  </label>
                  <input
                    id="biz-link-brand"
                    type="text"
                    value={bizLinkCustomBrand}
                    onChange={(e) => {
                      setBizLinkCustomBrand(e.target.value);
                      setBizLinkPreviewSource('draft');
                    }}
                    placeholder={business?.paymentLinkBrandName || business?.displayName || 'e.g. Accra Roasters Events'}
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="biz-link-amount" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Amount ({primaryMerchantAcc.currency})
                  </label>
                  <input
                    id="biz-link-amount"
                    type="text"
                    inputMode="decimal"
                    value={bizLinkAmount}
                    onChange={(e) => {
                      setBizLinkAmount(e.target.value);
                      setBizLinkPreviewSource('draft');
                    }}
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="biz-link-desc" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Description
                  </label>
                  <input
                    id="biz-link-desc"
                    type="text"
                    value={bizLinkDesc}
                    onChange={(e) => {
                      setBizLinkDesc(e.target.value);
                      setBizLinkPreviewSource('draft');
                    }}
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting || role === 'VIEWER'}
                  className="w-full py-2.5 px-4 min-h-[44px] text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 rounded-xl transition-colors"
                >
                  {role === 'VIEWER' ? 'Read-Only Access' : 'Create Payment Link'}
                </button>
              </form>
            </div>

            {/* Right Column: Live Payment Link Preview Studio + Links Directory */}
            <div className="lg:col-span-7 space-y-6">
              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                {/* Preview Toolbar */}
                <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-slate-900">Payment Link Live Preview</span>
                      {showDraftBizLink && (
                        <span className="px-1.5 py-0.5 text-[10px] font-medium bg-blue-50 text-blue-700 rounded">
                          Draft Preview
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 truncate">
                      {formatDisplayDomainUrl(activeLinkPath)}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {showDraftBizLink && activeLink && (
                      <button
                        type="button"
                        onClick={() => setBizLinkPreviewSource('saved')}
                        className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                      >
                        View Saved
                      </button>
                    )}
                    <div
                      role="group"
                      aria-label="Payment link preview viewport"
                      className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg border border-slate-200/70"
                    >
                      <button
                        type="button"
                        aria-label="Desktop payment link preview"
                        aria-pressed={paymentLinkPreviewDevice === 'desktop'}
                        onClick={() => setPaymentLinkPreviewDevice('desktop')}
                        className={`px-2.5 py-1.5 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 transition-colors ${
                          paymentLinkPreviewDevice === 'desktop'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-500 hover:text-slate-900'
                        }`}
                      >
                        <Monitor className="w-3.5 h-3.5" />
                        <span>Desktop</span>
                      </button>
                      <button
                        type="button"
                        aria-label="Mobile payment link preview"
                        aria-pressed={paymentLinkPreviewDevice === 'mobile'}
                        onClick={() => setPaymentLinkPreviewDevice('mobile')}
                        className={`px-2.5 py-1.5 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 transition-colors ${
                          paymentLinkPreviewDevice === 'mobile'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-500 hover:text-slate-900'
                        }`}
                      >
                        <Smartphone className="w-3.5 h-3.5" />
                        <span>Mobile</span>
                      </button>
                    </div>
                    {perms.canChangePayoutDestination && (
                      <button
                        type="button"
                        aria-expanded={showLinkBranding}
                        onClick={() => setShowLinkBranding((prev) => !prev)}
                        className={`px-2.5 py-1.5 min-h-[34px] text-xs font-semibold rounded-lg border inline-flex items-center gap-1.5 transition-colors ${
                          showLinkBranding
                            ? 'bg-blue-50 border-blue-200 text-blue-700'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <Palette className="w-3.5 h-3.5" />
                        <span>Branding</span>
                      </button>
                    )}
                    {!showDraftBizLink && activeLink && (
                      <button
                        type="button"
                        onClick={() => onNavigate(activeLinkPath)}
                        className="px-3 py-1.5 min-h-[34px] text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg inline-flex items-center gap-1.5 transition-colors"
                      >
                        <span>Open Page</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Owner Live Payment Link Branding Editor */}
                {showLinkBranding && perms.canChangePayoutDestination && (
                  <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 space-y-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-slate-900">
                          Payment Link Branding (Owner Controls)
                        </div>
                        <p className="text-[11px] text-slate-500">
                          Set the default display name, icon, and color shown on your shareable payment links.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowLinkBranding(false)}
                        aria-label="Close payment link branding panel"
                        className="p-1 text-slate-400 hover:text-slate-700 rounded-md"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="plink-brand-name" className="block text-[11px] font-medium text-slate-700 mb-1">
                          Payment Link Display Name
                        </label>
                        <input
                          id="plink-brand-name"
                          type="text"
                          value={bizPaymentLinkBrandName}
                          onChange={(e) => setBizPaymentLinkBrandName(e.target.value)}
                          placeholder={business?.displayName || 'Your Brand Name'}
                          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                      </div>
                      <div>
                        <span className="block text-[11px] font-medium text-slate-700 mb-1">Icon Color</span>
                        <div className="flex items-center gap-2 pt-1">
                          {CHECKOUT_ACCENT_OPTIONS.map((opt) => (
                            <button
                              key={opt.key}
                              type="button"
                              aria-label={`Link color ${opt.label}`}
                              aria-pressed={bizCheckoutAccentColor === opt.key}
                              onClick={() => setBizCheckoutAccentColor(opt.key)}
                              className={`w-6 h-6 rounded-full ${opt.swatchClass} transition-transform ${
                                bizCheckoutAccentColor === opt.key
                                  ? 'ring-2 ring-offset-2 ring-blue-600 scale-110'
                                  : 'opacity-80 hover:opacity-100'
                              }`}
                            />
                          ))}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {CHECKOUT_ICON_OPTIONS.map((opt) => {
                        const selected = bizCheckoutIcon === opt.key;
                        return (
                          <button
                            key={opt.key}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => setBizCheckoutIcon(opt.key)}
                            className={`px-2.5 py-1.5 text-[11px] font-medium rounded-lg border inline-flex items-center gap-1.5 transition-colors ${
                              selected
                                ? 'bg-blue-50 border-blue-600 text-blue-700'
                                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            {opt.key === 'initials' ? (
                              <span className="font-bold text-[10px]">AB</span>
                            ) : (
                              renderCheckoutIconGlyph(opt.key, 'w-3.5 h-3.5')
                            )}
                            <span>{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="plink-brand-logo" className="block text-[11px] font-medium text-slate-700 mb-1">
                          Custom Logo URL (HTTPS or Upload)
                        </label>
                        <div className="flex items-center gap-1.5">
                          <input
                            id="plink-brand-logo"
                            type="url"
                            value={bizCustomLogoUrl.startsWith('data:') ? '' : bizCustomLogoUrl}
                            onChange={(e) => setBizCustomLogoUrl(e.target.value)}
                            placeholder="https://example.com/logo.png"
                            className="flex-1 min-w-0 px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                          />
                          <label className="px-2.5 py-2 text-[11px] font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer inline-flex items-center gap-1 shrink-0">
                            <Upload className="w-3 h-3" />
                            <span>Upload</span>
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp,image/gif"
                              onChange={handleLogoFileUpload}
                              className="sr-only"
                            />
                          </label>
                          {bizCustomLogoUrl && (
                            <button
                              type="button"
                              onClick={() => setBizCustomLogoUrl('')}
                              className="px-2 py-2 text-[11px] font-medium text-red-600 hover:bg-red-50 rounded-lg shrink-0"
                            >
                              Clear
                            </button>
                          )}
                        </div>
                      </div>
                      <div>
                        <label htmlFor="plink-powered-by" className="block text-[11px] font-medium text-slate-700 mb-1">
                          Powered By Attribution
                        </label>
                        <div className="flex items-center gap-2">
                          <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-700 shrink-0 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={bizShowPoweredBy}
                              onChange={(e) => setBizShowPoweredBy(e.target.checked)}
                              className="w-3.5 h-3.5 rounded border-slate-300 text-blue-600"
                            />
                            <span>Show</span>
                          </label>
                          <input
                            id="plink-powered-by"
                            type="text"
                            value={bizPoweredByLabel}
                            onChange={(e) => setBizPoweredByLabel(e.target.value)}
                            disabled={!bizShowPoweredBy}
                            placeholder="Looma Pay"
                            className="flex-1 min-w-0 px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                          />
                        </div>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="plink-contact-phone" className="block text-[11px] font-medium text-slate-700 mb-1">
                          Contact Mobile (optional)
                        </label>
                        <input
                          id="plink-contact-phone"
                          type="tel"
                          value={bizContactPhone}
                          onChange={(e) => setBizContactPhone(e.target.value)}
                          placeholder="+233 24 000 0000"
                          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                        />
                      </div>
                      <div>
                        <label htmlFor="plink-contact-email" className="block text-[11px] font-medium text-slate-700 mb-1">
                          Contact Email (optional)
                        </label>
                        <input
                          id="plink-contact-email"
                          type="email"
                          value={bizContactEmail}
                          onChange={(e) => setBizContactEmail(e.target.value)}
                          placeholder="support@yourstore.com"
                          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                        />
                      </div>
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => handleSaveBusinessSettings()}
                        className="px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 rounded-lg"
                      >
                        Save Branding
                      </button>
                    </div>
                  </div>
                )}

                {/* Desktop vs Mobile Preview Stage */}
                <div
                  data-link-preview-mode={paymentLinkPreviewDevice}
                  className="p-4 sm:p-5 bg-slate-100/75 overflow-x-auto"
                >
                  <div
                    className={
                      isMobileLinkPreview
                        ? 'w-[340px] max-w-full mx-auto bg-white rounded-[28px] border-[4px] border-slate-900 shadow-sm overflow-hidden'
                        : 'w-full min-w-[540px] bg-white rounded-xl border border-slate-200/90 shadow-xs overflow-hidden'
                    }
                  >
                    {isMobileLinkPreview ? (
                      <div className="px-4 pt-2.5 pb-2 bg-slate-900 text-white">
                        <div className="flex items-center justify-between text-[10px] font-medium">
                          <span className="font-mono">9:41</span>
                          <span className="w-16 h-3.5 rounded-full bg-slate-800 border border-slate-700" aria-hidden="true" />
                          <span className="text-slate-300">5G · 100%</span>
                        </div>
                        <div className="mt-2 pt-1.5 border-t border-slate-800 flex items-center justify-between text-[10px] text-slate-300">
                          <span className="inline-flex items-center gap-1 truncate">
                            <Lock className="w-3 h-3 text-emerald-400 shrink-0" />
                            <span className="font-mono truncate">{activeLinkPath}</span>
                          </span>
                          <span className="font-semibold text-blue-400 shrink-0">Mobile Link</span>
                        </div>
                      </div>
                    ) : (
                      <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-1.5" aria-hidden="true">
                          <span className="w-2.5 h-2.5 rounded-full bg-slate-300" />
                          <span className="w-2.5 h-2.5 rounded-full bg-slate-300" />
                          <span className="w-2.5 h-2.5 rounded-full bg-slate-300" />
                        </div>
                        <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-mono text-slate-500 truncate max-w-[260px]">
                          <Lock className="w-2.5 h-2.5 text-slate-400 shrink-0" />
                          <span className="truncate">{formatDisplayDomainUrl(activeLinkPath)}</span>
                        </div>
                        <span className="text-[10px] font-medium text-slate-400">Looma Link</span>
                      </div>
                    )}

                    {/* Surface Layout: Desktop 2-Column with QR vs Mobile Single-Column Express Card */}
                    <div className={isMobileLinkPreview ? 'flex flex-col' : 'grid grid-cols-12'}>
                      {/* Recipient & Request Column */}
                      <div
                        className={`${
                          isMobileLinkPreview
                            ? 'p-5 text-center border-b border-slate-200'
                            : 'col-span-5 p-5 border-r border-slate-200 bg-slate-50/70 flex flex-col justify-between gap-4'
                        }`}
                      >
                        <div className={isMobileLinkPreview ? 'space-y-2.5 flex flex-col items-center' : 'space-y-3'}>
                          <div className={isMobileLinkPreview ? 'flex flex-col items-center gap-2' : 'flex items-center gap-2.5'}>
                            <CheckoutBrandBadge
                              name={resolvedLinkBrandName}
                              icon={resolvedLinkIcon}
                              accent={resolvedLinkAccent}
                              logoUrl={resolvedLinkLogoUrl}
                              size={isMobileLinkPreview ? 'md' : 'sm'}
                            />
                            <div className={isMobileLinkPreview ? 'text-center' : 'min-w-0'}>
                              <div className="text-xs font-semibold text-slate-900 truncate">
                                {resolvedLinkBrandName}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                Shareable Payment Link
                              </div>
                              {(resolvedLinkPhone || resolvedLinkEmail) && (
                                <div className="text-[10px] text-slate-500 mt-0.5 space-x-2">
                                  {resolvedLinkPhone && <span>{resolvedLinkPhone}</span>}
                                  {resolvedLinkEmail && <span>{resolvedLinkEmail}</span>}
                                </div>
                              )}
                            </div>
                          </div>

                          <div>
                            <div className="text-2xl font-bold font-mono tabular-nums tracking-tight text-slate-900">
                              {previewAmountDisplay}
                            </div>
                            <div className="text-xs font-semibold text-slate-900 mt-1.5">
                              {previewTitleDisplay}
                            </div>
                            {previewDescDisplay && (
                              <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                                {previewDescDisplay}
                              </p>
                            )}
                          </div>
                        </div>

                        {!isMobileLinkPreview && (
                          <div className="pt-3 border-t border-slate-200 flex items-center gap-3">
                            <div className="p-1 bg-white border border-slate-200 rounded-lg shrink-0">
                              <QrCodeSvg value={activeLinkFullUrl} size={64} label={`QR for ${previewTitleDisplay}`} />
                            </div>
                            <div className="min-w-0 space-y-0.5 text-[11px] text-slate-500">
                              <div className="font-semibold text-slate-800">Scan to pay</div>
                              <div className="leading-snug">Share link or QR via WhatsApp, SMS, or email.</div>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Express Payment Column */}
                      <div className={isMobileLinkPreview ? 'p-4 space-y-3.5' : 'col-span-7 p-5 space-y-4 flex flex-col justify-center'}>
                        <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl">
                          {(['MOMO', 'CARD', 'LOOMA'] as const).map((railId) => (
                            <button
                              key={railId}
                              type="button"
                              onClick={() => setPaymentLinkPreviewRail(railId)}
                              className={`py-1.5 px-2 text-[11px] font-semibold rounded-lg transition-colors ${
                                paymentLinkPreviewRail === railId
                                  ? 'bg-white text-slate-900 shadow-xs'
                                  : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              {railId === 'MOMO' ? 'MoMo' : railId === 'CARD' ? 'Card' : 'Looma'}
                            </button>
                          ))}
                        </div>

                        <div className="space-y-2.5 text-xs">
                          <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 font-mono text-slate-700">
                            {paymentLinkPreviewRail === 'MOMO'
                              ? '+233 24 891 4402 · MTN MoMo'
                              : paymentLinkPreviewRail === 'CARD'
                              ? '4242 •••• •••• 4242 · 3-D Secure'
                              : 'customer@looma.com · Looma Wallet'}
                          </div>
                          <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-slate-500">
                            Payer full name
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={submitting || showDraftBizLink || !activeLink?.active}
                          onClick={() => !showDraftBizLink && activeLink && handleCollectBusinessLink(activeLink.id)}
                          className="w-full py-2.5 px-4 min-h-[42px] text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 rounded-xl transition-colors"
                        >
                          {showDraftBizLink
                            ? `Pay ${previewAmountDisplay}`
                            : activeLink?.active
                            ? `Test Pay ${previewAmountDisplay}`
                            : 'Link Paused'}
                        </button>
                        <div className="text-[11px] text-slate-400 text-center">
                          No customer fee
                          {resolvedLinkShowPoweredBy ? ` · Powered by ${resolvedLinkPoweredByLabel}` : ''}
                        </div>
                      </div>
                    </div>

                    {isMobileLinkPreview && (
                      <div className="py-2 bg-white flex justify-center border-t border-slate-100" aria-hidden="true">
                        <span className="w-24 h-1 rounded-full bg-slate-300" />
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Active Business Payment Links Directory */}
              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-slate-900">Payment Links</h2>
                  <span className="text-xs text-slate-500">
                    {businessLinks.length} {businessLinks.length === 1 ? 'link' : 'links'}
                  </span>
                </div>

                {businessLinks.length === 0 ? (
                  <div className="p-10 text-center text-sm text-slate-500">
                    No business payment links yet. Create one on the left to publish a live payment page.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200">
                    {businessLinks.map((link) => {
                      const isEditing = editingLinkId === link.id;
                      const isConfirmingDel = confirmDeleteId === `blink:${link.id}`;
                      const isQrOpen = expandedQrLinkId === link.id;
                      const isPreviewSelected = activeLink?.id === link.id;
                      const relPath = extractAppPayPath(link.urlSlug);
                      const fullUrl = buildAppDomainUrl(relPath);
                      const displayUrl = formatDisplayDomainUrl(relPath);

                      return (
                        <div
                          key={link.id}
                          className={`p-6 space-y-3 transition-colors ${
                            isPreviewSelected ? 'bg-blue-50/35' : ''
                          }`}
                        >
                          {isEditing ? (
                            <div className="space-y-3">
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                <input
                                  type="text"
                                  aria-label="Edit business link title"
                                  value={editLinkTitle}
                                  onChange={(e) => setEditLinkTitle(e.target.value)}
                                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                                  placeholder="Title"
                                />
                                <input
                                  type="text"
                                  aria-label="Edit business link custom display name"
                                  value={editLinkCustomBrand}
                                  onChange={(e) => setEditLinkCustomBrand(e.target.value)}
                                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                                  placeholder="Custom display name (optional)"
                                />
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  aria-label="Edit business link amount"
                                  value={editLinkAmount}
                                  onChange={(e) => setEditLinkAmount(e.target.value)}
                                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white"
                                  placeholder="Amount"
                                />
                                <input
                                  type="text"
                                  aria-label="Edit business link description"
                                  value={editLinkDesc}
                                  onChange={(e) => setEditLinkDesc(e.target.value)}
                                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                                  placeholder="Description"
                                />
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={submitting}
                                  onClick={() => handleUpdateBusinessLink(link.id)}
                                  className="px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
                                >
                                  Save Changes
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingLinkId(null)}
                                  className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          ) : (
                            <>
                              <div className="flex items-start justify-between gap-3">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedBizLinkId(link.id);
                                    setBizLinkPreviewSource('saved');
                                  }}
                                  className="min-w-0 flex-1 text-left"
                                >
                                  <div className="font-semibold text-sm text-slate-900">{link.title}</div>
                                  <div className="text-xs text-slate-500 mt-0.5">
                                    <span className={link.active ? 'text-emerald-700 font-medium' : 'text-amber-700 font-medium'}>
                                      {link.active ? 'Active' : 'Paused'}
                                    </span>{' '}
                                    · {link.collectionsCount}{' '}
                                    {link.collectionsCount === 1 ? 'payment' : 'payments'} · {link.currency}
                                    {link.customBrandName && (
                                      <>
                                        {' '}· Brand: <span className="text-slate-700 font-medium">{link.customBrandName}</span>
                                      </>
                                    )}
                                  </div>
                                  {link.description && (
                                    <p className="text-xs text-slate-600 mt-1">{link.description}</p>
                                  )}
                                </button>
                                <span className="font-mono tabular-nums font-bold text-base text-slate-900 whitespace-nowrap">
                                  {link.formattedAmount}
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                <button
                                  type="button"
                                  onClick={() => onNavigate(relPath)}
                                  className="text-xs font-mono text-blue-600 hover:text-blue-700 hover:underline break-all text-left"
                                >
                                  {displayUrl}
                                </button>
                              </div>

                              {isQrOpen && (
                                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row items-center gap-4">
                                  <div className="p-1.5 bg-white border border-slate-200 rounded-xl shrink-0">
                                    <QrCodeSvg value={fullUrl} size={108} label={`QR code for ${link.title}`} />
                                  </div>
                                  <div className="min-w-0 flex-1 space-y-2 text-center sm:text-left">
                                    <div className="text-xs font-semibold text-slate-900">
                                      Hosted payment page QR
                                    </div>
                                    <div className="text-xs font-mono text-slate-600 break-all">{fullUrl}</div>
                                    <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          navigator.clipboard?.writeText(fullUrl).catch(() => {});
                                          setCopiedLinkId(link.id);
                                          setTimeout(() => setCopiedLinkId(null), 1800);
                                        }}
                                        className="px-3 py-1.5 min-h-[32px] text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg inline-flex items-center gap-1"
                                      >
                                        {copiedLinkId === link.id ? (
                                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                                        ) : (
                                          <Copy className="w-3.5 h-3.5" />
                                        )}
                                        <span>{copiedLinkId === link.id ? 'Copied' : 'Copy Full URL'}</span>
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              )}

                              {isConfirmingDel && (
                                <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 flex items-center justify-between gap-2 text-xs">
                                  <span className="text-red-800 font-medium">Delete this payment link?</span>
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      disabled={submitting}
                                      onClick={() => handleDeleteBusinessLink(link.id)}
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

                              <div className="pt-2 flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => onNavigate(relPath)}
                                    className="px-3 py-1.5 min-h-[34px] text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg inline-flex items-center gap-1"
                                  >
                                    <span>Open Page</span>
                                    <ExternalLink className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      navigator.clipboard?.writeText(fullUrl).catch(() => {});
                                      setCopiedLinkId(link.id);
                                      setTimeout(() => setCopiedLinkId(null), 1800);
                                    }}
                                    className="px-2.5 py-1.5 min-h-[34px] text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center gap-1"
                                  >
                                    {copiedLinkId === link.id ? (
                                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                                    ) : (
                                      <Copy className="w-3.5 h-3.5" />
                                    )}
                                    <span>{copiedLinkId === link.id ? 'Copied' : 'Copy Link'}</span>
                                  </button>
                                  <button
                                    type="button"
                                    aria-label={`Show QR code for ${link.title}`}
                                    onClick={() => setExpandedQrLinkId(isQrOpen ? null : link.id)}
                                    className={`px-2.5 py-1.5 min-h-[34px] text-xs font-semibold rounded-lg border inline-flex items-center gap-1 ${
                                      isQrOpen
                                        ? 'bg-blue-50 border-blue-200 text-blue-700'
                                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                                    }`}
                                  >
                                    <QrCode className="w-3.5 h-3.5" />
                                    <span>QR</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={submitting || !link.active}
                                    onClick={() => handleCollectBusinessLink(link.id)}
                                    className="px-2.5 py-1.5 min-h-[34px] text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:text-slate-400 rounded-lg"
                                  >
                                    Test Payment
                                  </button>
                                </div>

                                {role !== 'VIEWER' && (
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <button
                                      type="button"
                                      aria-label={`Edit ${link.title}`}
                                      onClick={() => {
                                        setSelectedBizLinkId(link.id);
                                        setBizLinkPreviewSource('saved');
                                        setEditingLinkId(link.id);
                                        setEditLinkTitle(link.title);
                                        setEditLinkDesc(link.description);
                                        setEditLinkAmount((Number(link.amountMinor) / 100).toFixed(2));
                                        setEditLinkCustomBrand(link.customBrandName || '');
                                        setConfirmDeleteId(null);
                                      }}
                                      className="px-2.5 py-1.5 min-h-[34px] text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1"
                                    >
                                      <Pencil className="w-3.5 h-3.5" />
                                      <span>Edit</span>
                                    </button>
                                    <button
                                      type="button"
                                      disabled={submitting}
                                      aria-label={link.active ? `Pause ${link.title}` : `Resume ${link.title}`}
                                      onClick={() => handleToggleBusinessLink(link.id, !link.active)}
                                      className="px-2.5 py-1.5 min-h-[34px] text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1"
                                    >
                                      {link.active ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                                      <span>{link.active ? 'Pause' : 'Resume'}</span>
                                    </button>
                                    <button
                                      type="button"
                                      aria-label={`Delete ${link.title}`}
                                      onClick={() => setConfirmDeleteId(isConfirmingDel ? null : `blink:${link.id}`)}
                                      className="px-2.5 py-1.5 min-h-[34px] text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg inline-flex items-center gap-1"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                      <span>Delete</span>
                                    </button>
                                  </div>
                                )}
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* 8. TRANSACTIONS (/business/transactions) */}
      {subRoute === '/business/transactions' && (
        <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-5">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 flex-1">
              <input
                type="search"
                aria-label="Search business transactions"
                value={txSearch}
                onChange={(e) => setTxSearch(e.target.value)}
                placeholder="Search reference or customer..."
                className="flex-1 max-w-sm px-3.5 py-2 min-h-[42px] text-sm border border-slate-300 rounded-lg"
              />
              <select
                aria-label="Filter business transactions"
                value={txTypeFilter}
                onChange={(e) => setTxTypeFilter(e.target.value)}
                className="px-3.5 py-2 min-h-[42px] text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="ALL">All Types</option>
                <option value="PAYMENT">Customer Payments</option>
                <option value="PAYOUT">Bank Payouts</option>
                <option value="REFUND">Refunds</option>
                <option value="DEPOSIT">Deposits</option>
                <option value="TRANSFER">Transfers</option>
              </select>
            </div>
            <button
              type="button"
              onClick={handleExportSettlementCsv}
              className="px-4 py-2 min-h-[42px] text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              Export CSV
            </button>
          </div>

          <div className="divide-y divide-slate-100">
            {filteredBizTx.slice(0, 15).map((tx) => (
              <div key={tx.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900">{tx.description}</div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {new Date(tx.createdAt).toLocaleDateString()} · {tx.reference} · {formatStatus(tx.status)}
                  </div>
                </div>
                <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                  <div className="text-right font-mono tabular-nums">
                    <div className="text-sm font-semibold text-slate-900">{tx.formattedAmount}</div>
                    <div className="text-[11px] text-slate-500">Net {tx.formattedNet}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedTxId(tx.id === selectedTxId ? null : tx.id)}
                    className="text-xs font-semibold text-blue-600 hover:text-blue-700"
                  >
                    {tx.id === selectedTxId ? 'Hide' : 'Details'}
                  </button>
                </div>
              </div>
            ))}
          </div>

          {inspectedTx && (
            <div className="p-5 bg-slate-50 rounded-xl border border-slate-200 grid grid-cols-1 sm:grid-cols-4 gap-4 text-xs">
              <div>
                <span className="text-slate-500 block">Reference</span>
                <span className="font-mono font-semibold text-slate-900">{inspectedTx.reference}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Gross Amount</span>
                <span className="font-mono font-semibold text-slate-900">{inspectedTx.formattedAmount}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Processing Fee</span>
                <span className="font-mono font-medium text-slate-800">{inspectedTx.formattedFee}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Net Settled</span>
                <span className="font-mono font-semibold text-emerald-700">{inspectedTx.formattedNet}</span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 9. TEAM (/business/team) */}
      {subRoute === '/business/team' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Team Members &amp; Roles</h2>
            <div className="divide-y divide-slate-100">
              {business.members.map((m) => {
                const isCurrent = m.userId === snapshot.user.id;
                const isConfirmingRemove = confirmDeleteId === `mem:${m.id}`;
                return (
                  <div key={m.id} className="py-4 space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                      <div>
                        <div className="text-sm font-semibold text-slate-900">{m.fullName}</div>
                        <div className="text-xs text-slate-500">{m.email} · {formatRoleBadge(m.role)}</div>
                      </div>
                      {isCurrent ? (
                        <span className="text-xs font-semibold text-blue-600">Current Profile</span>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2">
                          {perms.canManageTeam && (
                            <>
                              <select
                                aria-label={`Role for ${m.fullName}`}
                                value={m.role}
                                disabled={submitting}
                                onChange={(e) => handleUpdateMemberRole(m.id, e.target.value)}
                                className="px-2.5 py-1.5 min-h-[38px] text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
                              >
                                <option value="OWNER">Owner</option>
                                <option value="ADMIN">Admin</option>
                                <option value="FINANCE_STAFF">Finance</option>
                                <option value="VIEWER">Viewer</option>
                              </select>
                              <button
                                type="button"
                                aria-label={`Remove ${m.fullName}`}
                                onClick={() => setConfirmDeleteId(isConfirmingRemove ? null : `mem:${m.id}`)}
                                className="px-2.5 py-1.5 min-h-[38px] text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg inline-flex items-center gap-1"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                Remove
                              </button>
                            </>
                          )}
                          {onSwitchUser && (
                            <button
                              type="button"
                              onClick={() => onSwitchUser(m.userId)}
                              className="px-3 py-1.5 min-h-[38px] text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                            >
                              Switch
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {isConfirmingRemove && (
                      <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 flex items-center justify-between gap-2 text-xs">
                        <span className="text-red-800 font-medium">Remove {m.fullName} from this business?</span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() => handleRemoveMember(m.id)}
                            className="px-2.5 py-1 font-semibold text-white bg-red-600 hover:bg-red-700 rounded-md"
                          >
                            Confirm Remove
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
          </div>

          <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
            <div className="flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-blue-600" />
              <h2 className="text-base font-semibold text-slate-900">Invite Team Member</h2>
            </div>
            <form onSubmit={handleInviteMember} className="space-y-4">
              <div>
                <label htmlFor="inv-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Full Name
                </label>
                <input
                  id="inv-name"
                  type="text"
                  value={inviteName}
                  onChange={(e) => setInviteName(e.target.value)}
                  placeholder="e.g. Jordan Taylor"
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="inv-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Work Email
                </label>
                <input
                  id="inv-email"
                  type="email"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="jordan@company.com"
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="inv-role" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Role
                </label>
                <select
                  id="inv-role"
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as any)}
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="ADMIN">Admin (Approve payouts &amp; manage team)</option>
                  <option value="FINANCE_STAFF">Finance (Request payouts &amp; refunds)</option>
                  <option value="VIEWER">Viewer (Read-only)</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={submitting || !perms.canManageTeam}
                className="w-full py-2.5 px-4 min-h-[44px] text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 rounded-xl"
              >
                {perms.canManageTeam ? 'Send Invite' : 'Owner or Admin Only'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* 10. REPORTS (/business/reports) */}
      {subRoute === '/business/reports' && (
        <div className="space-y-6">
          <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="p-1 bg-slate-100 rounded-lg inline-flex items-center gap-1 self-start">
                {[
                  { id: 'MONTH', label: 'This Month' },
                  { id: 'QUARTER', label: 'Quarter to Date' },
                  { id: 'ALL', label: 'All Time' },
                ].map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setReportPeriod(p.id as any)}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                      reportPeriod === p.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={handleExportSettlementCsv}
                className="px-4 py-2.5 min-h-[42px] text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl inline-flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                Download CSV Statement
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-xs text-slate-500">Total Collected</div>
                <div className="text-xl font-bold font-mono text-slate-900 mt-1">
                  {primaryMerchantAcc?.balance.formattedPosted}
                </div>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-xs text-slate-500">Available to Pay Out</div>
                <div className="text-xl font-bold font-mono text-emerald-700 mt-1">
                  {primaryMerchantAcc?.balance.formattedAvailable}
                </div>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-xs text-slate-500">Pending Payouts</div>
                <div className="text-xl font-bold font-mono text-amber-700 mt-1">
                  {primaryMerchantAcc?.balance.formattedPending}
                </div>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-xs text-slate-500">Completed Transactions</div>
                <div className="text-xl font-bold font-mono text-slate-900 mt-1">
                  {snapshot.transactions.filter((t) => t.status === 'SUCCEEDED').length}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 11. CHECKOUT INTEGRATION (/business/integrations) */}
      {subRoute === '/business/integrations' && (
        <BusinessCheckoutIntegrationView
          snapshot={snapshot}
          onSnapshotUpdated={onRefreshSnapshot}
          onNavigate={onNavigate}
        />
      )}

      {/* 12. BUSINESS SETTINGS (/business/settings) */}
      {subRoute === '/business/settings' && (
        <form onSubmit={handleSaveBusinessSettings} className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-900">Company Profile</h2>
                <span className="text-xs font-mono text-slate-400">
                  {business.registrationNumber}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="biz-display-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Business Name
                  </label>
                  <input
                    id="biz-display-name"
                    data-testid="settings-biz-name"
                    type="text"
                    value={bizDisplayName}
                    onChange={(e) => setBizDisplayName(e.target.value)}
                    disabled={!perms.canChangePayoutDestination}
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label htmlFor="biz-industry" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Industry
                  </label>
                  <select
                    id="biz-industry"
                    data-testid="settings-biz-industry"
                    value={bizIndustry}
                    onChange={(e) => setBizIndustry(e.target.value)}
                    disabled={!perms.canChangePayoutDestination}
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-white border border-slate-300 rounded-lg disabled:bg-slate-50"
                  >
                    {BUSINESS_INDUSTRY_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="biz-annual-revenue" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Annual Business Revenue
                  </label>
                  <select
                    id="biz-annual-revenue"
                    data-testid="settings-biz-annual-revenue"
                    value={bizAnnualRevenue}
                    onChange={(e) => setBizAnnualRevenue(e.target.value)}
                    disabled={!perms.canChangePayoutDestination}
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-white border border-slate-300 rounded-lg disabled:bg-slate-50"
                  >
                    <option value="">Select annual revenue</option>
                    {BUSINESS_ANNUAL_REVENUE_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="biz-employee-count" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Number of Employees
                  </label>
                  <select
                    id="biz-employee-count"
                    data-testid="settings-biz-employee-count"
                    value={bizEmployeeCount}
                    onChange={(e) => setBizEmployeeCount(e.target.value)}
                    disabled={!perms.canChangePayoutDestination}
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-white border border-slate-300 rounded-lg disabled:bg-slate-50"
                  >
                    <option value="">Select number of employees</option>
                    {BUSINESS_EMPLOYEE_COUNT_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="biz-website-url" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Website URL
                </label>
                <input
                  id="biz-website-url"
                  data-testid="settings-biz-website-url"
                  type="url"
                  value={bizWebsiteUrl}
                  onChange={(e) => setBizWebsiteUrl(e.target.value)}
                  disabled={!perms.canChangePayoutDestination}
                  placeholder="https://yourbusiness.com"
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="block text-xs font-medium text-slate-700">Social Media Links</span>
                  {perms.canChangePayoutDestination && (
                    <button
                      type="button"
                      onClick={() =>
                        setBizSocialLinks((prev) => [...prev, { platform: 'Instagram', url: '' }])
                      }
                      className="text-xs font-semibold text-blue-600 hover:text-blue-700"
                    >
                      + Add link
                    </button>
                  )}
                </div>
                {bizSocialLinks.length === 0 ? (
                  <p className="text-xs text-slate-400">No social media links configured.</p>
                ) : (
                  <div className="space-y-2">
                    {bizSocialLinks.map((item, idx) => (
                      <div key={idx} className="flex gap-2">
                        <select
                          aria-label={`Social media platform ${idx + 1}`}
                          value={item.platform}
                          disabled={!perms.canChangePayoutDestination}
                          onChange={(e) =>
                            setBizSocialLinks((prev) =>
                              prev.map((row, i) =>
                                i === idx
                                  ? { ...row, platform: e.target.value as BusinessSocialPlatform }
                                  : row
                              )
                            )
                          }
                          className="w-32 px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg disabled:bg-slate-50"
                        >
                          {BUSINESS_SOCIAL_PLATFORMS.map((p) => (
                            <option key={p} value={p}>
                              {p}
                            </option>
                          ))}
                        </select>
                        <input
                          type="url"
                          value={item.url}
                          disabled={!perms.canChangePayoutDestination}
                          onChange={(e) =>
                            setBizSocialLinks((prev) =>
                              prev.map((row, i) => (i === idx ? { ...row, url: e.target.value } : row))
                            )
                          }
                          placeholder={`https://${item.platform.toLowerCase()}.com/...`}
                          className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg disabled:bg-slate-50"
                        />
                        {perms.canChangePayoutDestination && (
                          <button
                            type="button"
                            aria-label="Remove social link"
                            onClick={() =>
                              setBizSocialLinks((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="px-2.5 py-2 text-slate-400 hover:text-red-600 border border-slate-200 rounded-lg"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
              <h2 className="text-base font-semibold text-slate-900">Settlement Bank Account</h2>
              <div>
                <label htmlFor="biz-bank-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Bank Name
                </label>
                <input
                  id="biz-bank-name"
                  type="text"
                  value={bizBankName}
                  onChange={(e) => setBizBankName(e.target.value)}
                  disabled={!perms.canChangePayoutDestination}
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
                />
              </div>
              <div>
                <label htmlFor="biz-bank-acc" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Payout Account
                </label>
                <input
                  id="biz-bank-acc"
                  type="text"
                  value={bizBankAccount}
                  onChange={(e) => setBizBankAccount(e.target.value)}
                  disabled={!perms.canChangePayoutDestination}
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono border border-slate-300 rounded-lg disabled:bg-slate-50"
                />
              </div>
            </div>
          </div>

          <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Checkout &amp; Payment Link Branding</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Customize the display names, icon, and brand color customers see across hosted checkout and payment links.
                </p>
              </div>
              <div className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200">
                <CheckoutBrandBadge
                  name={bizCheckoutBrandName || bizDisplayName || 'LP'}
                  icon={bizCheckoutIcon}
                  accent={bizCheckoutAccentColor}
                  logoUrl={bizCustomLogoUrl.trim() || undefined}
                  size="sm"
                />
                <span className="text-xs font-semibold text-slate-900">
                  {bizCheckoutBrandName || bizDisplayName}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="settings-checkout-brand" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Checkout Display Name
                </label>
                <input
                  id="settings-checkout-brand"
                  type="text"
                  value={bizCheckoutBrandName}
                  onChange={(e) => setBizCheckoutBrandName(e.target.value)}
                  disabled={!perms.canChangePayoutDestination}
                  placeholder={bizDisplayName}
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
                />
              </div>
              <div>
                <label htmlFor="settings-link-brand" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Payment Link Display Name
                </label>
                <input
                  id="settings-link-brand"
                  type="text"
                  value={bizPaymentLinkBrandName}
                  onChange={(e) => setBizPaymentLinkBrandName(e.target.value)}
                  disabled={!perms.canChangePayoutDestination}
                  placeholder={bizDisplayName}
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="settings-custom-logo" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Custom Logo URL (HTTPS or Upload)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="settings-custom-logo"
                    type="url"
                    value={bizCustomLogoUrl.startsWith('data:') ? '' : bizCustomLogoUrl}
                    onChange={(e) => setBizCustomLogoUrl(e.target.value)}
                    disabled={!perms.canChangePayoutDestination}
                    placeholder="https://example.com/logo.png"
                    className="flex-1 min-w-0 px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
                  />
                  <label className="px-3 py-2.5 min-h-[44px] text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer inline-flex items-center gap-1.5 shrink-0">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      disabled={!perms.canChangePayoutDestination}
                      onChange={handleLogoFileUpload}
                      className="sr-only"
                    />
                  </label>
                  {bizCustomLogoUrl && (
                    <button
                      type="button"
                      disabled={!perms.canChangePayoutDestination}
                      onClick={() => setBizCustomLogoUrl('')}
                      className="px-2.5 py-2.5 min-h-[44px] text-xs font-semibold text-red-600 hover:bg-red-50 rounded-lg shrink-0"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              <div>
                <label htmlFor="settings-powered-by" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Powered By Attribution
                </label>
                <div className="flex items-center gap-3">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 shrink-0 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={bizShowPoweredBy}
                      disabled={!perms.canChangePayoutDestination}
                      onChange={(e) => setBizShowPoweredBy(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300 text-blue-600"
                    />
                    <span>Show footer</span>
                  </label>
                  <input
                    id="settings-powered-by"
                    type="text"
                    value={bizPoweredByLabel}
                    onChange={(e) => setBizPoweredByLabel(e.target.value)}
                    disabled={!perms.canChangePayoutDestination || !bizShowPoweredBy}
                    placeholder="Looma Pay"
                    className="flex-1 min-w-0 px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="settings-contact-phone" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Customer Support Mobile
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="settings-contact-phone"
                    type="tel"
                    value={bizContactPhone}
                    onChange={(e) => setBizContactPhone(e.target.value)}
                    disabled={!perms.canChangePayoutDestination}
                    placeholder="+233 24 000 0000"
                    className="w-full pl-9 pr-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="settings-contact-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Customer Support Email
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="settings-contact-email"
                    type="email"
                    value={bizContactEmail}
                    onChange={(e) => setBizContactEmail(e.target.value)}
                    disabled={!perms.canChangePayoutDestination}
                    placeholder="support@yourstore.com"
                    className="w-full pl-9 pr-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <span className="block text-xs font-medium text-slate-700 mb-2">Checkout &amp; Link Icon</span>
                <div className="flex flex-wrap gap-2">
                  {CHECKOUT_ICON_OPTIONS.map((opt) => {
                    const selected = bizCheckoutIcon === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        disabled={!perms.canChangePayoutDestination}
                        aria-pressed={selected}
                        onClick={() => setBizCheckoutIcon(opt.key)}
                        className={`px-3 py-2 text-xs font-medium rounded-lg border inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 ${
                          selected
                            ? 'bg-blue-50 border-blue-600 text-blue-700'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {opt.key === 'initials' ? (
                          <span className="font-bold text-[11px]">AB</span>
                        ) : (
                          renderCheckoutIconGlyph(opt.key, 'w-3.5 h-3.5')
                        )}
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <span className="block text-xs font-medium text-slate-700 mb-2">Icon Color</span>
                <div className="flex flex-wrap items-center gap-2.5">
                  {CHECKOUT_ACCENT_OPTIONS.map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      disabled={!perms.canChangePayoutDestination}
                      aria-label={`Brand color ${opt.label}`}
                      aria-pressed={bizCheckoutAccentColor === opt.key}
                      onClick={() => setBizCheckoutAccentColor(opt.key)}
                      className={`px-3 py-2 text-xs font-medium rounded-lg border inline-flex items-center gap-2 transition-colors disabled:opacity-50 ${
                        bizCheckoutAccentColor === opt.key
                          ? 'bg-blue-50 border-blue-600 text-blue-700'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span className={`w-3.5 h-3.5 rounded-full ${opt.swatchClass}`} />
                      <span>{opt.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="submit"
                disabled={submitting || !perms.canChangePayoutDestination}
                className="px-6 py-2.5 min-h-[44px] text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 rounded-xl"
              >
                {perms.canChangePayoutDestination ? 'Save Business Settings' : 'Owner Role Required'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* 13. BUSINESS SUBSCRIPTIONS & PRODUCTS (/business/subscriptions) */}
      {subRoute === '/business/subscriptions' && (
        <BusinessSubscriptionsView
          businessId={business.id}
          defaultCurrency={primaryMerchantAcc?.currency || business.defaultCurrency}
          defaultCheckoutProductId={business.defaultCheckoutProductId}
          products={snapshot.products || []}
          canEdit={role !== 'VIEWER'}
          onRefreshSnapshot={onRefreshSnapshot}
          onFeedback={setFeedback}
          onLaunchCheckout={(checkoutId) => {
            onNavigate(`/checkout/${checkoutId}`);
          }}
        />
      )}

      {/* 14. BUSINESS API KEYS & OAUTH CONNECT (/business/api-keys) */}
      {subRoute === '/business/api-keys' && (
        <BusinessApiKeysView
          businessId={business.id}
          snapshot={snapshot}
          apiKeys={snapshot.apiKeys || []}
          canManageKeys={perms.canManageTeam}
          submitting={submitting}
          onRefreshSnapshot={onRefreshSnapshot}
          onFeedback={setFeedback}
          onNavigate={onNavigate}
        />
      )}
    </div>
  );
};
