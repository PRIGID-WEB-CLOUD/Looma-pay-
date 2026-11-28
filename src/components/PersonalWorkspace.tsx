import React, { useEffect, useState } from 'react';
import { PlatformSnapshot } from '../types';
import { apiFetch } from '../utils/api';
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
    personalAccounts[0]?.id || 'acc_personal_ghs_01'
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
      : snapshot.accounts.map((a) => ({ id: a.id, label: a.label, currency: a.currency }));

  const matchingCurrencyRecipients = recipientPool.filter(
    (a) => a.id !== activeAccount?.id && a.currency === activeAccount?.currency
  );

  // Activity filter & receipt state
  const [searchQuery, setSearchQuery] = useState('');
  const [txTypeFilter, setTxTypeFilter] = useState<string>('ALL');
  const [selectedTxId, setSelectedTxId] = useState<string | null>(null);

  // Send Money state
  const [sendChannel, setSendChannel] = useState<'INTERNAL_LEDGER' | 'MOBILE_MONEY' | 'BANK_TRANSFER'>('INTERNAL_LEDGER');
  const [recipientAccountId, setRecipientAccountId] = useState<string>(
    matchingCurrencyRecipients[0]?.id || ''
  );
  const [recipientLabel, setRecipientLabel] = useState<string>('Accra Artisan Roasters');
  const [recipientIdentifier, setRecipientIdentifier] = useState<string>('+233 24 910 2211');
  const [sendAmount, setSendAmount] = useState<string>('');
  const [sendDescription, setSendDescription] = useState<string>('');

  // Keep recipient account synced whenever active currency changes
  useEffect(() => {
    if (
      matchingCurrencyRecipients.length > 0 &&
      !matchingCurrencyRecipients.some((a) => a.id === recipientAccountId)
    ) {
      setRecipientAccountId(matchingCurrencyRecipients[0].id);
    }
  }, [activeAccount?.id, activeAccount?.currency, matchingCurrencyRecipients, recipientAccountId]);

  // Global feedback & submit state
  const [formFeedback, setFormFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Add Money state
  const [topUpAmount, setTopUpAmount] = useState<string>('250.00');
  const [topUpChannel, setTopUpChannel] = useState<string>('MTN_MOMO_GH');

  // Request Money state
  const [linkTitle, setLinkTitle] = useState<string>('');
  const [linkAmount, setLinkAmount] = useState<string>('');
  const [linkDescription, setLinkDescription] = useState<string>('');
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);

  // Open Account state
  const [newAccLabel, setNewAccLabel] = useState<string>('');
  const [newAccCurrency, setNewAccCurrency] = useState<'GHS' | 'USD' | 'EUR' | 'GBP'>('USD');

  // Cards & Banks state
  const [pmType, setPmType] = useState<'MOBILE_MONEY' | 'BANK_ACCOUNT' | 'TOKENIZED_CARD'>('BANK_ACCOUNT');
  const [pmProvider, setPmProvider] = useState<string>('Chase Bank (ACH)');
  const [pmLabel, setPmLabel] = useState<string>('');
  const [pmLast4, setPmLast4] = useState<string>('');
  const [pmCurrency, setPmCurrency] = useState<'GHS' | 'USD'>('USD');

  // Verification state
  const [kycDocType, setKycDocType] = useState('National ID / Passport');
  const [kycDocNumber, setKycDocNumber] = useState('');
  const [kycTin, setKycTin] = useState('');

  // Settings state
  const [profilePhone, setProfilePhone] = useState(snapshot.user.phone || '');
  const [prefCurrency, setPrefCurrency] = useState(snapshot.financialProfile.defaultCurrency || 'GHS');
  const [emailReceipts, setEmailReceipts] = useState(true);
  const [smsAlerts, setSmsAlerts] = useState(true);

  useEffect(() => {
    setProfilePhone(snapshot.user.phone || '');
    setPrefCurrency(snapshot.financialProfile.defaultCurrency || 'GHS');
  }, [snapshot.user.id, snapshot.user.phone, snapshot.financialProfile.defaultCurrency]);

  const personalTransactions = snapshot.transactions.filter((tx) => {
    const matchesSearch =
      searchQuery.trim() === '' ||
      tx.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
      tx.reference.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesType = txTypeFilter === 'ALL' || tx.transactionType === txTypeFilter;
    return matchesSearch && matchesType;
  });

  const inspectedTx = snapshot.transactions.find((t) => t.id === selectedTxId);

  async function handleSendMoney(e: React.FormEvent) {
    e.preventDefault();
    setFormFeedback(null);
    if (!sendAmount.trim()) {
      setFormFeedback({ type: 'error', message: 'Please enter an amount to send (e.g. 125.00).' });
      return;
    }
    if (sendChannel === 'INTERNAL_LEDGER' && !recipientAccountId) {
      setFormFeedback({
        type: 'error',
        message: `No other ${activeAccount.currency} account is available yet. Try Bank Transfer or switch wallets.`,
      });
      return;
    }
    setSubmitting(true);
    try {
      const targetAcc = matchingCurrencyRecipients.find((a) => a.id === recipientAccountId);
      const res = await apiFetch('/v1/transfers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          senderAccountId: activeAccount.id,
          recipientAccountId: sendChannel === 'INTERNAL_LEDGER' ? recipientAccountId : undefined,
          transferChannel: sendChannel,
          recipientLabel:
            sendChannel === 'INTERNAL_LEDGER' ? targetAcc?.label || recipientLabel : recipientLabel,
          recipientIdentifier:
            sendChannel === 'INTERNAL_LEDGER' ? recipientAccountId : recipientIdentifier,
          currency: activeAccount.currency,
          amountDisplay: sendAmount,
          description: sendDescription || `Transfer to ${sendChannel === 'INTERNAL_LEDGER' ? targetAcc?.label : recipientLabel}`,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not complete transfer.');
      onRefreshSnapshot(data.snapshot);
      setSendAmount('');
      setSendDescription('');
      setFormFeedback({
        type: 'success',
        message: `Sent ${data.transaction.formattedAmount} successfully (Ref: ${data.transaction.reference}).`,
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
      const data = await res.json();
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
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not create request link.');
      onRefreshSnapshot(data.snapshot);
      setLinkTitle('');
      setLinkAmount('');
      setLinkDescription('');
      setFormFeedback({
        type: 'success',
        message: `Payment request link is ready: ${data.link.urlSlug}`,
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
      const data = await res.json();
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
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not open account.');
      onRefreshSnapshot(data.snapshot);
      setSelectedAccountId(data.account.id);
      setNewAccLabel('');
      setFormFeedback({
        type: 'success',
        message: `Opened ${data.account.label} (${data.account.currency}).`,
      });
    } catch (err: any) {
      setFormFeedback({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAddPaymentMethod(e: React.FormEvent) {
    e.preventDefault();
    setFormFeedback(null);
    if (!pmLabel.trim() || !pmLast4.trim()) {
      setFormFeedback({ type: 'error', message: 'Enter a nickname and the last 4 digits.' });
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch('/v1/payment-methods', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          methodType: pmType,
          provider: pmProvider,
          label: pmLabel,
          identifierLast4: pmLast4,
          currency: pmCurrency,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not link payment method.');
      onRefreshSnapshot(data.snapshot);
      setPmLabel('');
      setPmLast4('');
      setFormFeedback({
        type: 'success',
        message: `Added ${data.method.label} (${data.method.maskedIdentifier}).`,
      });
    } catch (err: any) {
      setFormFeedback({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSetDefaultMethod(id: string) {
    const res = await apiFetch(`/v1/payment-methods/${id}/default`, { method: 'POST' });
    const data = await res.json();
    if (res.ok) {
      onRefreshSnapshot(data.snapshot);
      setFormFeedback({ type: 'success', message: 'Default payment method updated.' });
    }
  }

  async function handleDeleteMethod(id: string) {
    const res = await apiFetch(`/v1/payment-methods/${id}`, { method: 'DELETE' });
    const data = await res.json();
    if (res.ok) {
      onRefreshSnapshot(data.snapshot);
      setFormFeedback({ type: 'success', message: 'Payment method removed.' });
    }
  }

  async function handleSubscriptionStatus(id: string, status: 'ACTIVE' | 'PAUSED' | 'CANCELLED') {
    setFormFeedback(null);
    const res = await apiFetch(`/v1/subscriptions/${id}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    const data = await res.json();
    if (res.ok) {
      onRefreshSnapshot(data.snapshot);
      setFormFeedback({ type: 'success', message: `Subscription is now ${formatStatusLabel(status)}.` });
    } else {
      setFormFeedback({ type: 'error', message: data.error });
    }
  }

  async function handleChargeSubscription(id: string) {
    setFormFeedback(null);
    setSubmitting(true);
    try {
      const res = await apiFetch(`/v1/subscriptions/${id}/charge`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Payment could not be completed.');
      onRefreshSnapshot(data.snapshot);
      setFormFeedback({
        type: 'success',
        message: `Paid ${data.transaction.formattedAmount} for your subscription (${data.transaction.reference}).`,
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
    const data = await res.json();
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
      const data = await res.json();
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
          defaultCurrency: prefCurrency,
          phone: profilePhone,
        }),
      });
      const data = await res.json();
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
    '/personal/send': { title: 'Send Money', subtitle: 'Transfer funds to Looma Pay contacts, mobile wallets, or bank accounts' },
    '/personal/receive': { title: 'Request Money', subtitle: 'Create shareable links to get paid quickly' },
    '/personal/payment-methods': { title: 'Cards & Banks', subtitle: 'Manage your connected cards, bank accounts, and mobile wallets' },
    '/personal/subscriptions': { title: 'Subscriptions', subtitle: 'View, pay, pause, or cancel recurring bills' },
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

            <div className="grid grid-cols-3 sm:flex items-center gap-2.5">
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
                    <option value="MTN_MOMO_GH">MTN Mobile Money (••4402)</option>
                    <option value="TELECEL_CASH_GH">Telecel Cash</option>
                    <option value="GHIPSS_BANK_INSTANT">Instant Bank Transfer (Checking ••3109)</option>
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
            <button
              type="button"
              onClick={() => onNavigate('/personal/payment-methods')}
              className="w-full py-2.5 px-4 min-h-[42px] text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors"
            >
              Manage Linked Cards &amp; Banks
            </button>
          </div>
        </div>
      )}

      {/* 3. MULTI-CURRENCY ACCOUNTS (/personal/accounts) */}
      {subRoute === '/personal/accounts' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4">
            {personalAccounts.map((acc) => {
              const isSelected = acc.id === activeAccount?.id;
              return (
                <div
                  key={acc.id}
                  className={`p-5 bg-white rounded-2xl border flex flex-col justify-between space-y-5 ${
                    isSelected ? 'border-blue-600' : 'border-slate-200'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span className="font-semibold text-slate-700">{acc.currency} Account</span>
                      <span>{formatStatusLabel(acc.status)}</span>
                    </div>
                    <h3 className="text-base font-semibold text-slate-900 mt-1">{acc.label}</h3>
                    <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-3">
                      {acc.balance.formattedAvailable}
                    </div>
                    <div className="text-xs text-slate-500 mt-1">
                      Pending: {acc.balance.formattedPending}
                    </div>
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
                  onChange={(e) => setNewAccCurrency(e.target.value as any)}
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="USD">USD — US Dollar ($)</option>
                  <option value="GHS">GHS — Ghana Cedi (GH₵)</option>
                  <option value="EUR">EUR — Euro (€)</option>
                  <option value="GBP">GBP — British Pound (£)</option>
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

      {/* 4. SEND MONEY (/personal/send) */}
      {subRoute === '/personal/send' && activeAccount && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 p-6 bg-white rounded-2xl border border-slate-200 space-y-5">
            {/* Transfer Method Tabs */}
            <div className="p-1 bg-slate-100 rounded-xl grid grid-cols-3 gap-1">
              {[
                { id: 'INTERNAL_LEDGER', label: 'Looma Contact' },
                { id: 'MOBILE_MONEY', label: 'Mobile Money' },
                { id: 'BANK_TRANSFER', label: 'Bank Account' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSendChannel(tab.id as any)}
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
                <div>
                  <label htmlFor="recipient-account" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Recipient ({activeAccount.currency})
                  </label>
                  <select
                    id="recipient-account"
                    value={recipientAccountId}
                    onChange={(e) => setRecipientAccountId(e.target.value)}
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {matchingCurrencyRecipients.length === 0 ? (
                      <option value="">No matching {activeAccount.currency} recipients</option>
                    ) : (
                      matchingCurrencyRecipients.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.label} ({acc.currency})
                        </option>
                      ))
                    )}
                  </select>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="recipient-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Recipient Full Name
                    </label>
                    <input
                      id="recipient-name"
                      type="text"
                      value={recipientLabel}
                      onChange={(e) => setRecipientLabel(e.target.value)}
                      className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label htmlFor="recipient-id" className="block text-xs font-medium text-slate-700 mb-1.5">
                      {sendChannel === 'MOBILE_MONEY' ? 'Mobile Wallet Number' : 'Bank Account / Routing'}
                    </label>
                    <input
                      id="recipient-id"
                      type="text"
                      value={recipientIdentifier}
                      onChange={(e) => setRecipientIdentifier(e.target.value)}
                      className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono border border-slate-300 rounded-lg"
                    />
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

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 px-4 min-h-[46px] text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 rounded-xl transition-colors"
              >
                {submitting ? 'Sending...' : 'Send Money Now'}
              </button>
            </form>
          </div>

          <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">Transfer Summary</h3>
            <div className="space-y-3 text-sm">
              <div className="flex justify-between py-2 border-b border-slate-100">
                <span className="text-slate-600">From Wallet</span>
                <span className="font-medium text-slate-900 text-right">{activeAccount.label}</span>
              </div>
              <div className="flex justify-between py-2 border-b border-slate-100">
                <span className="text-slate-600">Available</span>
                <span className="font-mono font-semibold text-slate-900">{activeAccount.balance.formattedAvailable}</span>
              </div>
              <div className="flex justify-between py-2 border-b border-slate-100">
                <span className="text-slate-600">Transfer Fee</span>
                <span className="font-medium text-emerald-700">
                  {sendChannel === 'INTERNAL_LEDGER' ? 'Free (Instant)' : '0.50% standard fee'}
                </span>
              </div>
              <div className="flex justify-between py-2">
                <span className="text-slate-600">Estimated Arrival</span>
                <span className="font-medium text-slate-900">Instant</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 5. REQUEST MONEY (/personal/receive) */}
      {subRoute === '/personal/receive' && activeAccount && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Create a Payment Link</h2>
            <p className="text-xs text-slate-500">
              Share a simple payment link with friends or clients. Funds deposit into {activeAccount.label}.
            </p>
            <form onSubmit={handleCreatePersonalLink} className="space-y-4">
              <div>
                <label htmlFor="plink-title" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Request Title
                </label>
                <input
                  id="plink-title"
                  type="text"
                  value={linkTitle}
                  onChange={(e) => setLinkTitle(e.target.value)}
                  placeholder="e.g. Dinner split or Design invoice"
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg"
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
                  onChange={(e) => setLinkAmount(e.target.value)}
                  placeholder="150.00"
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono border border-slate-300 rounded-lg"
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
                  onChange={(e) => setLinkDescription(e.target.value)}
                  placeholder="Add a note for the sender"
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 min-h-[44px] text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl"
              >
                Create Payment Link
              </button>
            </form>
          </div>

          <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Your Active Payment Links</h2>
            <div className="space-y-3">
              {snapshot.paymentLinks
                .filter((l) => l.ownerType === 'PERSONAL')
                .map((link) => (
                  <div key={link.id} className="p-4 rounded-xl border border-slate-200 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-semibold text-sm text-slate-900">{link.title}</div>
                        <p className="text-xs text-slate-500 mt-0.5">{link.description}</p>
                      </div>
                      <span className="font-mono font-bold text-sm text-slate-900 whitespace-nowrap">
                        {link.formattedAmount}
                      </span>
                    </div>
                    <div className="text-xs font-mono text-blue-600 break-all">{link.urlSlug}</div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                      <span className="text-xs text-slate-500">
                        Paid {link.collectionsCount} {link.collectionsCount === 1 ? 'time' : 'times'}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(link.urlSlug).catch(() => {});
                            setCopiedSlug(link.id);
                            setTimeout(() => setCopiedSlug(null), 1800);
                          }}
                          className="px-3 py-1.5 min-h-[36px] text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center gap-1.5"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          {copiedSlug === link.id ? 'Copied' : 'Copy Link'}
                        </button>
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => handleCollectPersonalLink(link.id)}
                          className="px-3 py-1.5 min-h-[36px] text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
                        >
                          Receive Payment
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* 6. CARDS & BANKS (/personal/payment-methods) */}
      {subRoute === '/personal/payment-methods' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Linked Cards, Banks &amp; Wallets</h2>
              <p className="text-xs text-slate-500 mt-1">
                Your card details are securely tokenized and protected. We never store your CVV.
              </p>
            </div>
            {snapshot.paymentMethods.length === 0 ? (
              <div className="p-8 text-center border border-dashed border-slate-200 rounded-xl text-sm text-slate-500">
                No payment methods added yet. Link a bank account, card, or mobile wallet on the right.
              </div>
            ) : (
              <div className="space-y-3">
                {snapshot.paymentMethods.map((pm) => (
                  <div
                    key={pm.id}
                    className="p-4 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                  >
                    <div className="flex items-start gap-3">
                      <div className="p-2.5 rounded-xl bg-slate-100 text-slate-700 shrink-0">
                        {pm.methodType === 'TOKENIZED_CARD' ? (
                          <CreditCard className="w-5 h-5" />
                        ) : pm.methodType === 'BANK_ACCOUNT' ? (
                          <Building2 className="w-5 h-5" />
                        ) : (
                          <Smartphone className="w-5 h-5" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 flex flex-wrap items-center gap-2">
                          <span>{pm.label}</span>
                          {pm.isDefault && (
                            <span className="text-xs font-medium text-blue-600">· Default</span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">{pm.provider}</div>
                        <div className="text-xs font-mono text-slate-600 mt-1">
                          {pm.maskedIdentifier} · {pm.currency}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {!pm.isDefault && (
                        <button
                          type="button"
                          onClick={() => handleSetDefaultMethod(pm.id)}
                          className="px-3 py-2 min-h-[38px] text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                        >
                          Set Default
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDeleteMethod(pm.id)}
                        aria-label={`Remove ${pm.label}`}
                        className="px-3 py-2 min-h-[38px] text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Remove
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Add Payment Method</h2>
            <form onSubmit={handleAddPaymentMethod} className="space-y-4">
              <div>
                <label htmlFor="pm-type" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Type
                </label>
                <select
                  id="pm-type"
                  value={pmType}
                  onChange={(e) => {
                    const val = e.target.value as any;
                    setPmType(val);
                    if (val === 'BANK_ACCOUNT') setPmProvider('Chase Bank (ACH)');
                    if (val === 'TOKENIZED_CARD') setPmProvider('Visa / Mastercard');
                    if (val === 'MOBILE_MONEY') setPmProvider('MTN Mobile Money');
                  }}
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="BANK_ACCOUNT">Bank Account</option>
                  <option value="TOKENIZED_CARD">Debit / Credit Card</option>
                  <option value="MOBILE_MONEY">Mobile Money Wallet</option>
                </select>
              </div>
              <div>
                <label htmlFor="pm-provider" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Bank or Provider
                </label>
                <input
                  id="pm-provider"
                  type="text"
                  value={pmProvider}
                  onChange={(e) => setPmProvider(e.target.value)}
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="pm-label" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Nickname
                </label>
                <input
                  id="pm-label"
                  type="text"
                  value={pmLabel}
                  onChange={(e) => setPmLabel(e.target.value)}
                  placeholder="e.g. Everyday Checking"
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="pm-last4" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Last 4 Digits
                  </label>
                  <input
                    id="pm-last4"
                    type="text"
                    maxLength={4}
                    inputMode="numeric"
                    value={pmLast4}
                    onChange={(e) => setPmLast4(e.target.value)}
                    placeholder="4242"
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="pm-curr" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Currency
                  </label>
                  <select
                    id="pm-curr"
                    value={pmCurrency}
                    onChange={(e) => setPmCurrency(e.target.value as any)}
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="USD">USD</option>
                    <option value="GHS">GHS</option>
                  </select>
                </div>
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 min-h-[44px] text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl"
              >
                Save Payment Method
              </button>
            </form>
          </div>
        </div>
      )}

      {/* 7. SUBSCRIPTIONS (/personal/subscriptions) */}
      {subRoute === '/personal/subscriptions' && (
        <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Your Recurring Subscriptions</h2>
            <p className="text-xs text-slate-500 mt-1">
              Trigger an early renewal, pause a plan, or cancel anytime.
            </p>
          </div>
          {snapshot.subscriptions.length === 0 ? (
            <div className="p-8 text-center border border-dashed border-slate-200 rounded-xl text-sm text-slate-500">
              You have no active recurring subscriptions.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {snapshot.subscriptions.map((sub) => (
                <div
                  key={sub.id}
                  className="p-5 rounded-xl border border-slate-200 flex flex-col justify-between space-y-4"
                >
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
                  <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100">
                    {sub.status === 'ACTIVE' && (
                      <>
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => handleChargeSubscription(sub.id)}
                          className="px-3.5 py-2 min-h-[40px] text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg inline-flex items-center gap-1.5"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          Pay Now
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSubscriptionStatus(sub.id, 'PAUSED')}
                          className="px-3 py-2 min-h-[40px] text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                        >
                          Pause
                        </button>
                      </>
                    )}
                    {sub.status === 'PAUSED' && (
                      <button
                        type="button"
                        onClick={() => handleSubscriptionStatus(sub.id, 'ACTIVE')}
                        className="px-3.5 py-2 min-h-[40px] text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
                      >
                        Resume
                      </button>
                    )}
                    {sub.status !== 'CANCELLED' && (
                      <button
                        type="button"
                        onClick={() => handleSubscriptionStatus(sub.id, 'CANCELLED')}
                        className="px-3 py-2 min-h-[40px] text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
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
                <option value="SUBSCRIPTION_PAYMENT">Subscriptions</option>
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
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Full Name</label>
              <input
                type="text"
                disabled
                value={snapshot.user.fullName}
                className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-slate-50 text-slate-600 border border-slate-200 rounded-lg"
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
                <option value="USD">USD — US Dollar</option>
                <option value="GHS">GHS — Ghana Cedi</option>
                <option value="EUR">EUR — Euro</option>
                <option value="GBP">GBP — British Pound</option>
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
