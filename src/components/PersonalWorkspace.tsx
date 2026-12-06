import React, { useEffect, useState } from 'react';
import { PlatformSnapshot } from '../types';
import { apiFetch, readApiJson } from '../utils/api';
import { buildAppDomainUrl, extractAppPayPath, formatDisplayDomainUrl } from '../utils/url';
import { CURRENCIES, CurrencyCode } from '../core/money';
import { calculateTransferFeeQuote, safeParseTransferAmountMinor } from '../core/transferFee';
import { QrCodeSvg } from './QrCodeSvg';
import { CheckoutBrandBadge } from './CheckoutBrandBadge';
import { CountrySelectSheet, formatCountryRailSubtitle } from './CountrySelectSheet';
import {
  ConnectBankRecord,
  ConnectCountrySummary,
  ConnectMobileMoneyProvider,
  ConnectPhoneResolution,
  buildPersonalBankTransferDetails,
  buildPersonalMomoTransferDetails,
  resolveInitialPersonalTransferCountry,
} from '../utils/connectDirectoryClient';
import {
  CheckCircle2,
  AlertCircle,
  CreditCard,
  Smartphone,
  Building2,
  Copy,
  RefreshCw,
  Send,
  Plus,
  ArrowDownLeft,
  Download,
  ShieldCheck,
  Trash2,
  Pencil,
  Pause,
  Play,
  X,
  Check,
  Search,
  User,
  QrCode,
  ExternalLink,
  Monitor,
  Lock,
} from 'lucide-react';

interface PersonalWorkspaceProps {
  snapshot: PlatformSnapshot;
  subRoute: string;
  onNavigate: (path: string) => void;
  onRefreshSnapshot: (snap: PlatformSnapshot) => void;
}

function formatStatusLabel(status: string): string {
  switch (status) {
    case 'SUCCEEDED':
      return 'Completed';
    case 'PENDING':
      return 'Pending';
    case 'FAILED':
      return 'Declined';
    case 'REVERSED':
    case 'REFUNDED':
      return 'Refunded';
    case 'ACTIVE':
      return 'Active';
    case 'PAUSED':
      return 'Paused';
    case 'CANCELLED':
      return 'Cancelled';
    case 'APPROVED':
      return 'Verified';
    case 'IN_REVIEW':
      return 'In Review';
    default:
      return status.replace(/_/g, ' ');
  }
}

export const PersonalWorkspace: React.FC<PersonalWorkspaceProps> = ({
  snapshot,
  subRoute,
  onNavigate,
  onRefreshSnapshot,
}) => {
  const personalAccounts = snapshot.accounts.filter(
    (a) => a.ownerType === 'USER' && a.ownerId === snapshot.user.id
  );
  const [selectedAccountId, setSelectedAccountId] = useState<string>(
    personalAccounts[0]?.id || ''
  );

  useEffect(() => {
    if (!personalAccounts.some((a) => a.id === selectedAccountId) && personalAccounts[0]) {
      setSelectedAccountId(personalAccounts[0].id);
    }
  }, [snapshot.user.id, personalAccounts, selectedAccountId]);

  const activeAccount =
    personalAccounts.find((a) => a.id === selectedAccountId) || personalAccounts[0];

  const recipientPool =
    snapshot.transferRecipients && snapshot.transferRecipients.length > 0
      ? snapshot.transferRecipients
      : snapshot.accounts.map((a) => ({
          id: a.id,
          label: a.label,
          displayName: a.label,
          email: '',
          recipientType: (a.ownerType === 'BUSINESS' ? 'BUSINESS' : 'PERSONAL') as 'PERSONAL' | 'BUSINESS',
          currency: a.currency,
        }));

  const matchingCurrencyRecipients = recipientPool.filter(
    (a) => a.id !== activeAccount?.id && a.currency === activeAccount?.currency
  );

  // Activity filter & receipt state
  const [searchQuery, setSearchQuery] = useState('');
  const [txTypeFilter, setTxTypeFilter] = useState<string>('ALL');
  const [selectedTxId, setSelectedTxId] = useState<string | null>(null);

  // Send Money state (Looma Connect by Email or Name + MoMo + Bank)
  const [sendChannel, setSendChannel] = useState<'INTERNAL_LEDGER' | 'MOBILE_MONEY' | 'BANK_TRANSFER'>('INTERNAL_LEDGER');
  const [connectQuery, setConnectQuery] = useState<string>('');
  const [selectedConnectRecipient, setSelectedConnectRecipient] = useState<{
    id: string;
    label: string;
    displayName: string;
    email: string;
    recipientType: 'PERSONAL' | 'BUSINESS';
    currency: string;
  } | null>(null);
  const [connectSuggestions, setConnectSuggestions] = useState<
    {
      id: string;
      label: string;
      displayName: string;
      email: string;
      recipientType: 'PERSONAL' | 'BUSINESS';
      currency: string;
    }[]
  >([]);
  const [showConnectSuggestions, setShowConnectSuggestions] = useState<boolean>(false);
  const [recipientLabel, setRecipientLabel] = useState<string>('');
  const [recipientIdentifier, setRecipientIdentifier] = useState<string>('');
  const [sendAmount, setSendAmount] = useState<string>('');
  const [sendDescription, setSendDescription] = useState<string>('');

  // Dedicated Bank Transfer & Connect Discovery state
  const [bankRecipientName, setBankRecipientName] = useState<string>('');
  const [bankName, setBankName] = useState<string>('');
  const [bankAccountNumber, setBankAccountNumber] = useState<string>('');
  const [bankSwiftBic, setBankSwiftBic] = useState<string>('');
  const [sendCountryCode, setSendCountryCode] = useState<string>('');
  const [connectCountries, setConnectCountries] = useState<ConnectCountrySummary[]>([]);
  const [connectCountriesLoading, setConnectCountriesLoading] = useState<boolean>(false);
  const [connectCountriesError, setConnectCountriesError] = useState<string | null>(null);
  const [connectBanks, setConnectBanks] = useState<ConnectBankRecord[]>([]);
  const [selectedBankSlug, setSelectedBankSlug] = useState<string>('');
  const [connectMomoProviders, setConnectMomoProviders] = useState<ConnectMobileMoneyProvider[]>([]);
  const [selectedMomoProviderId, setSelectedMomoProviderId] = useState<string>('');
  const [connectProvidersLoading, setConnectProvidersLoading] = useState<boolean>(false);
  const [connectProvidersError, setConnectProvidersError] = useState<string | null>(null);
  const [momoResolution, setMomoResolution] = useState<ConnectPhoneResolution | null>(null);
  const [momoResolveError, setMomoResolveError] = useState<string | null>(null);

  // Auto-switch to Bank Transfer when on /personal/bank-transfer
  useEffect(() => {
    if (subRoute === '/personal/bank-transfer') {
      setSendChannel('BANK_TRANSFER');
    }
  }, [subRoute]);

  const isSendOrBankView = subRoute === '/personal/send' || subRoute === '/personal/bank-transfer';

  // Load 54-country Looma Connect Directory when on Send Money / Bank Transfer
  useEffect(() => {
    if (!isSendOrBankView || connectCountries.length > 0) return;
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
  }, [isSendOrBankView, connectCountries.length]);

  // Keep selected transfer country valid when countries load or channel/currency changes
  useEffect(() => {
    if (!isSendOrBankView || connectCountries.length === 0) return;
    if (sendChannel === 'INTERNAL_LEDGER') return;

    const channel = sendChannel === 'MOBILE_MONEY' ? 'MOBILE_MONEY' : 'BANK_TRANSFER';
    const isCurrentValid =
      (channel === 'BANK_TRANSFER' && sendCountryCode === 'INTL') ||
      connectCountries.some(
        (c) =>
          c.code === sendCountryCode &&
          (channel === 'MOBILE_MONEY' ? c.mobile_money_available : c.banks_available)
      );

    if (!isCurrentValid) {
      const nextCode = resolveInitialPersonalTransferCountry(
        connectCountries,
        channel,
        activeAccount?.currency
      );
      if (nextCode) {
        setSendCountryCode(nextCode);
      }
    }
  }, [isSendOrBankView, connectCountries, sendChannel, sendCountryCode, activeAccount?.currency]);

  // Load verified banks or mobile money providers for selected destination country
  useEffect(() => {
    if (!isSendOrBankView || sendChannel === 'INTERNAL_LEDGER' || !sendCountryCode) {
      return;
    }

    if (sendChannel === 'BANK_TRANSFER' && sendCountryCode === 'INTL') {
      setConnectBanks([]);
      setSelectedBankSlug('INTL');
      setConnectProvidersError(null);
      return;
    }

    let cancelled = false;
    setConnectProvidersLoading(true);
    setConnectProvidersError(null);

    const endpoint =
      sendChannel === 'BANK_TRANSFER'
        ? `/v1/connect/directory/countries/${encodeURIComponent(sendCountryCode)}/banks`
        : `/v1/connect/directory/countries/${encodeURIComponent(sendCountryCode)}/mobile-money`;

    fetch(endpoint)
      .then(async (res) => {
        const data = await readApiJson(res);
        if (!res.ok) throw new Error(data.error || 'Unable to load directory providers.');
        if (cancelled) return;

        if (sendChannel === 'BANK_TRANSFER') {
          const banks: ConnectBankRecord[] = Array.isArray(data.banks) ? data.banks : [];
          setConnectBanks(banks);
          if (banks.length > 0) {
            setSelectedBankSlug(banks[0].slug);
            setBankName(banks[0].name);
            setBankSwiftBic(banks[0].code || '');
          } else {
            setSelectedBankSlug('OTHER');
            setBankName('');
            setBankSwiftBic('');
          }
        } else {
          const providers: ConnectMobileMoneyProvider[] = Array.isArray(data.providers)
            ? data.providers
            : [];
          setConnectMomoProviders(providers);
          setSelectedMomoProviderId(providers[0]?.id || '');
        }
      })
      .catch((err: any) => {
        if (!cancelled) {
          if (sendChannel === 'BANK_TRANSFER') {
            setConnectBanks([]);
          } else {
            setConnectMomoProviders([]);
          }
          setConnectProvidersError(err?.message || 'Unable to load directory providers.');
        }
      })
      .finally(() => {
        if (!cancelled) setConnectProvidersLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isSendOrBankView, sendChannel, sendCountryCode]);

  // Debounced MSISDN phone prefix resolution during Mobile Money sends
  useEffect(() => {
    if (!isSendOrBankView || sendChannel !== 'MOBILE_MONEY' || !sendCountryCode) {
      setMomoResolution(null);
      setMomoResolveError(null);
      return;
    }

    const rawPhone = recipientIdentifier.trim();
    const compact = rawPhone.replace(/[\s\-().]/g, '');
    const digits = compact.replace(/[^0-9]/g, '');
    const hasIntlPrefix = compact.startsWith('+') || compact.startsWith('00');

    if (digits.length < 4) {
      setMomoResolution(null);
      setMomoResolveError(null);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      const qs = new URLSearchParams({
        phone: rawPhone,
        country: sendCountryCode,
      });
      fetch(`/v1/connect/directory/mobile-money/resolve?${qs.toString()}`)
        .then(async (res) => {
          const data = await readApiJson(res);
          if (cancelled) return;
          if (!res.ok) {
            setMomoResolution(null);
            if (hasIntlPrefix || digits.length >= 6) {
              setMomoResolveError(data.error || 'Invalid mobile money number for selected country.');
            } else {
              setMomoResolveError(null);
            }
            return;
          }
          setMomoResolveError(null);
          setMomoResolution(data);
          if (data.confidence === 'prefix_match' && Array.isArray(data.matches) && data.matches.length > 0) {
            const matchedIds = data.matches.map((m: ConnectMobileMoneyProvider) => m.id);
            setSelectedMomoProviderId((prev) =>
              matchedIds.includes(prev) ? prev : data.matches[0].id
            );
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
  }, [isSendOrBankView, sendChannel, sendCountryCode, recipientIdentifier]);

  // Reset selected Looma Connect recipient if user switches to a different currency wallet
  useEffect(() => {
    if (selectedConnectRecipient && selectedConnectRecipient.currency !== activeAccount?.currency) {
      setSelectedConnectRecipient(null);
      setConnectQuery('');
    }
  }, [activeAccount?.currency, selectedConnectRecipient]);

  // Live Looma Connect recipient search by email or name
  useEffect(() => {
    if (subRoute !== '/personal/send' || sendChannel !== 'INTERNAL_LEDGER' || !activeAccount) return;
    let cancelled = false;
    const q = connectQuery.trim();
    const timer = setTimeout(async () => {
      try {
        const res = await apiFetch(
          `/v1/looma-connect/search?q=${encodeURIComponent(q)}&currency=${encodeURIComponent(activeAccount.currency)}`
        );
        if (!res.ok || cancelled) return;
        const data = await readApiJson(res);
        if (!cancelled && Array.isArray(data.recipients)) {
          setConnectSuggestions(
            data.recipients.map((r: any) => ({
              id: r.accountId,
              label: r.accountLabel,
              displayName: r.displayName,
              email: r.email,
              recipientType: r.recipientType,
              currency: r.currency,
            }))
          );
        }
      } catch {
        // Fallback smoothly to snapshot recipients
      }
    }, 120);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [connectQuery, activeAccount?.currency, sendChannel, subRoute]);

  // Global feedback & submit state
  const [formFeedback, setFormFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Add Money state
  const [topUpAmount, setTopUpAmount] = useState<string>('');
  const [topUpChannel, setTopUpChannel] = useState<string>('MTN_MOMO_GH');

  // Request Money state + Desktop/Mobile Live Preview
  const [linkTitle, setLinkTitle] = useState<string>('');
  const [linkAmount, setLinkAmount] = useState<string>('');
  const [linkDescription, setLinkDescription] = useState<string>('');
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);
  const [expandedQrLinkId, setExpandedQrLinkId] = useState<string | null>(null);
  const [selectedPersonalLinkId, setSelectedPersonalLinkId] = useState<string | null>(null);
  const [personalLinkPreviewSource, setPersonalLinkPreviewSource] = useState<'saved' | 'draft'>('saved');
  const [personalLinkPreviewDevice, setPersonalLinkPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [personalLinkPreviewRail, setPersonalLinkPreviewRail] = useState<'MOMO' | 'CARD' | 'LOOMA'>('MOMO');

  // Open Account, Account CRUD & Permanent Account Checkout state
  const [newAccLabel, setNewAccLabel] = useState<string>('');
  const [newAccCurrency, setNewAccCurrency] = useState<CurrencyCode>('USD');
  const [editingAccountId, setEditingAccountId] = useState<string | null>(null);
  const [editAccountLabel, setEditAccountLabel] = useState<string>('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [editingAccountCheckoutId, setEditingAccountCheckoutId] = useState<string | null>(null);
  const [editAccChkDesc, setEditAccChkDesc] = useState<string>('');
  const [editAccChkAmount, setEditAccChkAmount] = useState<string>('');
  const [editAccChkInvoice, setEditAccChkInvoice] = useState<string>('');
  const [copiedCheckoutId, setCopiedCheckoutId] = useState<string | null>(null);

  // Payment Link edit state
  const [editingLinkId, setEditingLinkId] = useState<string | null>(null);
  const [editLinkTitle, setEditLinkTitle] = useState<string>('');
  const [editLinkAmount, setEditLinkAmount] = useState<string>('');
  const [editLinkDesc, setEditLinkDesc] = useState<string>('');



  // Subscriptions create & edit state
  const [newSubMerchant, setNewSubMerchant] = useState<string>('');
  const [newSubPlan, setNewSubPlan] = useState<string>('');
  const [newSubAmount, setNewSubAmount] = useState<string>('');
  const [newSubInterval, setNewSubInterval] = useState<'MONTHLY' | 'ANNUAL'>('MONTHLY');
  const [editingSubId, setEditingSubId] = useState<string | null>(null);
  const [editSubMerchant, setEditSubMerchant] = useState<string>('');
  const [editSubPlan, setEditSubPlan] = useState<string>('');
  const [editSubAmount, setEditSubAmount] = useState<string>('');
  const [editSubInterval, setEditSubInterval] = useState<'MONTHLY' | 'ANNUAL'>('MONTHLY');

  // Verification state
  const [kycDocType, setKycDocType] = useState('National ID / Passport');
  const [kycDocNumber, setKycDocNumber] = useState('');
  const [kycTin, setKycTin] = useState('');

  // Settings state
  const [profileFullName, setProfileFullName] = useState(snapshot.user.fullName || '');
  const [profilePhone, setProfilePhone] = useState(snapshot.user.phone || '');
  const [prefCurrency, setPrefCurrency] = useState(snapshot.financialProfile.defaultCurrency || 'GHS');
  const [emailReceipts, setEmailReceipts] = useState(true);
  const [smsAlerts, setSmsAlerts] = useState(true);

  useEffect(() => {
    setProfileFullName(snapshot.user.fullName || '');
    setProfilePhone(snapshot.user.phone || '');
    setPrefCurrency(snapshot.financialProfile.defaultCurrency || 'GHS');
  }, [snapshot.user.id, snapshot.user.fullName, snapshot.user.phone, snapshot.financialProfile.defaultCurrency]);

  const personalTransactions = snapshot.transactions.filter((tx) => {
    const matchesSearch =
      searchQuery.trim() === '' ||
      tx.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
      tx.reference.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesType = txTypeFilter === 'ALL' || tx.transactionType === txTypeFilter;
    return matchesSearch && matchesType;
  });

  const inspectedTx = snapshot.transactions.find((t) => t.id === selectedTxId);

  const selectedSendCountry =
    sendCountryCode && sendCountryCode !== 'INTL'
      ? connectCountries.find((c) => c.code === sendCountryCode) || null
      : null;
  const selectedDirectoryBank =
    sendChannel === 'BANK_TRANSFER' && selectedBankSlug !== 'OTHER' && selectedBankSlug !== 'INTL'
      ? connectBanks.find((b) => b.slug === selectedBankSlug) || null
      : null;
  const selectedMomoProvider =
    sendChannel === 'MOBILE_MONEY'
      ? connectMomoProviders.find((p) => p.id === selectedMomoProviderId) || null
      : null;

  async function handleSendMoney(e: React.FormEvent) {
    e.preventDefault();
    setFormFeedback(null);
    if (!sendAmount.trim()) {
      setFormFeedback({ type: 'error', message: 'Please enter an amount to send (e.g. 125.00).' });
      return;
    }
    if (sendChannel === 'INTERNAL_LEDGER' && !selectedConnectRecipient && !connectQuery.trim()) {
      setFormFeedback({
        type: 'error',
        message: 'Enter a Looma Connect email address or full name, or pick a contact.',
      });
      return;
    }
    if (sendChannel === 'BANK_TRANSFER') {
      if (!sendCountryCode) {
        setFormFeedback({ type: 'error', message: 'Select a destination country or international bank rail.' });
        return;
      }
      if (!bankRecipientName.trim()) {
        setFormFeedback({ type: 'error', message: 'Enter the recipient account holder full name.' });
        return;
      }
      if (!bankName.trim()) {
        setFormFeedback({ type: 'error', message: 'Select or enter the recipient bank name.' });
        return;
      }
      if (!bankAccountNumber.trim()) {
        setFormFeedback({ type: 'error', message: 'Enter the recipient bank account number or IBAN.' });
        return;
      }
      if (sendCountryCode === 'INTL' && !bankSwiftBic.trim()) {
        setFormFeedback({ type: 'error', message: 'Enter the bank SWIFT / BIC code for international transfers.' });
        return;
      }
    }
    if (sendChannel === 'MOBILE_MONEY') {
      if (!sendCountryCode) {
        setFormFeedback({ type: 'error', message: 'Select a destination country for mobile money.' });
        return;
      }
      if (connectMomoProviders.length > 0 && !selectedMomoProviderId) {
        setFormFeedback({ type: 'error', message: 'Select a mobile money operator.' });
        return;
      }
      if (!recipientLabel.trim()) {
        setFormFeedback({ type: 'error', message: 'Enter the recipient full name.' });
        return;
      }
      if (!recipientIdentifier.trim()) {
        setFormFeedback({ type: 'error', message: 'Enter the recipient mobile money phone number.' });
        return;
      }
      if (momoResolveError) {
        setFormFeedback({ type: 'error', message: momoResolveError });
        return;
      }
    }
    setSubmitting(true);
    try {
      const isBank = sendChannel === 'BANK_TRANSFER';
      const isInternal = sendChannel === 'INTERNAL_LEDGER';

      const bankDetails = isBank
        ? buildPersonalBankTransferDetails({
            recipientName: bankRecipientName,
            bankName,
            accountNumber: bankAccountNumber,
            routingOrSwiftCode: bankSwiftBic,
            countryCode: sendCountryCode,
            countryName: selectedSendCountry?.name,
          })
        : null;

      const momoDetails =
        !isBank && !isInternal
          ? buildPersonalMomoTransferDetails({
              recipientName: recipientLabel,
              phoneNumber: recipientIdentifier,
              providerName: selectedMomoProvider?.name,
              countryName: selectedSendCountry?.name,
            })
          : null;

      const payloadRecipientLabel = bankDetails
        ? bankDetails.recipientLabel
        : isInternal
          ? selectedConnectRecipient?.displayName || connectQuery.trim()
          : momoDetails!.recipientLabel;

      const payloadRecipientIdentifier = bankDetails
        ? bankDetails.recipientIdentifier
        : isInternal
          ? selectedConnectRecipient?.email || connectQuery.trim()
          : momoDetails!.recipientIdentifier;

      const defaultDescription = bankDetails
        ? bankDetails.defaultDescription
        : isInternal
          ? `Looma Connect transfer to ${selectedConnectRecipient?.displayName || connectQuery.trim()}`
          : momoDetails!.defaultDescription;

      const res = await apiFetch('/v1/transfers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          senderAccountId: activeAccount.id,
          recipientAccountId: isInternal ? selectedConnectRecipient?.id : undefined,
          recipientQuery: isInternal && !selectedConnectRecipient ? connectQuery.trim() : undefined,
          transferChannel: sendChannel,
          recipientLabel: payloadRecipientLabel,
          recipientIdentifier: payloadRecipientIdentifier,
          currency: activeAccount.currency,
          amountDisplay: sendAmount,
          description: sendDescription.trim() || defaultDescription,
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Could not complete transfer.');
      onRefreshSnapshot(data.snapshot);
      setSendAmount('');
      setSendDescription('');
      setSelectedConnectRecipient(null);
      setConnectQuery('');
      setShowConnectSuggestions(false);
      const sentToLabel =
        data.transaction.destinationAccountLabel ||
        data.transaction.metadata?.recipientLabel ||
        payloadRecipientLabel;
      setFormFeedback({
        type: 'success',
        message: `Sent ${data.transaction.formattedAmount}${sentToLabel ? ` to ${sentToLabel}` : ''} · Fee ${data.transaction.formattedFee} (Ref: ${data.transaction.reference}).`,
      });
    } catch (err: any) {
      setFormFeedback({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAddMoney(e: React.FormEvent) {
    e.preventDefault();
    setFormFeedback(null);
    if (!topUpAmount.trim()) {
      setFormFeedback({ type: 'error', message: 'Enter an amount to add to your wallet.' });
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch(`/v1/accounts/${activeAccount.id}/deposit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amountDisplay: topUpAmount,
          channel: topUpChannel,
          description: `Wallet top-up via ${topUpChannel.replace(/_/g, ' ')}`,
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Could not add funds.');
      onRefreshSnapshot(data.snapshot);
      setFormFeedback({
        type: 'success',
        message: `Added ${data.transaction.formattedAmount} to ${activeAccount.label}.`,
      });
    } catch (err: any) {
      setFormFeedback({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreatePersonalLink(e: React.FormEvent) {
    e.preventDefault();
    setFormFeedback(null);
    if (!linkTitle.trim() || !linkAmount.trim()) {
      setFormFeedback({ type: 'error', message: 'Enter both a title and an amount.' });
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch('/v1/payment-links', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ownerType: 'PERSONAL',
          destinationAccountId: activeAccount.id,
          title: linkTitle,
          description: linkDescription || linkTitle,
          currency: activeAccount.currency,
          amountDisplay: linkAmount,
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Could not create request link.');
      onRefreshSnapshot(data.snapshot);
      setSelectedPersonalLinkId(data.link.id);
      setPersonalLinkPreviewSource('saved');
      setExpandedQrLinkId(data.link.id);
      setLinkTitle('');
      setLinkAmount('');
      setLinkDescription('');
      setFormFeedback({
        type: 'success',
        message: `Payment link is live at ${buildAppDomainUrl(data.link.urlSlug)}`,
      });
    } catch (err: any) {
      setFormFeedback({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCollectPersonalLink(linkId: string) {
    setFormFeedback(null);
    setSubmitting(true);
    try {
      const res = await apiFetch(`/v1/payment-links/${linkId}/collect`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          payerName: 'Nana Kofi',
          paymentMethod: 'MTN_MOMO_GH',
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Payment failed.');
      onRefreshSnapshot(data.snapshot);
      setFormFeedback({
        type: 'success',
        message: `Received ${data.transaction.formattedNet} into your wallet.`,
      });
    } catch (err: any) {
      setFormFeedback({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateAccount(e: React.FormEvent) {
    e.preventDefault();
    setFormFeedback(null);
    if (!newAccLabel.trim()) {
      setFormFeedback({ type: 'error', message: 'Give your new account a name.' });
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch('/v1/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ownerType: 'USER',
          accountType: 'PERSONAL',
          currency: newAccCurrency,
          label: newAccLabel,
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Could not open account.');
      onRefreshSnapshot(data.snapshot);
      setSelectedAccountId(data.account.id);
      setNewAccLabel('');
      setFormFeedback({
        type: 'success',
        message: data.account.defaultCheckoutId
          ? `Opened ${data.account.label} (${data.account.currency}) with permanent Checkout ID ${data.account.defaultCheckoutId}.`
          : `Opened ${data.account.label} (${data.account.currency}). Your existing default checkout form remains active.`,
      });
    } catch (err: any) {
      setFormFeedback({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUpdateAccountCheckout(intentId: string) {
    setFormFeedback(null);
    if (!editAccChkDesc.trim() || !editAccChkAmount.trim()) {
      setFormFeedback({ type: 'error', message: 'Enter both a checkout description and amount.' });
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch(`/v1/payment-intents/${intentId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          description: editAccChkDesc.trim(),
          amountDisplay: editAccChkAmount.trim(),
          linkedInvoiceNumber: editAccChkInvoice.trim(),
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Could not update account checkout.');
      onRefreshSnapshot(data.snapshot);
      setEditingAccountCheckoutId(null);
      setFormFeedback({
        type: 'success',
        message: `Updated permanent checkout ${data.intent.id}.`,
      });
    } catch (err: any) {
      setFormFeedback({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRenameAccount(accountId: string) {
    setFormFeedback(null);
    if (!editAccountLabel.trim()) {
      setFormFeedback({ type: 'error', message: 'Account name cannot be empty.' });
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
      setFormFeedback({ type: 'success', message: `Account renamed to "${data.account.label}".` });
    } catch (err: any) {
      setFormFeedback({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCloseAccount(accountId: string) {
    setFormFeedback(null);
    setSubmitting(true);
    try {
      const res = await apiFetch(`/v1/accounts/${accountId}`, { method: 'DELETE' });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Could not close account.');
      onRefreshSnapshot(data.snapshot);
      setConfirmDeleteId(null);
      setFormFeedback({ type: 'success', message: 'Account closed and removed.' });
    } catch (err: any) {
      setFormFeedback({ type: 'error', message: err.message });
      setConfirmDeleteId(null);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUpdatePersonalLink(linkId: string) {
    setFormFeedback(null);
    if (!editLinkTitle.trim() || !editLinkAmount.trim()) {
      setFormFeedback({ type: 'error', message: 'Title and amount are required.' });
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
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Could not update payment link.');
      onRefreshSnapshot(data.snapshot);
      setEditingLinkId(null);
      setFormFeedback({ type: 'success', message: `Updated payment link "${data.link.title}".` });
    } catch (err: any) {
      setFormFeedback({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleTogglePersonalLink(linkId: string, active: boolean) {
    setFormFeedback(null);
    setSubmitting(true);
    try {
      const res = await apiFetch(`/v1/payment-links/${linkId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active }),
      });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Could not update payment link status.');
      onRefreshSnapshot(data.snapshot);
      setFormFeedback({
        type: 'success',
        message: active ? 'Payment link resumed.' : 'Payment link paused.',
      });
    } catch (err: any) {
      setFormFeedback({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeletePersonalLink(linkId: string) {
    setFormFeedback(null);
    setSubmitting(true);
    try {
      const res = await apiFetch(`/v1/payment-links/${linkId}`, { method: 'DELETE' });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Could not delete payment link.');
      onRefreshSnapshot(data.snapshot);
      setConfirmDeleteId(null);
      setFormFeedback({ type: 'success', message: 'Payment link deleted.' });
    } catch (err: any) {
      setFormFeedback({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  }



  async function handleCreateSubscription(e: React.FormEvent) {
    e.preventDefault();
    setFormFeedback(null);
    if (!newSubMerchant.trim() || !newSubPlan.trim() || !newSubAmount.trim() || !activeAccount) {
      setFormFeedback({ type: 'error', message: 'Enter merchant, plan name, and billing amount.' });
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch('/v1/subscriptions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          merchantName: newSubMerchant.trim(),
          planName: newSubPlan.trim(),
          amountDisplay: newSubAmount.trim(),
          interval: newSubInterval,
          sourceAccountId: activeAccount.id,
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Could not add recurring bill.');
      onRefreshSnapshot(data.snapshot);
      setNewSubMerchant('');
      setNewSubPlan('');
      setNewSubAmount('');
      setFormFeedback({
        type: 'success',
        message: `Added recurring bill for ${data.subscription.merchantName}.`,
      });
    } catch (err: any) {
      setFormFeedback({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUpdateSubscription(id: string) {
    setFormFeedback(null);
    if (!editSubMerchant.trim() || !editSubPlan.trim() || !editSubAmount.trim()) {
      setFormFeedback({ type: 'error', message: 'Merchant, plan name, and amount are required.' });
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch(`/v1/subscriptions/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          merchantName: editSubMerchant.trim(),
          planName: editSubPlan.trim(),
          amountDisplay: editSubAmount.trim(),
          interval: editSubInterval,
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Could not update recurring bill.');
      onRefreshSnapshot(data.snapshot);
      setEditingSubId(null);
      setFormFeedback({ type: 'success', message: `Updated ${data.subscription.merchantName}.` });
    } catch (err: any) {
      setFormFeedback({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteSubscription(id: string) {
    setFormFeedback(null);
    setSubmitting(true);
    try {
      const res = await apiFetch(`/v1/subscriptions/${id}`, { method: 'DELETE' });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Could not delete recurring bill.');
      onRefreshSnapshot(data.snapshot);
      setConfirmDeleteId(null);
      setFormFeedback({ type: 'success', message: 'Recurring bill removed.' });
    } catch (err: any) {
      setFormFeedback({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubscriptionStatus(id: string, status: 'ACTIVE' | 'PAUSED' | 'CANCELLED') {
    setFormFeedback(null);
    const res = await apiFetch(`/v1/subscriptions/${id}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    const data = await readApiJson(res);
    if (res.ok) {
      onRefreshSnapshot(data.snapshot);
      setFormFeedback({ type: 'success', message: `Recurring bill is now ${formatStatusLabel(status)}.` });
    } else {
      setFormFeedback({ type: 'error', message: data.error });
    }
  }

  async function handleChargeSubscription(id: string) {
    setFormFeedback(null);
    setSubmitting(true);
    try {
      const res = await apiFetch(`/v1/subscriptions/${id}/charge`, { method: 'POST' });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Payment could not be completed.');
      onRefreshSnapshot(data.snapshot);
      setFormFeedback({
        type: 'success',
        message: `Paid ${data.transaction.formattedAmount} for your recurring bill (${data.transaction.reference}).`,
      });
    } catch (err: any) {
      setFormFeedback({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleMfa() {
    const res = await apiFetch('/v1/security/mfa', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: !snapshot.user.mfaEnabled }),
    });
    const data = await readApiJson(res);
    if (res.ok) {
      onRefreshSnapshot(data.snapshot);
      setFormFeedback({
        type: 'success',
        message: `Two-factor authentication is now ${data.user.mfaEnabled ? 'on' : 'off'}.`,
      });
    }
  }

  async function handleSubmitKyc(e: React.FormEvent) {
    e.preventDefault();
    setFormFeedback(null);
    if (!kycDocNumber.trim()) {
      setFormFeedback({ type: 'error', message: 'Enter your ID document number.' });
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch('/v1/kyc/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requestedTier: 'TIER_3',
          idDocumentType: kycDocType,
          idDocumentNumber: kycDocNumber,
          tinNumber: kycTin,
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Verification submission failed.');
      onRefreshSnapshot(data.snapshot);
      setKycDocNumber('');
      setKycTin('');
      setFormFeedback({
        type: 'success',
        message: 'Your identity verification request has been submitted.',
      });
    } catch (err: any) {
      setFormFeedback({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setFormFeedback(null);
    setSubmitting(true);
    try {
      const res = await apiFetch('/v1/personal/preferences', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: profileFullName,
          defaultCurrency: prefCurrency,
          phone: profilePhone,
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) throw new Error(data.error || 'Could not save preferences.');
      onRefreshSnapshot(data.snapshot);
      setFormFeedback({
        type: 'success',
        message: 'Your profile and notification settings have been saved.',
      });
    } catch (err: any) {
      setFormFeedback({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  function handleExportCsv() {
    const headers = ['Date', 'Reference', 'Description', 'Type', 'Status', 'Amount', 'Fee'];
    const rows = personalTransactions.map((t) => [
      new Date(t.createdAt).toISOString().slice(0, 10),
      t.reference,
      `"${t.description.replace(/"/g, '""')}"`,
      t.transactionType,
      formatStatusLabel(t.status),
      t.formattedAmount,
      t.formattedFee,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `looma-pay-activity-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setFormFeedback({ type: 'success', message: 'Activity statement downloaded as CSV.' });
  }

  const pageMeta: Record<string, { title: string; subtitle: string }> = {
    '/personal': { title: `Welcome back, ${snapshot.user.fullName.split(' ')[0]}`, subtitle: 'Manage your balances, transfers, and everyday spending' },
    '/personal/wallet': { title: 'Add Money', subtitle: 'Fund your Looma Pay wallet instantly from your bank or mobile wallet' },
    '/personal/accounts': { title: 'Currency Accounts', subtitle: 'Hold and spend across multiple currencies with separate balances' },
    '/personal/transactions': { title: 'Activity & Receipts', subtitle: 'Search your complete payment history and download statements' },
    '/personal/send': { title: 'Send Money', subtitle: 'Send instantly via Looma Connect by email or name, mobile money, or bank account' },
    '/personal/bank-transfer': { title: 'Direct Bank Transfer', subtitle: 'Transfer funds directly to any recipient bank account with guaranteed clearing' },
    '/personal/receive': { title: 'Request Money', subtitle: 'Create shareable links to get paid quickly' },
    '/personal/subscriptions': { title: 'Recurring Bills', subtitle: 'View, pay, pause, or cancel recurring bills' },
    '/personal/security': { title: 'Security & Verification', subtitle: 'Protect your account with two-factor authentication and identity verification' },
    '/personal/settings': { title: 'Account Settings', subtitle: 'Update your contact details, default currency, and alert preferences' },
  };
  const currentMeta = pageMeta[subRoute] || pageMeta['/personal'];

  return (
    <div className="space-y-6">
      {/* Page Header & Active Wallet Picker */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-5 border-b border-slate-200">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {currentMeta.title}
          </h1>
          <p className="text-sm text-slate-500 mt-1">{currentMeta.subtitle}</p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 w-full lg:w-auto">
          <select
            id="personal-account-select"
            aria-label="Active wallet"
            value={activeAccount?.id || ''}
            onChange={(e) => setSelectedAccountId(e.target.value)}
            className="w-full sm:w-auto pl-3.5 pr-8 py-2.5 min-h-[44px] text-sm font-medium bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            {personalAccounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.currency} Wallet · {acc.balance.formattedAvailable}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Feedback Notice */}
      {formFeedback && (
        <div
          role="status"
          className={`p-4 rounded-xl border text-sm flex items-start sm:items-center justify-between gap-3 ${
            formFeedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <div className="flex items-start sm:items-center gap-2.5">
            {formFeedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5 sm:mt-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5 sm:mt-0" />
            )}
            <span>{formFeedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFormFeedback(null)}
            className="text-xs font-semibold underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 1. HOME OVERVIEW (/personal) */}
      {subRoute === '/personal' && activeAccount && (
        <div className="space-y-6">
          {/* Balance Hero & Quick Actions */}
          <div className="p-6 bg-white rounded-2xl border border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
            <div>
              <div className="text-sm font-medium text-slate-500">
                Available Balance · {activeAccount.label}
              </div>
              <div className="text-3xl sm:text-4xl font-bold font-mono tabular-nums text-slate-900 mt-1.5">
                {activeAccount.balance.formattedAvailable}
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 mt-3">
                <span>Total: <strong className="font-mono text-slate-700">{activeAccount.balance.formattedPosted}</strong></span>
                <span aria-hidden="true">·</span>
                <span>Pending: <strong className="font-mono text-slate-700">{activeAccount.balance.formattedPending}</strong></span>
                <span aria-hidden="true">·</span>
                <span>Status: <strong className="text-emerald-700">{formatStatusLabel(snapshot.financialProfile.kycStatus)}</strong></span>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => onNavigate('/personal/send')}
                className="px-4 py-2.5 min-h-[44px] text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <Send className="w-4 h-4" />
                <span>Send</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/personal/bank-transfer')}
                className="px-4 py-2.5 min-h-[44px] text-sm font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-xl inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <Building2 className="w-4 h-4" />
                <span>Bank Transfer</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/personal/wallet')}
                className="px-4 py-2.5 min-h-[44px] text-sm font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-xl inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>Add Money</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/personal/receive')}
                className="px-4 py-2.5 min-h-[44px] text-sm font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <ArrowDownLeft className="w-4 h-4" />
                <span>Request</span>
              </button>
            </div>
          </div>

          {/* Currency Wallets Strip */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">Your Wallets</h2>
              <button
                type="button"
                onClick={() => onNavigate('/personal/accounts')}
                className="text-xs font-semibold text-blue-600 hover:text-blue-700"
              >
                Manage Accounts
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {personalAccounts.map((acc) => {
                const isSelected = acc.id === activeAccount.id;
                return (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => setSelectedAccountId(acc.id)}
                    className={`text-left p-5 rounded-xl border transition-all ${
                      isSelected
                        ? 'bg-blue-50/50 border-blue-600'
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span className="font-semibold text-slate-700">{acc.currency}</span>
                      <span>{isSelected ? 'Selected' : 'Switch'}</span>
                    </div>
                    <div className="text-sm font-medium text-slate-700 mt-1 truncate">{acc.label}</div>
                    <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-2">
                      {acc.balance.formattedAvailable}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Recent Activity */}
          <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900">Recent Activity</h2>
              <button
                type="button"
                onClick={() => onNavigate('/personal/transactions')}
                className="text-xs font-semibold text-blue-600 hover:text-blue-700 whitespace-nowrap"
              >
                See all activity
              </button>
            </div>

            {personalTransactions.length === 0 ? (
              <div className="py-8 text-center space-y-3">
                <p className="text-sm text-slate-500">
                  No activity yet. Fund your wallet to start sending and receiving money.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('/personal/wallet')}
                  className="px-4 py-2 min-h-[40px] text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
                >
                  Add Money
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {personalTransactions.slice(0, 6).map((tx) => (
                  <div
                    key={tx.id}
                    className="py-3.5 flex items-center justify-between gap-4"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 truncate">{tx.description}</div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {new Date(tx.createdAt).toLocaleDateString()} · {formatStatusLabel(tx.status)}
                      </div>
                    </div>
                    <div className="flex items-center gap-4 shrink-0">
                      <div className="text-right font-mono tabular-nums">
                        <div className="text-sm font-semibold text-slate-900">{tx.formattedAmount}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedTxId(tx.id);
                          onNavigate('/personal/transactions');
                        }}
                        className="text-xs font-semibold text-blue-600 hover:text-blue-700"
                      >
                        Receipt
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 2. ADD MONEY / WALLET FUNDING (/personal/wallet) */}
      {subRoute === '/personal/wallet' && activeAccount && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 p-6 bg-white rounded-2xl border border-slate-200 space-y-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Add funds to {activeAccount.label}
              </h2>
              <p className="text-sm text-slate-500 mt-1">
                Choose a funding source and enter an amount. Funds appear in your available balance immediately.
              </p>
            </div>

            <form onSubmit={handleAddMoney} className="space-y-5">
              <div>
                <div className="text-xs font-medium text-slate-600 mb-2">Quick amount ({activeAccount.currency})</div>
                <div className="grid grid-cols-4 gap-2">
                  {['100.00', '250.00', '500.00', '1000.00'].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setTopUpAmount(preset)}
                      className={`py-2.5 min-h-[42px] rounded-lg border text-sm font-mono font-medium transition-colors ${
                        topUpAmount === preset
                          ? 'bg-blue-50 border-blue-600 text-blue-700'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {preset.replace('.00', '')}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="topup-amount" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Custom Amount ({activeAccount.currency})
                  </label>
                  <input
                    id="topup-amount"
                    type="text"
                    inputMode="decimal"
                    value={topUpAmount}
                    onChange={(e) => setTopUpAmount(e.target.value)}
                    placeholder="250.00"
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="topup-channel" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Funding Source
                  </label>
                  <select
                    id="topup-channel"
                    value={topUpChannel}
                    onChange={(e) => setTopUpChannel(e.target.value)}
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <option value="MTN_MOMO_GH">MTN Mobile Money</option>
                    <option value="TELECEL_CASH_GH">Telecel Cash</option>
                    <option value="GHIPSS_BANK_INSTANT">Instant Bank Transfer</option>
                  </select>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full sm:w-auto px-6 py-2.5 min-h-[44px] text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 rounded-xl transition-colors"
              >
                {submitting ? 'Adding funds...' : `Add ${activeAccount.currency} ${topUpAmount || '0.00'}`}
              </button>
            </form>
          </div>

          <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">Balance Summary</h3>
            <div className="space-y-3 text-sm">
              <div className="flex justify-between py-2.5 border-b border-slate-100">
                <span className="text-slate-600">Available to spend</span>
                <span className="font-mono font-bold text-slate-900">{activeAccount.balance.formattedAvailable}</span>
              </div>
              <div className="flex justify-between py-2.5 border-b border-slate-100">
                <span className="text-slate-600">Total balance</span>
                <span className="font-mono font-medium text-slate-800">{activeAccount.balance.formattedPosted}</span>
              </div>
              <div className="flex justify-between py-2.5 border-b border-slate-100">
                <span className="text-slate-600">Pending holds</span>
                <span className="font-mono font-medium text-amber-700">{activeAccount.balance.formattedPending}</span>
              </div>
              <div className="flex justify-between py-2.5">
                <span className="text-slate-600">Reserved</span>
                <span className="font-mono font-medium text-slate-700">{activeAccount.balance.formattedReserved}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 3. MULTI-CURRENCY ACCOUNTS (/personal/accounts) */}
      {subRoute === '/personal/accounts' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4">
            {personalAccounts.map((acc) => {
              const isSelected = acc.id === activeAccount?.id;
              const isEditing = editingAccountId === acc.id;
              const isConfirmingClose = confirmDeleteId === `acc:${acc.id}`;
              return (
                <div
                  key={acc.id}
                  className={`p-5 bg-white rounded-2xl border flex flex-col justify-between space-y-5 ${
                    isSelected ? 'border-blue-600' : 'border-slate-200'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                      <span className="font-semibold text-slate-700">{acc.currency} Account</span>
                      <div className="flex items-center gap-1">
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
                        {personalAccounts.length > 1 && (
                          <button
                            type="button"
                            aria-label={`Close ${acc.label}`}
                            onClick={() => {
                              setConfirmDeleteId(isConfirmingClose ? null : `acc:${acc.id}`);
                              setEditingAccountId(null);
                            }}
                            className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md"
                            title="Close account"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {isEditing ? (
                      <div className="mt-2 flex items-center gap-1.5">
                        <input
                          type="text"
                          aria-label="New account name"
                          value={editAccountLabel}
                          onChange={(e) => setEditAccountLabel(e.target.value)}
                          className="flex-1 min-w-0 px-2.5 py-1.5 text-sm border border-blue-400 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                        <button
                          type="button"
                          disabled={submitting}
                          aria-label="Save account name"
                          onClick={() => handleRenameAccount(acc.id)}
                          className="p-2 text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label="Cancel rename"
                          onClick={() => setEditingAccountId(null)}
                          className="p-2 text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <h3 className="text-base font-semibold text-slate-900 mt-1">{acc.label}</h3>
                    )}

                    {isConfirmingClose && (
                      <div className="mt-2.5 p-2.5 rounded-lg bg-red-50 border border-red-200 flex items-center justify-between gap-2 text-xs">
                        <span className="text-red-800 font-medium">Close this wallet?</span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() => handleCloseAccount(acc.id)}
                            className="px-2.5 py-1 font-semibold text-white bg-red-600 hover:bg-red-700 rounded-md"
                          >
                            Confirm Close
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

                    <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-3">
                      {acc.balance.formattedAvailable}
                    </div>
                    <div className="text-xs text-slate-500 mt-1">
                      Pending: {acc.balance.formattedPending}
                    </div>

                    {/* Permanent Auto-Created Account Checkout (Modifiable, Non-Deletable) */}
                    {(() => {
                      const accountCheckout = snapshot.paymentIntents.find(
                        (pi) => pi.id === acc.defaultCheckoutId || (pi.isAccountDefault && pi.merchantAccountId === acc.id)
                      );
                      if (!accountCheckout) return null;
                      const isEditingChk = editingAccountCheckoutId === accountCheckout.id;
                      const chkPath = `/checkout/${accountCheckout.id}`;
                      const chkFullUrl = buildAppDomainUrl(chkPath);

                      return (
                        <div className="mt-4 pt-3.5 border-t border-slate-100 space-y-2.5">
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-semibold text-slate-700">Account Checkout</span>
                            <span className="text-slate-500">Permanent · Protected</span>
                          </div>
                          <div className="text-[11px] font-mono text-slate-600 truncate">
                            ID: {accountCheckout.id}
                          </div>

                          {isEditingChk ? (
                            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                              <input
                                type="text"
                                aria-label={`Edit description for ${accountCheckout.id}`}
                                value={editAccChkDesc}
                                onChange={(e) => setEditAccChkDesc(e.target.value)}
                                placeholder="Checkout description"
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                              />
                              <div className="grid grid-cols-2 gap-2">
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  aria-label={`Edit amount for ${accountCheckout.id}`}
                                  value={editAccChkAmount}
                                  onChange={(e) => setEditAccChkAmount(e.target.value)}
                                  placeholder="Amount"
                                  className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                                />
                                <input
                                  type="text"
                                  aria-label={`Edit linked invoice for ${accountCheckout.id}`}
                                  value={editAccChkInvoice}
                                  onChange={(e) => setEditAccChkInvoice(e.target.value)}
                                  placeholder="Invoice # (optional)"
                                  className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                                />
                              </div>
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setEditingAccountCheckoutId(null)}
                                  className="px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-white border border-slate-200 rounded-md"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  disabled={submitting}
                                  onClick={() => handleUpdateAccountCheckout(accountCheckout.id)}
                                  className="px-2.5 py-1 text-[11px] font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md"
                                >
                                  Save
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2">
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <span className="font-medium text-slate-800 truncate">{accountCheckout.description}</span>
                                <span className="font-mono font-semibold text-slate-900 shrink-0">
                                  {accountCheckout.formattedAmount}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  aria-label={`Modify checkout ${accountCheckout.id}`}
                                  onClick={() => {
                                    setEditingAccountCheckoutId(accountCheckout.id);
                                    setEditAccChkDesc(accountCheckout.description);
                                    setEditAccChkAmount((Number(accountCheckout.amountMinor) / 100).toFixed(2));
                                    setEditAccChkInvoice(
                                      accountCheckout.linkedInvoiceNumber || accountCheckout.orderReference || ''
                                    );
                                  }}
                                  className="px-2 py-1 text-[11px] font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md inline-flex items-center gap-1"
                                >
                                  <Pencil className="w-3 h-3" />
                                  <span>Modify</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    navigator.clipboard?.writeText(chkFullUrl).catch(() => {});
                                    setCopiedCheckoutId(accountCheckout.id);
                                    setTimeout(() => setCopiedCheckoutId(null), 1800);
                                  }}
                                  className="px-2 py-1 text-[11px] font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md inline-flex items-center gap-1"
                                >
                                  {copiedCheckoutId === accountCheckout.id ? (
                                    <Check className="w-3 h-3 text-emerald-600" />
                                  ) : (
                                    <Copy className="w-3 h-3" />
                                  )}
                                  <span>{copiedCheckoutId === accountCheckout.id ? 'Copied' : 'Copy URL'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onNavigate(chkPath)}
                                  className="px-2 py-1 text-[11px] font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md inline-flex items-center gap-1"
                                >
                                  <span>Open</span>
                                  <ExternalLink className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                  <div className="flex items-center gap-2 pt-3 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedAccountId(acc.id);
                        onNavigate('/personal/wallet');
                      }}
                      className="flex-1 py-2 min-h-[40px] text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
                    >
                      Add Money
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedAccountId(acc.id);
                        onNavigate('/personal/send');
                      }}
                      className="flex-1 py-2 min-h-[40px] text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                    >
                      Send
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Open New Currency Account</h2>
            <p className="text-xs text-slate-500">
              Keep funds in separate currency wallets without conversion fees until you are ready to spend.
            </p>
            <form onSubmit={handleCreateAccount} className="space-y-4">
              <div>
                <label htmlFor="new-acc-label" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Account Name
                </label>
                <input
                  id="new-acc-label"
                  type="text"
                  value={newAccLabel}
                  onChange={(e) => setNewAccLabel(e.target.value)}
                  placeholder="e.g. Travel Savings"
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label htmlFor="new-acc-currency" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Currency
                </label>
                  <select
                    id="new-acc-currency"
                    value={newAccCurrency}
                    onChange={(e) => setNewAccCurrency(e.target.value as CurrencyCode)}
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    {Object.values(CURRENCIES).map((cur) => (
                      <option key={cur.code} value={cur.code}>
                        {cur.code} — {cur.name} ({cur.symbol})
                      </option>
                    ))}
                  </select>
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 min-h-[44px] text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl"
              >
                Open Account
              </button>
            </form>
          </div>
        </div>
      )}

      {/* 4. SEND MONEY & BANK TRANSFER (/personal/send & /personal/bank-transfer) */}
      {(subRoute === '/personal/send' || subRoute === '/personal/bank-transfer') && activeAccount && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 p-6 bg-white rounded-2xl border border-slate-200 space-y-5">
            {/* Transfer Method Tabs */}
            <div className="p-1 bg-slate-100 rounded-xl grid grid-cols-3 gap-1">
              {[
                { id: 'INTERNAL_LEDGER', label: 'Looma Connect', targetRoute: '/personal/send' },
                { id: 'MOBILE_MONEY', label: 'Mobile Money', targetRoute: '/personal/send' },
                { id: 'BANK_TRANSFER', label: 'Bank Transfer', targetRoute: '/personal/bank-transfer' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setSendChannel(tab.id as any);
                    setFormFeedback(null);
                    if (subRoute !== tab.targetRoute) {
                      onNavigate(tab.targetRoute);
                    }
                  }}
                  className={`py-2 px-2 min-h-[40px] rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                    sendChannel === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <form onSubmit={handleSendMoney} className="space-y-4">
              {sendChannel === 'INTERNAL_LEDGER' ? (
                <div className="space-y-2">
                  <label htmlFor="looma-connect-recipient" className="block text-xs font-medium text-slate-700">
                    Send to via Looma Connect — Email or Name ({activeAccount.currency})
                  </label>

                  {selectedConnectRecipient ? (
                    <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-full bg-blue-600 text-white font-semibold text-sm flex items-center justify-center shrink-0">
                          {selectedConnectRecipient.recipientType === 'BUSINESS' ? (
                            <Building2 className="w-4 h-4" />
                          ) : (
                            selectedConnectRecipient.displayName
                              .split(' ')
                              .map((part) => part[0])
                              .join('')
                              .slice(0, 2)
                              .toUpperCase()
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="text-sm font-semibold text-slate-900 truncate">
                              {selectedConnectRecipient.displayName}
                            </p>
                            <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                          </div>
                          <p className="text-xs text-slate-600 truncate">
                            {selectedConnectRecipient.email} ·{' '}
                            {selectedConnectRecipient.recipientType === 'BUSINESS' ? 'Business' : 'Personal'} ·{' '}
                            {selectedConnectRecipient.currency}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedConnectRecipient(null);
                          setConnectQuery('');
                          setShowConnectSuggestions(true);
                        }}
                        className="px-3 py-1.5 text-xs font-semibold text-blue-700 bg-white border border-blue-200 hover:bg-blue-50 rounded-lg shrink-0"
                      >
                        Change
                      </button>
                    </div>
                  ) : (
                    <div>
                      <div className="relative">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="looma-connect-recipient"
                          type="text"
                          autoComplete="off"
                          value={connectQuery}
                          onFocus={() => setShowConnectSuggestions(true)}
                          onBlur={() => setTimeout(() => setShowConnectSuggestions(false), 180)}
                          onChange={(e) => {
                            setConnectQuery(e.target.value);
                            setShowConnectSuggestions(true);
                          }}
                          placeholder="Enter email (e.g. ama.osei@looma.com) or full name"
                          className="w-full pl-10 pr-9 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                        {connectQuery && (
                          <button
                            type="button"
                            aria-label="Clear recipient search"
                            onClick={() => {
                              setConnectQuery('');
                              setShowConnectSuggestions(true);
                            }}
                            className="p-1 text-slate-400 hover:text-slate-600 absolute right-2.5 top-1/2 -translate-y-1/2"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>

                      {showConnectSuggestions && (
                        <div className="mt-1.5 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden divide-y divide-slate-100 max-h-64 overflow-y-auto z-20">
                          {(() => {
                            const q = connectQuery.trim().toLowerCase();
                            const matchesQuery = (r: { displayName: string; email: string; label: string }) =>
                              !q ||
                              r.displayName.toLowerCase().includes(q) ||
                              r.email.toLowerCase().includes(q) ||
                              r.label.toLowerCase().includes(q);
                            const serverFiltered = connectSuggestions.filter(matchesQuery);
                            const localFiltered = matchingCurrencyRecipients.filter(matchesQuery);
                            const list = serverFiltered.length > 0 ? serverFiltered : localFiltered;
                            if (list.length === 0) {
                              return (
                                <div className="p-3.5 text-xs text-slate-500">
                                  No {activeAccount.currency} Looma Connect contacts match "{connectQuery.trim()}".
                                </div>
                              );
                            }
                            return list.map((rec) => (
                              <button
                                key={rec.id}
                                type="button"
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  setSelectedConnectRecipient(rec);
                                  setConnectQuery(rec.email || rec.displayName);
                                  setShowConnectSuggestions(false);
                                }}
                                className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 transition-colors"
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <div className="w-8 h-8 rounded-full bg-slate-100 text-slate-700 font-semibold text-xs flex items-center justify-center shrink-0">
                                    {rec.recipientType === 'BUSINESS' ? (
                                      <Building2 className="w-3.5 h-3.5 text-blue-600" />
                                    ) : (
                                      <User className="w-3.5 h-3.5 text-slate-600" />
                                    )}
                                  </div>
                                  <div className="min-w-0">
                                    <p className="text-sm font-medium text-slate-900 truncate">{rec.displayName}</p>
                                    <p className="text-xs text-slate-500 truncate">{rec.email}</p>
                                  </div>
                                </div>
                                <span className="text-xs font-medium text-slate-500 shrink-0">
                                  {rec.recipientType === 'BUSINESS' ? 'Business' : 'Personal'} · {rec.currency}
                                </span>
                              </button>
                            ));
                          })()}
                        </div>
                      )}
                    </div>
                  )}

                  {!selectedConnectRecipient && matchingCurrencyRecipients.length > 0 && (
                    <div className="pt-1">
                      <p className="text-[11px] font-medium text-slate-500 mb-1.5">Quick send via Looma Connect</p>
                      <div className="flex flex-wrap gap-1.5">
                        {matchingCurrencyRecipients.slice(0, 4).map((rec) => (
                          <button
                            key={rec.id}
                            type="button"
                            onClick={() => {
                              setSelectedConnectRecipient(rec);
                              setConnectQuery(rec.email || rec.displayName);
                              setShowConnectSuggestions(false);
                            }}
                            className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-blue-50 hover:text-blue-700 border border-slate-200 hover:border-blue-200 rounded-lg transition-colors"
                          >
                            {rec.displayName}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : sendChannel === 'BANK_TRANSFER' ? (
                <div className="space-y-4">
                  <div className="p-4 bg-blue-50/70 rounded-xl border border-blue-100 flex items-start gap-3">
                    <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0 mt-0.5">
                      <Building2 className="w-4 h-4" />
                    </div>
                    <div className="text-xs text-slate-600 space-y-1">
                      <div className="font-semibold text-slate-900 text-sm">
                        Direct Bank Rail Transfer
                      </div>
                      <p>
                        Discover recipient banks across {connectCountries.length || 54} African countries or send internationally via SWIFT / IBAN.
                      </p>
                    </div>
                  </div>

                  {/* Destination Country / Bank Directory Selection */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="bank-country" className="block text-xs font-medium text-slate-700 mb-1.5">
                        Destination Country / Rail <span className="text-rose-500">*</span>
                      </label>
                      <CountrySelectSheet
                        id="bank-country"
                        title="Select country"
                        value={sendCountryCode}
                        disabled={connectCountriesLoading}
                        loading={connectCountriesLoading}
                        loadingLabel="Loading country directory..."
                        globalGroupLabel="Global Clearing"
                        options={[
                          ...connectCountries
                            .filter((c) => c.banks_available)
                            .map((c) => ({
                              value: c.code,
                              name: c.name,
                              subtitle: formatCountryRailSubtitle({
                                currency: c.currency,
                                count: c.bank_count,
                                unit: 'bank' as const,
                              }),
                              flagCode: c.code,
                              group: 'primary' as const,
                              searchKeywords: `${c.code} ${c.currency} ${c.calling_code || ''}`,
                            })),
                          {
                            value: 'INTL',
                            name: 'International Bank',
                            subtitle: 'SWIFT / IBAN',
                            flagCode: 'INTL',
                            group: 'global' as const,
                            searchKeywords: 'international swift iban global wire',
                          },
                        ]}
                        onChange={(nextCode) => {
                          setSendCountryCode(nextCode);
                          setBankName('');
                          setBankSwiftBic('');
                        }}
                      />
                      {connectCountriesError && (
                        <p className="text-[11px] text-rose-600 mt-1">{connectCountriesError}</p>
                      )}
                    </div>

                    {sendCountryCode !== 'INTL' && (
                      <div>
                        <label htmlFor="bank-directory-select" className="block text-xs font-medium text-slate-700 mb-1.5">
                          Recipient Bank Directory
                        </label>
                        <select
                          id="bank-directory-select"
                          value={selectedBankSlug}
                          disabled={connectProvidersLoading || !sendCountryCode}
                          onChange={(e) => {
                            const slug = e.target.value;
                            setSelectedBankSlug(slug);
                            if (slug === 'OTHER') {
                              setBankName('');
                              setBankSwiftBic('');
                              return;
                            }
                            const found = connectBanks.find((b) => b.slug === slug);
                            if (found) {
                              setBankName(found.name);
                              setBankSwiftBic(found.code || '');
                            }
                          }}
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
                              <option value="OTHER">
                                Other Bank in {selectedSendCountry?.name || sendCountryCode}
                              </option>
                            </>
                          )}
                        </select>
                        {connectProvidersError ? (
                          <p className="text-[11px] text-rose-600 mt-1">{connectProvidersError}</p>
                        ) : selectedDirectoryBank ? (
                          <div className="mt-1.5 flex items-center gap-2 text-[11px] text-slate-500">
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
                            <p className="min-w-0">
                              <span className="capitalize">{selectedDirectoryBank.type} bank</span>
                              {selectedDirectoryBank.brand_domain ? ` · ${selectedDirectoryBank.brand_domain}` : ''}
                              {selectedDirectoryBank.ussd ? ` · USSD ${selectedDirectoryBank.ussd}` : ''}
                            </p>
                          </div>
                        ) : null}
                      </div>
                    )}
                  </div>

                  {/* Bank Details Inputs */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="bank-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                        Bank Name <span className="text-rose-500">*</span>
                      </label>
                      <input
                        id="bank-name"
                        type="text"
                        required
                        value={bankName}
                        onChange={(e) => {
                          setBankName(e.target.value);
                          if (selectedDirectoryBank && e.target.value !== selectedDirectoryBank.name) {
                            setSelectedBankSlug('OTHER');
                          }
                        }}
                        placeholder="Select from directory or enter bank name"
                        className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                    <div>
                      <label htmlFor="bank-swift" className="block text-xs font-medium text-slate-700 mb-1.5">
                        {sendCountryCode === 'INTL' ? (
                          <>
                            SWIFT / BIC Code <span className="text-rose-500">*</span>
                          </>
                        ) : (
                          'Bank / Branch / SWIFT Code'
                        )}
                      </label>
                      <input
                        id="bank-swift"
                        type="text"
                        required={sendCountryCode === 'INTL'}
                        value={bankSwiftBic}
                        onChange={(e) => setBankSwiftBic(e.target.value.toUpperCase())}
                        placeholder={selectedDirectoryBank?.code || 'Enter bank code or SWIFT/BIC'}
                        className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono uppercase border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="bank-account-number" className="block text-xs font-medium text-slate-700 mb-1.5">
                        Recipient Account Number / IBAN <span className="text-rose-500">*</span>
                      </label>
                      <input
                        id="bank-account-number"
                        type="text"
                        required
                        value={bankAccountNumber}
                        onChange={(e) => setBankAccountNumber(e.target.value)}
                        placeholder="Enter account number or IBAN"
                        className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                    <div>
                      <label htmlFor="bank-recipient-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                        Account Holder / Recipient Name <span className="text-rose-500">*</span>
                      </label>
                      <input
                        id="bank-recipient-name"
                        type="text"
                        required
                        value={bankRecipientName}
                        onChange={(e) => setBankRecipientName(e.target.value)}
                        placeholder="Recipient full legal name"
                        className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="p-4 bg-emerald-50/70 rounded-xl border border-emerald-100 flex items-start gap-3">
                    <div className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0 mt-0.5">
                      <Smartphone className="w-4 h-4" />
                    </div>
                    <div className="text-xs text-slate-600 space-y-1">
                      <div className="font-semibold text-slate-900 text-sm">
                        Mobile Money Network Discovery
                      </div>
                      <p>
                        Pick the recipient country or type their phone number to match mobile money operators and prefixes automatically.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="momo-country" className="block text-xs font-medium text-slate-700 mb-1.5">
                        Destination Country <span className="text-rose-500">*</span>
                      </label>
                      <CountrySelectSheet
                        id="momo-country"
                        title="Select country"
                        value={sendCountryCode}
                        disabled={connectCountriesLoading}
                        loading={connectCountriesLoading}
                        loadingLabel="Loading countries..."
                        options={connectCountries
                          .filter((c) => c.mobile_money_available)
                          .map((c) => ({
                            value: c.code,
                            name: c.name,
                            subtitle: formatCountryRailSubtitle({
                              currency: c.currency,
                              callingCode: c.calling_code || undefined,
                              count: c.mobile_money_provider_count,
                              unit: 'wallet' as const,
                            }),
                            flagCode: c.code,
                            group: 'primary' as const,
                            searchKeywords: `${c.code} ${c.currency} ${c.calling_code || ''}`,
                          }))}
                        onChange={(nextCode) => {
                          setSendCountryCode(nextCode);
                          setMomoResolution(null);
                          setMomoResolveError(null);
                        }}
                      />
                      {connectCountriesError && (
                        <p className="text-[11px] text-rose-600 mt-1">{connectCountriesError}</p>
                      )}
                    </div>

                    <div>
                      <label htmlFor="momo-provider" className="block text-xs font-medium text-slate-700 mb-1.5">
                        Mobile Money Operator <span className="text-rose-500">*</span>
                      </label>
                      <select
                        id="momo-provider"
                        value={selectedMomoProviderId}
                        disabled={connectProvidersLoading || connectMomoProviders.length === 0}
                        onChange={(e) => setSelectedMomoProviderId(e.target.value)}
                        className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg bg-white text-slate-900 disabled:bg-slate-50"
                      >
                        {connectProvidersLoading ? (
                          <option value="">Loading mobile money operators...</option>
                        ) : connectMomoProviders.length === 0 ? (
                          <option value="">No mobile money operators listed</option>
                        ) : (
                          connectMomoProviders.map((prov) => (
                            <option key={prov.id} value={prov.id}>
                              {prov.name} ({prov.operator})
                            </option>
                          ))
                        )}
                      </select>
                      {connectProvidersError ? (
                        <p className="text-[11px] text-rose-600 mt-1">{connectProvidersError}</p>
                      ) : selectedMomoProvider ? (
                        <p className="text-[11px] text-slate-500 mt-1">
                          {selectedMomoProvider.operator}
                          {selectedMomoProvider.ussd_code ? ` · USSD ${selectedMomoProvider.ussd_code}` : ''}
                          {selectedMomoProvider.msisdn_prefixes && selectedMomoProvider.msisdn_prefixes.length > 0
                            ? ` · Prefixes: ${selectedMomoProvider.msisdn_prefixes.slice(0, 5).join(', ')}`
                            : ''}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="recipient-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                        Recipient Full Name <span className="text-rose-500">*</span>
                      </label>
                      <input
                        id="recipient-name"
                        type="text"
                        required
                        value={recipientLabel}
                        onChange={(e) => setRecipientLabel(e.target.value)}
                        placeholder="Recipient full name"
                        className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                    <div>
                      <label htmlFor="recipient-id" className="block text-xs font-medium text-slate-700 mb-1.5">
                        Mobile Money Wallet Number <span className="text-rose-500">*</span>
                      </label>
                      <div className="flex items-stretch border border-slate-300 rounded-lg overflow-hidden focus-within:ring-2 focus-within:ring-blue-600">
                        {selectedSendCountry?.calling_code && (
                          <span className="inline-flex items-center px-3 bg-slate-50 border-r border-slate-200 text-xs font-mono font-semibold text-slate-700 select-none">
                            {selectedSendCountry.calling_code}
                          </span>
                        )}
                        <input
                          id="recipient-id"
                          type="tel"
                          inputMode="tel"
                          required
                          value={recipientIdentifier}
                          onChange={(e) => setRecipientIdentifier(e.target.value)}
                          placeholder="Enter phone number"
                          className="flex-1 min-w-0 px-3.5 py-2.5 min-h-[44px] text-sm font-mono bg-white focus:outline-none"
                        />
                      </div>
                      {momoResolveError ? (
                        <p data-testid="personal-momo-resolve-error" className="text-[11px] text-rose-600 mt-1">
                          {momoResolveError}
                        </p>
                      ) : momoResolution ? (
                        <p
                          data-testid="personal-momo-resolve-hint"
                          className={`text-[11px] mt-1 ${
                            momoResolution.confidence === 'prefix_match'
                              ? 'text-emerald-700'
                              : 'text-slate-500'
                          }`}
                        >
                          {momoResolution.confidence === 'prefix_match' && momoResolution.matches.length > 0
                            ? `Prefix ${momoResolution.matched_prefix} matches ${momoResolution.matches.map((m) => m.name).join(' / ')} (${momoResolution.country_name})`
                            : `Valid ${momoResolution.country_name} number (${momoResolution.normalized_phone})`}
                        </p>
                      ) : null}
                    </div>
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="send-amount" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Amount ({activeAccount.currency})
                </label>
                <input
                  id="send-amount"
                  type="text"
                  inputMode="decimal"
                  value={sendAmount}
                  onChange={(e) => setSendAmount(e.target.value)}
                  placeholder="100.00"
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-base font-mono border border-slate-300 rounded-lg"
                />
                <div className="flex flex-wrap gap-2 mt-2">
                  {['50.00', '100.00', '250.00', '500.00'].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setSendAmount(amt)}
                      className="px-3 py-1.5 text-xs font-mono font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg"
                    >
                      {activeAccount.currency} {amt.replace('.00', '')}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="send-memo" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Note (optional)
                </label>
                <input
                  id="send-memo"
                  type="text"
                  value={sendDescription}
                  onChange={(e) => setSendDescription(e.target.value)}
                  placeholder="What is this payment for?"
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg"
                />
              </div>

              {(() => {
                const currency = (activeAccount.currency || 'GHS') as CurrencyCode;
                const parsedMinor = safeParseTransferAmountMinor(sendAmount, currency);
                const liveQuote = calculateTransferFeeQuote(parsedMinor ?? 0n, currency, sendChannel);
                const availableMinor = BigInt(activeAccount.balance.availableMinor);
                const exceedsAvailable =
                  parsedMinor !== null && liveQuote.totalSendingMinor > availableMinor;

                return (
                  <button
                    type="submit"
                    disabled={submitting || exceedsAvailable}
                    className="w-full py-3 px-4 min-h-[46px] text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 rounded-xl transition-colors"
                  >
                    {submitting
                      ? 'Processing Transfer...'
                      : sendChannel === 'BANK_TRANSFER'
                        ? liveQuote.amountMinor > 0n
                          ? `Initiate Bank Transfer (${liveQuote.formattedTotalSending})`
                          : 'Initiate Direct Bank Transfer'
                        : liveQuote.amountMinor > 0n
                          ? `Send ${liveQuote.formattedTotalSending}`
                          : 'Send Money Now'}
                  </button>
                );
              })()}
            </form>
          </div>

          {(() => {
            const currency = (activeAccount.currency || 'GHS') as CurrencyCode;
            const parsedMinor = safeParseTransferAmountMinor(sendAmount, currency);
            const hasInvalidAmount = sendAmount.trim().length > 0 && parsedMinor === null;
            const liveQuote = calculateTransferFeeQuote(parsedMinor ?? 0n, currency, sendChannel);
            const availableMinor = BigInt(activeAccount.balance.availableMinor);
            const exceedsAvailable =
              parsedMinor !== null && liveQuote.totalSendingMinor > availableMinor;
            const trimmedNote = sendDescription.trim();
            const methodLabel =
              sendChannel === 'INTERNAL_LEDGER'
                ? 'Looma Connect'
                : sendChannel === 'MOBILE_MONEY'
                  ? 'Mobile Money'
                  : 'Direct Bank Rail';

            return (
              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden h-fit">
                <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
                  <h3 className="text-base font-semibold text-slate-900">Looma Transfer Summary</h3>
                  <span className="text-xs font-medium text-slate-500">{methodLabel}</span>
                </div>

                <div className="px-6 py-2 divide-y divide-slate-100 text-sm">
                  <div className="py-3 flex items-start justify-between gap-3">
                    <span className="text-slate-500 shrink-0">Recipient</span>
                    <span className="font-medium text-slate-900 text-right truncate">
                      {sendChannel === 'INTERNAL_LEDGER'
                        ? selectedConnectRecipient
                          ? `${selectedConnectRecipient.displayName} (${selectedConnectRecipient.email})`
                          : connectQuery.trim() || 'Enter email or name'
                        : sendChannel === 'BANK_TRANSFER'
                          ? bankRecipientName || 'Enter recipient name'
                          : recipientLabel || '—'}
                    </span>
                  </div>

                  {sendChannel === 'BANK_TRANSFER' && (
                    <>
                      <div className="py-3 flex items-start justify-between gap-3">
                        <span className="text-slate-500 shrink-0">Bank & Code</span>
                        <div className="text-right min-w-0">
                          <div className="font-medium text-slate-900 truncate">{bankName || '—'}</div>
                          <div className="text-xs font-mono text-slate-500 mt-0.5">
                            {bankSwiftBic ? `Code/SWIFT: ${bankSwiftBic}` : 'No code entered'}
                          </div>
                        </div>
                      </div>
                      <div className="py-3 flex items-start justify-between gap-3">
                        <span className="text-slate-500 shrink-0">Account Number</span>
                        <span className="font-mono text-slate-900 text-right truncate">
                          {bankAccountNumber || '—'}
                        </span>
                      </div>
                      <div className="py-3 flex items-center justify-between gap-3">
                        <span className="text-slate-500">Destination Country</span>
                        <span className="font-medium text-slate-900">
                          {sendCountryCode === 'INTL'
                            ? 'International (SWIFT / IBAN)'
                            : selectedSendCountry?.name || sendCountryCode || '—'}
                        </span>
                      </div>
                    </>
                  )}

                  {sendChannel === 'MOBILE_MONEY' && (
                    <>
                      <div className="py-3 flex items-start justify-between gap-3">
                        <span className="text-slate-500 shrink-0">Mobile Money Operator</span>
                        <div className="text-right min-w-0">
                          <div className="font-medium text-slate-900 truncate">
                            {selectedMomoProvider?.name || '—'}
                          </div>
                          {selectedSendCountry && (
                            <div className="text-xs text-slate-500 mt-0.5">
                              {selectedSendCountry.name} ({selectedSendCountry.currency})
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="py-3 flex items-start justify-between gap-3">
                        <span className="text-slate-500 shrink-0">Wallet Number</span>
                        <span className="font-mono text-slate-900 text-right truncate">
                          {recipientIdentifier || '—'}
                        </span>
                      </div>
                    </>
                  )}

                  <div className="py-3 flex items-start justify-between gap-3">
                    <span className="text-slate-500 shrink-0">From Wallet</span>
                    <div className="text-right min-w-0">
                      <div className="font-medium text-slate-900 truncate">{activeAccount.label}</div>
                      <div className="text-xs font-mono tabular-nums text-slate-500 mt-0.5">
                        Available: {activeAccount.balance.formattedAvailable}
                      </div>
                    </div>
                  </div>

                  <div className="py-3 flex items-center justify-between gap-3">
                    <span className="text-slate-500">Transfer Amount</span>
                    <span className="font-mono tabular-nums font-medium text-slate-900">
                      {hasInvalidAmount ? 'Invalid amount' : liveQuote.formattedAmount}
                    </span>
                  </div>

                  <div className="py-3 flex items-start justify-between gap-3">
                    <div>
                      <div className="text-slate-500">
                        Transfer Fee ({liveQuote.ratePercentLabel})
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        Amount tier: {liveQuote.tierLabel}
                      </div>
                    </div>
                    <span className="font-mono tabular-nums font-medium text-slate-900 shrink-0">
                      {hasInvalidAmount ? '—' : liveQuote.formattedFee}
                    </span>
                  </div>

                  <div className="py-3 flex items-start justify-between gap-3">
                    <span className="text-slate-500 shrink-0">Note</span>
                    <span
                      className={`text-right break-words max-w-[65%] ${
                        trimmedNote ? 'font-medium text-slate-900' : 'text-slate-400 italic'
                      }`}
                    >
                      {trimmedNote || 'No note added'}
                    </span>
                  </div>

                  <div className="py-3 flex items-center justify-between gap-3">
                    <span className="text-slate-500">Estimated Arrival</span>
                    <span className="font-medium text-slate-900">
                      {sendChannel === 'BANK_TRANSFER'
                        ? 'Instant (GIP) / Same-day'
                        : 'Instant'}
                    </span>
                  </div>
                </div>

                {/* Total Sending Footer */}
                <div className="px-6 py-4 bg-slate-50/80 border-t border-slate-200 space-y-2">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-sm font-semibold text-slate-900">Total Sending</span>
                    <span className="text-xl font-bold font-mono tabular-nums text-slate-900">
                      {hasInvalidAmount ? '—' : liveQuote.formattedTotalSending}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>Recipient receives</span>
                    <span className="font-mono tabular-nums font-medium text-slate-700">
                      {hasInvalidAmount ? '—' : liveQuote.formattedAmount}
                    </span>
                  </div>

                  {exceedsAvailable && (
                    <div
                      role="alert"
                      className="mt-2 p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700 flex items-center gap-2"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
                      <span>
                        Total sending exceeds your available balance of {activeAccount.balance.formattedAvailable}.
                      </span>
                    </div>
                  )}
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* 5. REQUEST MONEY (/personal/receive) */}
      {subRoute === '/personal/receive' && activeAccount && (() => {
        const personalLinks = snapshot.paymentLinks.filter((l) => l.ownerType === 'PERSONAL');
        const previewSlug =
          linkTitle
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .slice(0, 36) || 'payment-request';

        return (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Studio: Create Personal Payment Link */}
            <div className="lg:col-span-5 p-6 bg-white rounded-2xl border border-slate-200 space-y-5">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Create a Payment Link</h2>
                <p className="text-xs text-slate-500 mt-1">
                  Share a hosted payment page on your app domain. Funds deposit into {activeAccount.label}.
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                <div className="text-[11px] font-medium text-slate-500">App-domain link preview</div>
                <div className="text-xs font-mono text-blue-700 break-all">
                  {formatDisplayDomainUrl(`/pay/${previewSlug}`)}
                </div>
              </div>

              <form onSubmit={handleCreatePersonalLink} className="space-y-4">
                <div>
                  <label htmlFor="plink-title" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Request Title
                  </label>
                  <input
                    id="plink-title"
                    type="text"
                    value={linkTitle}
                    onChange={(e) => {
                      setLinkTitle(e.target.value);
                      setPersonalLinkPreviewSource('draft');
                    }}
                    placeholder="e.g. Dinner split or Design invoice"
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="plink-amount" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Amount ({activeAccount.currency})
                  </label>
                  <input
                    id="plink-amount"
                    type="text"
                    inputMode="decimal"
                    value={linkAmount}
                    onChange={(e) => {
                      setLinkAmount(e.target.value);
                      setPersonalLinkPreviewSource('draft');
                    }}
                    placeholder="150.00"
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="plink-desc" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Message (optional)
                  </label>
                  <input
                    id="plink-desc"
                    type="text"
                    value={linkDescription}
                    onChange={(e) => {
                      setLinkDescription(e.target.value);
                      setPersonalLinkPreviewSource('draft');
                    }}
                    placeholder="Add a note for the sender"
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 min-h-[44px] text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 rounded-xl transition-colors"
                >
                  Create Payment Link
                </button>
              </form>
            </div>

            {/* Right Column: Live Desktop/Mobile Payment Link Preview + Personal Payment Links */}
            <div className="lg:col-span-7 space-y-6">
              {(() => {
                const activePersonalLink =
                  personalLinks.find((l) => l.id === selectedPersonalLinkId) || personalLinks[0] || null;
                const showPersonalDraft = personalLinkPreviewSource === 'draft' || !activePersonalLink;
                const isEditingActivePersonal =
                  !showPersonalDraft && !!activePersonalLink && editingLinkId === activePersonalLink.id;
                const isMobilePersonalPreview = personalLinkPreviewDevice === 'mobile';
                const pLinkPath = showPersonalDraft
                  ? `/pay/${previewSlug}`
                  : extractAppPayPath(activePersonalLink.urlSlug);
                const pLinkFullUrl = buildAppDomainUrl(pLinkPath);
                const pTitle = showPersonalDraft
                  ? linkTitle.trim() || 'Payment Request'
                  : isEditingActivePersonal
                  ? editLinkTitle.trim() || 'Payment Request'
                  : activePersonalLink.title;
                const pDesc = showPersonalDraft
                  ? linkDescription
                  : isEditingActivePersonal
                  ? editLinkDesc
                  : activePersonalLink.description;
                const formatPersonalDraftAmt = (curr: string, raw: string) => {
                  const num = Number.parseFloat(raw.replace(/[^0-9.]/g, ''));
                  const sym =
                    curr === 'GHS' ? 'GH₵' : curr === 'USD' ? '$' : curr === 'EUR' ? '€' : curr === 'GBP' ? '£' : `${curr} `;
                  return Number.isFinite(num)
                    ? `${sym}${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                    : `${sym}0.00`;
                };
                const pAmount = showPersonalDraft
                  ? formatPersonalDraftAmt(activeAccount.currency, linkAmount)
                  : isEditingActivePersonal
                  ? formatPersonalDraftAmt(activePersonalLink.currency, editLinkAmount)
                  : activePersonalLink.formattedAmount;

                return (
                  <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                    <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-slate-900">Payment Link Live Preview</span>
                          {showPersonalDraft && (
                            <span className="px-1.5 py-0.5 text-[10px] font-medium bg-blue-50 text-blue-700 rounded">
                              Draft Preview
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 truncate">
                          {formatDisplayDomainUrl(pLinkPath)}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {showPersonalDraft && activePersonalLink && (
                          <button
                            type="button"
                            onClick={() => setPersonalLinkPreviewSource('saved')}
                            className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                          >
                            View Saved
                          </button>
                        )}
                        <div
                          role="group"
                          aria-label="Personal payment link preview viewport"
                          className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg border border-slate-200/70"
                        >
                          <button
                            type="button"
                            aria-label="Desktop payment link preview"
                            aria-pressed={personalLinkPreviewDevice === 'desktop'}
                            onClick={() => setPersonalLinkPreviewDevice('desktop')}
                            className={`px-2.5 py-1.5 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 transition-colors ${
                              personalLinkPreviewDevice === 'desktop'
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
                            aria-pressed={personalLinkPreviewDevice === 'mobile'}
                            onClick={() => setPersonalLinkPreviewDevice('mobile')}
                            className={`px-2.5 py-1.5 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 transition-colors ${
                              personalLinkPreviewDevice === 'mobile'
                                ? 'bg-white text-slate-900 shadow-xs'
                                : 'text-slate-500 hover:text-slate-900'
                            }`}
                          >
                            <Smartphone className="w-3.5 h-3.5" />
                            <span>Mobile</span>
                          </button>
                        </div>
                        {!showPersonalDraft && activePersonalLink && (
                          <button
                            type="button"
                            onClick={() => onNavigate(pLinkPath)}
                            className="px-3 py-1.5 min-h-[34px] text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg inline-flex items-center gap-1.5"
                          >
                            <span>Open Page</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div
                      data-personal-link-preview-mode={personalLinkPreviewDevice}
                      className="p-4 sm:p-5 bg-slate-100/75 overflow-x-auto"
                    >
                      <div
                        className={
                          isMobilePersonalPreview
                            ? 'w-[340px] max-w-full mx-auto bg-white rounded-[28px] border-[4px] border-slate-900 shadow-sm overflow-hidden'
                            : 'w-full min-w-[540px] bg-white rounded-xl border border-slate-200/90 shadow-xs overflow-hidden'
                        }
                      >
                        {isMobilePersonalPreview ? (
                          <div className="px-4 pt-2.5 pb-2 bg-slate-900 text-white">
                            <div className="flex items-center justify-between text-[10px] font-medium">
                              <span className="font-mono">9:41</span>
                              <span className="w-16 h-3.5 rounded-full bg-slate-800 border border-slate-700" aria-hidden="true" />
                              <span className="text-slate-300">5G · 100%</span>
                            </div>
                            <div className="mt-2 pt-1.5 border-t border-slate-800 flex items-center justify-between text-[10px] text-slate-300">
                              <span className="inline-flex items-center gap-1 truncate">
                                <Lock className="w-3 h-3 text-emerald-400 shrink-0" />
                                <span className="font-mono truncate">{pLinkPath}</span>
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
                              <span className="truncate">{formatDisplayDomainUrl(pLinkPath)}</span>
                            </div>
                            <span className="text-[10px] font-medium text-slate-400">Looma Link</span>
                          </div>
                        )}

                        <div className={isMobilePersonalPreview ? 'flex flex-col' : 'grid grid-cols-12'}>
                          <div
                            className={
                              isMobilePersonalPreview
                                ? 'p-5 text-center border-b border-slate-200 space-y-2 flex flex-col items-center'
                                : 'col-span-5 p-5 border-r border-slate-200 bg-slate-50/70 flex flex-col justify-between gap-4'
                            }
                          >
                            <div className={isMobilePersonalPreview ? 'space-y-2 flex flex-col items-center' : 'space-y-3'}>
                              <div className={isMobilePersonalPreview ? 'flex flex-col items-center gap-2' : 'flex items-center gap-2.5'}>
                                <CheckoutBrandBadge name={snapshot.user.fullName} accent="blue" size="sm" />
                                <div className={isMobilePersonalPreview ? 'text-center' : 'min-w-0'}>
                                  <div className="text-xs font-semibold text-slate-900 truncate">
                                    {snapshot.user.fullName}
                                  </div>
                                  <div className="text-[11px] text-slate-500">Personal Request</div>
                                </div>
                              </div>
                              <div>
                                <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                                  {pAmount}
                                </div>
                                <div className="text-xs font-semibold text-slate-900 mt-1">{pTitle}</div>
                                {pDesc && <p className="text-[11px] text-slate-500 mt-0.5">{pDesc}</p>}
                              </div>
                            </div>

                            {!isMobilePersonalPreview && (
                              <div className="pt-3 border-t border-slate-200 flex items-center gap-3">
                                <div className="p-1 bg-white border border-slate-200 rounded-lg shrink-0">
                                  <QrCodeSvg value={pLinkFullUrl} size={60} label={`QR for ${pTitle}`} />
                                </div>
                                <div className="text-[11px] text-slate-500 leading-snug">
                                  <div className="font-semibold text-slate-800">Scan to pay</div>
                                  <div>Instant delivery to {activeAccount.label}</div>
                                </div>
                              </div>
                            )}
                          </div>

                          <div className={isMobilePersonalPreview ? 'p-4 space-y-3' : 'col-span-7 p-5 space-y-3.5 flex flex-col justify-center'}>
                            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl">
                              {(['MOMO', 'CARD', 'LOOMA'] as const).map((railId) => (
                                <button
                                  key={railId}
                                  type="button"
                                  onClick={() => setPersonalLinkPreviewRail(railId)}
                                  className={`py-1.5 px-2 text-[11px] font-semibold rounded-lg transition-colors ${
                                    personalLinkPreviewRail === railId
                                      ? 'bg-white text-slate-900 shadow-xs'
                                      : 'text-slate-600 hover:text-slate-900'
                                  }`}
                                >
                                  {railId === 'MOMO' ? 'MoMo' : railId === 'CARD' ? 'Card' : 'Looma'}
                                </button>
                              ))}
                            </div>
                            <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 font-mono text-xs text-slate-700">
                              {personalLinkPreviewRail === 'MOMO'
                                ? '+233 24 891 4402 · MTN MoMo'
                                : personalLinkPreviewRail === 'CARD'
                                ? '4242 •••• •••• 4242 · 3-D Secure'
                                : 'friend@looma.com · Looma Wallet'}
                            </div>
                            <button
                              type="button"
                              disabled={submitting || showPersonalDraft || !activePersonalLink?.active}
                              onClick={() => !showPersonalDraft && activePersonalLink && handleCollectPersonalLink(activePersonalLink.id)}
                              className="w-full py-2.5 px-4 min-h-[40px] text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 rounded-xl transition-colors"
                            >
                              {showPersonalDraft ? `Send ${pAmount}` : activePersonalLink?.active ? `Send ${pAmount}` : 'Link Paused'}
                            </button>
                          </div>
                        </div>

                        {isMobilePersonalPreview && (
                          <div className="py-2 bg-white flex justify-center border-t border-slate-100" aria-hidden="true">
                            <span className="w-24 h-1 rounded-full bg-slate-300" />
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })()}

              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-slate-900">Your Payment Links</h2>
                  <span className="text-xs text-slate-500">
                    {personalLinks.length} {personalLinks.length === 1 ? 'link' : 'links'}
                  </span>
                </div>

                {personalLinks.length === 0 ? (
                  <div className="p-10 text-center text-sm text-slate-500">
                    No payment links yet. Create one on the left to request money easily.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200">
                    {personalLinks.map((link) => {
                      const isEditing = editingLinkId === link.id;
                      const isConfirmingDel = confirmDeleteId === `plink:${link.id}`;
                      const isQrOpen = expandedQrLinkId === link.id;
                    const relPath = extractAppPayPath(link.urlSlug);
                    const fullUrl = buildAppDomainUrl(relPath);
                    const displayUrl = formatDisplayDomainUrl(relPath);

                    return (
                      <div key={link.id} className="p-6 space-y-3">
                        {isEditing ? (
                          <div className="space-y-3">
                            <input
                              type="text"
                              aria-label="Edit payment link title"
                              value={editLinkTitle}
                              onChange={(e) => setEditLinkTitle(e.target.value)}
                              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                              placeholder="Title"
                            />
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              <input
                                type="text"
                                inputMode="decimal"
                                aria-label="Edit payment link amount"
                                value={editLinkAmount}
                                onChange={(e) => setEditLinkAmount(e.target.value)}
                                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                                placeholder="Amount"
                              />
                              <input
                                type="text"
                                aria-label="Edit payment link description"
                                value={editLinkDesc}
                                onChange={(e) => setEditLinkDesc(e.target.value)}
                                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                                placeholder="Description"
                              />
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={submitting}
                                onClick={() => handleUpdatePersonalLink(link.id)}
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
                                  setSelectedPersonalLinkId(link.id);
                                  setPersonalLinkPreviewSource('saved');
                                }}
                                className="min-w-0 flex-1 text-left"
                              >
                                <div className="font-semibold text-sm text-slate-900">{link.title}</div>
                                <div className="text-xs text-slate-500 mt-0.5">
                                  <span className={link.active ? 'text-emerald-700 font-medium' : 'text-amber-700 font-medium'}>
                                    {link.active ? 'Active' : 'Paused'}
                                  </span>{' '}
                                  · Paid {link.collectionsCount}{' '}
                                  {link.collectionsCount === 1 ? 'time' : 'times'} · {link.currency}
                                </div>
                                {link.description && (
                                  <p className="text-xs text-slate-600 mt-1">{link.description}</p>
                                )}
                              </button>
                              <span className="font-mono tabular-nums font-bold text-base text-slate-900 whitespace-nowrap">
                                {link.formattedAmount}
                              </span>
                            </div>

                            <div className="pt-1">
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
                                    Hosted payment request QR
                                  </div>
                                  <div className="text-xs font-mono text-slate-600 break-all">{fullUrl}</div>
                                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        navigator.clipboard?.writeText(fullUrl).catch(() => {});
                                        setCopiedSlug(link.id);
                                        setTimeout(() => setCopiedSlug(null), 1800);
                                      }}
                                      className="px-3 py-1.5 min-h-[32px] text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg inline-flex items-center gap-1"
                                    >
                                      {copiedSlug === link.id ? (
                                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                                      ) : (
                                        <Copy className="w-3.5 h-3.5" />
                                      )}
                                      <span>{copiedSlug === link.id ? 'Copied' : 'Copy Full URL'}</span>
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
                                    onClick={() => handleDeletePersonalLink(link.id)}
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
                                    setCopiedSlug(link.id);
                                    setTimeout(() => setCopiedSlug(null), 1800);
                                  }}
                                  className="px-2.5 py-1.5 min-h-[34px] text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center gap-1"
                                >
                                  {copiedSlug === link.id ? (
                                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5" />
                                  )}
                                  <span>{copiedSlug === link.id ? 'Copied' : 'Copy Link'}</span>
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
                                  onClick={() => handleCollectPersonalLink(link.id)}
                                  className="px-2.5 py-1.5 min-h-[34px] text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:text-slate-400 rounded-lg"
                                >
                                  Receive Payment
                                </button>
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  aria-label={`Edit ${link.title}`}
                                  onClick={() => {
                                    setSelectedPersonalLinkId(link.id);
                                    setPersonalLinkPreviewSource('saved');
                                    setEditingLinkId(link.id);
                                    setEditLinkTitle(link.title);
                                    setEditLinkDesc(link.description);
                                    setEditLinkAmount((Number(link.amountMinor) / 100).toFixed(2));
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
                                  onClick={() => handleTogglePersonalLink(link.id, !link.active)}
                                  className="px-2.5 py-1.5 min-h-[34px] text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1"
                                >
                                  {link.active ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                                  <span>{link.active ? 'Pause' : 'Resume'}</span>
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Delete ${link.title}`}
                                  onClick={() => setConfirmDeleteId(isConfirmingDel ? null : `plink:${link.id}`)}
                                  className="px-2.5 py-1.5 min-h-[34px] text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg inline-flex items-center gap-1"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>Delete</span>
                                </button>
                              </div>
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



      {/* 7. SUBSCRIPTIONS (/personal/subscriptions) */}
      {subRoute === '/personal/subscriptions' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 p-6 bg-white rounded-2xl border border-slate-200 space-y-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Your Recurring Bills</h2>
              <p className="text-xs text-slate-500 mt-1">
                Pay early, edit details, pause, cancel, or remove recurring bills anytime.
              </p>
            </div>
            {snapshot.subscriptions.length === 0 ? (
              <div className="p-8 text-center border border-dashed border-slate-200 rounded-xl text-sm text-slate-500">
                You have no recurring bills yet. Add one on the right.
              </div>
            ) : (
              <div className="space-y-4">
                {snapshot.subscriptions.map((sub) => {
                  const isEditing = editingSubId === sub.id;
                  const isConfirmingDel = confirmDeleteId === `sub:${sub.id}`;
                  return (
                    <div
                      key={sub.id}
                      className="p-5 rounded-xl border border-slate-200 flex flex-col justify-between space-y-4"
                    >
                      {isEditing ? (
                        <div className="space-y-3">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <input
                              type="text"
                              aria-label="Edit recurring bill merchant"
                              value={editSubMerchant}
                              onChange={(e) => setEditSubMerchant(e.target.value)}
                              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                              placeholder="Merchant name"
                            />
                            <input
                              type="text"
                              aria-label="Edit recurring bill plan"
                              value={editSubPlan}
                              onChange={(e) => setEditSubPlan(e.target.value)}
                              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                              placeholder="Plan name"
                            />
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <input
                              type="text"
                              inputMode="decimal"
                              aria-label="Edit recurring bill amount"
                              value={editSubAmount}
                              onChange={(e) => setEditSubAmount(e.target.value)}
                              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                              placeholder="Amount"
                            />
                            <select
                              aria-label="Edit billing interval"
                              value={editSubInterval}
                              onChange={(e) => setEditSubInterval(e.target.value as 'MONTHLY' | 'ANNUAL')}
                              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                            >
                              <option value="MONTHLY">Monthly</option>
                              <option value="ANNUAL">Annual</option>
                            </select>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={submitting}
                              onClick={() => handleUpdateSubscription(sub.id)}
                              className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
                            >
                              Save Changes
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingSubId(null)}
                              className="px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="space-y-1">
                            <div className="flex items-start justify-between gap-3">
                              <div>
                                <div className="text-xs text-slate-500">
                                  {sub.interval === 'MONTHLY' ? 'Monthly' : 'Annual'} · {formatStatusLabel(sub.status)}
                                </div>
                                <h3 className="text-base font-semibold text-slate-900 mt-0.5">{sub.merchantName}</h3>
                                <p className="text-xs text-slate-600">{sub.planName}</p>
                              </div>
                              <div className="text-lg font-bold font-mono tabular-nums text-slate-900 whitespace-nowrap">
                                {sub.formattedAmount}
                              </div>
                            </div>
                            <div className="text-xs text-slate-500 pt-1">
                              Next payment: {sub.nextBillingDate}
                            </div>
                          </div>

                          {isConfirmingDel && (
                            <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 flex items-center justify-between gap-2 text-xs">
                              <span className="text-red-800 font-medium">Delete {sub.merchantName}?</span>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={submitting}
                                  onClick={() => handleDeleteSubscription(sub.id)}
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

                          <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100">
                            {sub.status === 'ACTIVE' && (
                              <>
                                <button
                                  type="button"
                                  disabled={submitting}
                                  onClick={() => handleChargeSubscription(sub.id)}
                                  className="px-3.5 py-2 min-h-[38px] text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg inline-flex items-center gap-1.5"
                                >
                                  <RefreshCw className="w-3.5 h-3.5" />
                                  Pay Now
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleSubscriptionStatus(sub.id, 'PAUSED')}
                                  className="px-3 py-2 min-h-[38px] text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                                >
                                  Pause
                                </button>
                              </>
                            )}
                            {sub.status === 'PAUSED' && (
                              <button
                                type="button"
                                onClick={() => handleSubscriptionStatus(sub.id, 'ACTIVE')}
                                className="px-3.5 py-2 min-h-[38px] text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
                              >
                                Resume
                              </button>
                            )}
                            <button
                              type="button"
                              aria-label={`Edit ${sub.merchantName}`}
                              onClick={() => {
                                setEditingSubId(sub.id);
                                setEditSubMerchant(sub.merchantName);
                                setEditSubPlan(sub.planName);
                                setEditSubAmount((Number(sub.amountMinor) / 100).toFixed(2));
                                setEditSubInterval(sub.interval);
                                setConfirmDeleteId(null);
                              }}
                              className="px-3 py-2 min-h-[38px] text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              Edit
                            </button>
                            {sub.status !== 'CANCELLED' && (
                              <button
                                type="button"
                                onClick={() => handleSubscriptionStatus(sub.id, 'CANCELLED')}
                                className="px-3 py-2 min-h-[38px] text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 rounded-lg"
                              >
                                Cancel Bill
                              </button>
                            )}
                            <button
                              type="button"
                              aria-label={`Delete ${sub.merchantName}`}
                              onClick={() => setConfirmDeleteId(isConfirmingDel ? null : `sub:${sub.id}`)}
                              className="px-3 py-2 min-h-[38px] text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg inline-flex items-center gap-1"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Delete
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Add Recurring Bill</h2>
            <p className="text-xs text-slate-500">
              Track and pay recurring services directly from {activeAccount?.label}.
            </p>
            <form onSubmit={handleCreateSubscription} className="space-y-4">
              <div>
                <label htmlFor="sub-merchant" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Merchant / Service
                </label>
                <input
                  id="sub-merchant"
                  type="text"
                  value={newSubMerchant}
                  onChange={(e) => setNewSubMerchant(e.target.value)}
                  placeholder="e.g. Looma Music"
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="sub-plan" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Plan Name
                </label>
                <input
                  id="sub-plan"
                  type="text"
                  value={newSubPlan}
                  onChange={(e) => setNewSubPlan(e.target.value)}
                  placeholder="e.g. Family Plan"
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="sub-amount" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Amount ({activeAccount?.currency})
                  </label>
                  <input
                    id="sub-amount"
                    type="text"
                    inputMode="decimal"
                    value={newSubAmount}
                    onChange={(e) => setNewSubAmount(e.target.value)}
                    placeholder="45.00"
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="sub-interval" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Billing Cycle
                  </label>
                  <select
                    id="sub-interval"
                    value={newSubInterval}
                    onChange={(e) => setNewSubInterval(e.target.value as 'MONTHLY' | 'ANNUAL')}
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="MONTHLY">Monthly</option>
                    <option value="ANNUAL">Annual</option>
                  </select>
                </div>
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 min-h-[44px] text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 rounded-xl"
              >
                Add Recurring Bill
              </button>
            </form>
          </div>
        </div>
      )}

      {/* 8. ACTIVITY & RECEIPTS (/personal/transactions) */}
      {subRoute === '/personal/transactions' && (
        <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-5">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 flex-1">
              <input
                type="search"
                aria-label="Search transactions"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by name, memo, or reference..."
                className="flex-1 max-w-sm px-3.5 py-2 min-h-[42px] text-sm border border-slate-300 rounded-lg"
              />
              <select
                aria-label="Filter transactions by type"
                value={txTypeFilter}
                onChange={(e) => setTxTypeFilter(e.target.value)}
                className="px-3.5 py-2 min-h-[42px] text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="ALL">All Activity</option>
                <option value="DEPOSIT">Deposits</option>
                <option value="TRANSFER">Transfers</option>
                <option value="PAYMENT">Payments</option>
                <option value="SUBSCRIPTION_PAYMENT">Recurring Bills</option>
                <option value="REFUND">Refunds</option>
              </select>
            </div>
            <button
              type="button"
              onClick={handleExportCsv}
              className="px-4 py-2 min-h-[42px] text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              Export CSV
            </button>
          </div>

          {/* Mobile Card List */}
          <div className="md:hidden divide-y divide-slate-100">
            {personalTransactions.map((tx) => (
              <div key={tx.id} className="py-4 space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="font-semibold text-sm text-slate-900">{tx.description}</div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {new Date(tx.createdAt).toLocaleDateString()} · {tx.reference}
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums shrink-0">
                    <div className="font-bold text-sm text-slate-900">{tx.formattedAmount}</div>
                    <div className="text-[11px] text-slate-500">{formatStatusLabel(tx.status)}</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedTxId(tx.id === selectedTxId ? null : tx.id)}
                  className="text-xs font-semibold text-blue-600"
                >
                  {tx.id === selectedTxId ? 'Hide Receipt' : 'View Receipt'}
                </button>
              </div>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-3 pr-4 font-medium">Date &amp; Reference</th>
                  <th className="py-3 px-3 font-medium">Description</th>
                  <th className="py-3 px-3 font-medium">Status</th>
                  <th className="py-3 px-3 font-medium text-right">Amount</th>
                  <th className="py-3 pl-3 font-medium text-right">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {personalTransactions.map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-50/80">
                    <td className="py-3.5 pr-4 whitespace-nowrap">
                      <div className="text-slate-900 text-xs font-medium">
                        {new Date(tx.createdAt).toLocaleDateString()}
                      </div>
                      <div className="text-xs font-mono text-slate-400">{tx.reference}</div>
                    </td>
                    <td className="py-3.5 px-3 text-slate-800">
                      <div className="font-medium">{tx.description}</div>
                      <div className="text-xs text-slate-500">{tx.transactionType.replace(/_/g, ' ')}</div>
                    </td>
                    <td className="py-3.5 px-3 text-xs font-medium text-emerald-700 whitespace-nowrap">
                      {formatStatusLabel(tx.status)}
                    </td>
                    <td className="py-3.5 px-3 font-mono tabular-nums text-right whitespace-nowrap">
                      <div className="font-semibold text-slate-900">{tx.formattedAmount}</div>
                      {tx.feeMinor !== '0' && (
                        <div className="text-xs text-slate-400">Fee {tx.formattedFee}</div>
                      )}
                    </td>
                    <td className="py-3.5 pl-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setSelectedTxId(tx.id === selectedTxId ? null : tx.id)}
                        className="text-xs font-semibold text-blue-600 hover:text-blue-700"
                      >
                        {tx.id === selectedTxId ? 'Hide' : 'View Receipt'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {inspectedTx && (
            <div className="p-5 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  Payment Receipt · {inspectedTx.reference}
                </h3>
                <button
                  type="button"
                  onClick={() => setSelectedTxId(null)}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800"
                >
                  Close
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
                <div>
                  <span className="text-slate-500 block">Amount</span>
                  <span className="font-mono font-semibold text-slate-900 text-sm">
                    {inspectedTx.formattedAmount}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Fee</span>
                  <span className="font-mono font-medium text-slate-800">{inspectedTx.formattedFee}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Date &amp; Time</span>
                  <span className="font-medium text-slate-800">
                    {new Date(inspectedTx.createdAt).toLocaleString()}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Status</span>
                  <span className="font-semibold text-emerald-700">{formatStatusLabel(inspectedTx.status)}</span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 9. SECURITY & VERIFICATION (/personal/security) */}
      {subRoute === '/personal/security' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-5">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-5 h-5 text-blue-600" />
              <h2 className="text-base font-semibold text-slate-900">Account Protection</h2>
            </div>

            <div className="space-y-4 text-sm">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 py-3 border-b border-slate-100">
                <div>
                  <div className="font-medium text-slate-900">Two-Factor Authentication</div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {snapshot.user.mfaEnabled
                      ? 'Active — Required before sending money or changing banks'
                      : 'Off — Enable for stronger protection'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleToggleMfa}
                  className={`px-4 py-2 min-h-[40px] text-xs font-semibold rounded-lg transition-colors self-start sm:self-auto ${
                    snapshot.user.mfaEnabled
                      ? 'text-slate-700 bg-slate-100 hover:bg-slate-200'
                      : 'text-white bg-blue-600 hover:bg-blue-700'
                  }`}
                >
                  {snapshot.user.mfaEnabled ? 'Turn Off' : 'Turn On'}
                </button>
              </div>

              <div className="flex items-center justify-between py-2 border-b border-slate-100">
                <span className="text-slate-600">Identity Verification</span>
                <span className="text-xs font-semibold text-emerald-700">
                  {formatStatusLabel(snapshot.financialProfile.kycStatus)} ({snapshot.financialProfile.kycTier.replace('_', ' ')})
                </span>
              </div>

              <div className="flex items-center justify-between py-2">
                <span className="text-slate-600">Signed-in Email</span>
                <span className="text-xs font-medium text-slate-900">{snapshot.user.email}</span>
              </div>
            </div>
          </div>

          <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Increase Transfer Limits</h2>
            <p className="text-xs text-slate-500">
              Verify an additional government-issued ID to unlock higher daily and international limits.
            </p>
            <form onSubmit={handleSubmitKyc} className="space-y-4">
              <div>
                <label htmlFor="kyc-doc-type" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Document Type
                </label>
                <select
                  id="kyc-doc-type"
                  value={kycDocType}
                  onChange={(e) => setKycDocType(e.target.value)}
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="National ID / Passport">National ID / Passport</option>
                  <option value="Driver License">Driver&apos;s License</option>
                </select>
              </div>
              <div>
                <label htmlFor="kyc-doc-num" className="block text-xs font-medium text-slate-700 mb-1.5">
                  ID Number
                </label>
                <input
                  id="kyc-doc-num"
                  type="text"
                  value={kycDocNumber}
                  onChange={(e) => setKycDocNumber(e.target.value)}
                  placeholder="Enter ID number"
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="kyc-tin" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Tax ID (optional)
                </label>
                <input
                  id="kyc-tin"
                  type="text"
                  value={kycTin}
                  onChange={(e) => setKycTin(e.target.value)}
                  placeholder="Optional"
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 min-h-[44px] text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl"
              >
                Submit Verification
              </button>
            </form>
          </div>
        </div>
      )}

      {/* 10. SETTINGS (/personal/settings) */}
      {subRoute === '/personal/settings' && (
        <form onSubmit={handleSaveSettings} className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Personal Details</h2>
            <div>
              <label htmlFor="pref-fullname" className="block text-xs font-medium text-slate-700 mb-1.5">
                Full Name
              </label>
              <input
                id="pref-fullname"
                type="text"
                value={profileFullName}
                onChange={(e) => setProfileFullName(e.target.value)}
                className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="pref-phone" className="block text-xs font-medium text-slate-700 mb-1.5">
                Phone Number
              </label>
              <input
                id="pref-phone"
                type="tel"
                value={profilePhone}
                onChange={(e) => setProfilePhone(e.target.value)}
                className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="pref-currency" className="block text-xs font-medium text-slate-700 mb-1.5">
                Preferred Display Currency
              </label>
              <select
                id="pref-currency"
                value={prefCurrency}
                onChange={(e) => setPrefCurrency(e.target.value)}
                className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg bg-white"
              >
                {Object.values(CURRENCIES).map((cur) => (
                  <option key={cur.code} value={cur.code}>
                    {cur.code} — {cur.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="p-6 bg-white rounded-2xl border border-slate-200 flex flex-col justify-between space-y-5">
            <div className="space-y-4">
              <h2 className="text-base font-semibold text-slate-900">Notifications</h2>
              <label className="flex items-center justify-between gap-4 py-2 border-b border-slate-100 cursor-pointer min-h-[44px]">
                <div>
                  <div className="text-sm font-medium text-slate-900">Email Receipts</div>
                  <div className="text-xs text-slate-500">Receive a receipt after every payment or transfer</div>
                </div>
                <input
                  type="checkbox"
                  checked={emailReceipts}
                  onChange={(e) => setEmailReceipts(e.target.checked)}
                  className="w-5 h-5 accent-blue-600"
                />
              </label>
              <label className="flex items-center justify-between gap-4 py-2 cursor-pointer min-h-[44px]">
                <div>
                  <div className="text-sm font-medium text-slate-900">Instant Security Alerts</div>
                  <div className="text-xs text-slate-500">Get notified about logins and outgoing transfers</div>
                </div>
                <input
                  type="checkbox"
                  checked={smsAlerts}
                  onChange={(e) => setSmsAlerts(e.target.checked)}
                  className="w-5 h-5 accent-blue-600"
                />
              </label>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 min-h-[44px] text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl"
            >
              {submitting ? 'Saving...' : 'Save Preferences'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
