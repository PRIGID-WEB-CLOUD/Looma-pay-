import React, { useEffect, useState } from 'react';
import { PlatformSnapshot } from '../types';
import { apiFetch } from '../utils/api';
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
} from 'lucide-react';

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
      return 'Completed';
    case 'REQUIRES_ACTION':
      return 'Awaiting Payment';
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

  // Checkout state
  const [orderRef, setOrderRef] = useState(`INV-${Date.now().toString().slice(-4)}`);
  const [checkoutAmount, setCheckoutAmount] = useState('480.00');
  const [checkoutDesc, setCheckoutDesc] = useState('Single-Origin Coffee Subscription Box');
  const [customerName, setCustomerName] = useState('Ama Serwaa');
  const [customerEmail, setCustomerEmail] = useState('ama.serwaa@example.com');
  const [checkoutMethod, setCheckoutMethod] = useState<'MTN_MOMO_GH' | 'TELECEL_CASH_GH' | 'CARD_3DS' | 'LOOMA_WALLET'>('MTN_MOMO_GH');
  const [payerWalletNumber, setPayerWalletNumber] = useState('+233 24 891 4402');

  // Collections filter state
  const [collectionFilter, setCollectionFilter] = useState<'ALL' | 'REQUIRES_ACTION' | 'SUCCEEDED' | 'FAILED'>('ALL');

  // New Business Account state
  const [newBizAccLabel, setNewBizAccLabel] = useState('');
  const [newBizAccCurrency, setNewBizAccCurrency] = useState<'GHS' | 'USD' | 'EUR' | 'GBP'>('EUR');

  // Payment Links state
  const [bizLinkTitle, setBizLinkTitle] = useState('Wholesale 10kg Coffee Invoice');
  const [bizLinkAmount, setBizLinkAmount] = useState('1450.00');
  const [bizLinkDesc, setBizLinkDesc] = useState('Wholesale hospitality supply order.');
  const [copiedLinkId, setCopiedLinkId] = useState<string | null>(null);

  // Payout state
  const [payoutAmount, setPayoutAmount] = useState('6200.00');
  const [payoutDestName, setPayoutDestName] = useState(business?.displayName || 'Business Treasury');
  const [payoutProvider, setPayoutProvider] = useState(business?.payoutDestinationBank || 'Ecobank Ghana');
  const [payoutMaskedAcc, setPayoutMaskedAcc] = useState(business?.payoutDestinationAccountMasked || '•••• 8821');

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

  // Business Settings form state
  const [bizDisplayName, setBizDisplayName] = useState(business?.displayName || '');
  const [bizBankName, setBizBankName] = useState(business?.payoutDestinationBank || '');
  const [bizBankAccount, setBizBankAccount] = useState(business?.payoutDestinationAccountMasked || '');

  useEffect(() => {
    if (business) {
      setBizDisplayName(business.displayName);
      setBizBankName(business.payoutDestinationBank);
      setBizBankAccount(business.payoutDestinationAccountMasked);
    }
  }, [business?.id, business?.displayName, business?.payoutDestinationBank, business?.payoutDestinationAccountMasked]);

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
          {onSwitchUser && (
            <button
              type="button"
              onClick={() => onSwitchUser('usr_kwame_mensah_01')}
              className="px-5 py-2.5 min-h-[44px] text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl"
            >
              Switch to Kwame Mensah (Business Owner)
            </button>
          )}
        </div>
      </div>
    );
  }

  async function handleCreatePaymentIntent(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    if (!checkoutAmount.trim()) {
      setFeedback({ type: 'error', message: 'Enter a checkout amount.' });
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch('/v1/payment-intents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderReference: orderRef,
          currency: 'GHS',
          amountDisplay: checkoutAmount,
          description: checkoutDesc,
          customerName,
          customerEmail,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not create checkout session.');
      onRefreshSnapshot(data.snapshot);
      setOrderRef(`INV-${Date.now().toString().slice(-4)}`);
      setFeedback({
        type: 'success',
        message: `Checkout session ${data.intent.orderReference} (${data.intent.formattedAmount}) created.`,
      });
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmPaymentIntent(intentId: string, simulateOutcome: 'SUCCEED' | 'FAIL' = 'SUCCEED') {
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await apiFetch(`/v1/payment-intents/${intentId}/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          paymentMethod: checkoutMethod,
          payerIdentifier: payerWalletNumber,
          simulateOutcome,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not process checkout payment.');
      onRefreshSnapshot(data.snapshot);
      setFeedback({
        type: simulateOutcome === 'SUCCEED' ? 'success' : 'error',
        message:
          simulateOutcome === 'SUCCEED'
            ? `Payment received (${data.transaction.formattedNet} net after ${data.transaction.formattedFee} processing fee).`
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
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not open business account.');
      onRefreshSnapshot(data.snapshot);
      setNewBizAccLabel('');
      setFeedback({
        type: 'success',
        message: `Opened ${data.account.label} (${data.account.currency}).`,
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
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not create payment link.');
      onRefreshSnapshot(data.snapshot);
      setFeedback({
        type: 'success',
        message: `Created payment link ${data.link.urlSlug} (${data.link.formattedAmount}).`,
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
      const data = await res.json();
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
    if (!payoutAmount.trim()) {
      setFeedback({ type: 'error', message: 'Enter a payout amount.' });
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch(`/v1/businesses/${business.id}/payouts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceAccountId: primaryMerchantAcc.id,
          destinationType: 'BANK_ACCOUNT',
          destinationProvider: payoutProvider,
          destinationAccountMasked: payoutMaskedAcc,
          destinationName: payoutDestName,
          amountDisplay: payoutAmount,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not initiate payout.');
      onRefreshSnapshot(data.snapshot);
      setFeedback({
        type: 'success',
        message: data.payout.requiresDualApproval
          ? `Payout of ${data.payout.formattedAmount} submitted and awaiting approval from a second team officer.`
          : `Payout of ${data.payout.formattedAmount} sent to ${payoutProvider}.`,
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
      const data = await res.json();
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
      const data = await res.json();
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
      const data = await res.json();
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
      const data = await res.json();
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

  async function handleToggleIntegration(appId: string) {
    setFeedback(null);
    const res = await apiFetch(`/v1/developers/apps/${appId}/toggle`, { method: 'POST' });
    const data = await res.json();
    if (res.ok) {
      onRefreshSnapshot(data.snapshot);
      setFeedback({
        type: 'success',
        message: `${data.app.name} is now ${formatStatus(data.app.status).toLowerCase()}.`,
      });
    } else {
      setFeedback({ type: 'error', message: data.error || 'Could not update connection.' });
    }
  }

  async function handleSaveBusinessSettings(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await apiFetch(`/v1/businesses/${business.id}/settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          displayName: bizDisplayName,
          payoutDestinationBank: bizBankName,
          payoutDestinationAccountMasked: bizBankAccount,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not update business settings.');
      onRefreshSnapshot(data.snapshot);
      setFeedback({
        type: 'success',
        message: 'Business profile and payout bank settings saved.',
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

  const filteredCollections = snapshot.paymentIntents.filter(
    (pi) => collectionFilter === 'ALL' || pi.status === collectionFilter
  );

  const pendingPayoutsCount = snapshot.payouts.filter((p) => p.status === 'PENDING_APPROVAL').length;
  const openCheckoutsCount = snapshot.paymentIntents.filter((p) => p.status === 'REQUIRES_ACTION').length;
  const inspectedTx = snapshot.transactions.find((t) => t.id === selectedTxId);

  const pageHeaders: Record<string, { title: string; subtitle: string }> = {
    '/business': { title: business.displayName, subtitle: `Business Overview · ${formatRoleBadge(role)} access` },
    '/business/checkout': { title: 'Checkout', subtitle: 'Create customer payment sessions and test QR checkout flows' },
    '/business/accounts': { title: 'Business Accounts', subtitle: 'Manage your operating and multi-currency treasury balances' },
    '/business/collections': { title: 'Collections', subtitle: 'Track customer checkouts and incoming invoice payments' },
    '/business/payouts': { title: 'Payouts', subtitle: 'Transfer funds to your business bank account with team approval' },
    '/business/refunds': { title: 'Refunds', subtitle: 'Issue full refunds to customers and review refund history' },
    '/business/payment-links': { title: 'Payment Links', subtitle: 'Create shareable payment links for invoices and repeat products' },
    '/business/transactions': { title: 'Transactions', subtitle: 'Search, inspect, and export all business transactions' },
    '/business/team': { title: 'Team & Permissions', subtitle: 'Manage team access and preview role permissions' },
    '/business/reports': { title: 'Financial Reports', subtitle: 'Review volume, fees, reserves, and download statements' },
    '/business/integrations': { title: 'Storefront Integrations', subtitle: 'Manage connected commerce storefronts and payment channels' },
    '/business/settings': { title: 'Business Settings', subtitle: 'Update company profile and verified payout bank details' },
  };
  const headerInfo = pageHeaders[subRoute] || pageHeaders['/business'];

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-slate-200">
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
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('/business/checkout')}
            className="px-4 py-2.5 min-h-[42px] text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl transition-colors whitespace-nowrap"
          >
            New Checkout
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/business/payouts')}
            className="px-4 py-2.5 min-h-[42px] text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl transition-colors whitespace-nowrap"
          >
            Send Payout
          </button>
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
                  <span>Create Customer Checkout</span>
                  <ShoppingBag className="w-4 h-4 text-slate-500" />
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
                    No business transactions yet. Create your first checkout or payment link to start collecting payments.
                  </p>
                  <button
                    type="button"
                    onClick={() => onNavigate('/business/checkout')}
                    className="px-4 py-2 min-h-[40px] text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
                  >
                    Create First Checkout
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

      {/* 2. CHECKOUT (/business/checkout) */}
      {subRoute === '/business/checkout' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Create Checkout Session</h2>
              <p className="text-xs text-slate-500 mt-1">
                Generate a customer checkout link or QR code with automatic 1.50% processing fee handling.
              </p>
            </div>
            <form onSubmit={handleCreatePaymentIntent} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="chk-order-ref" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Order / Invoice #
                  </label>
                  <input
                    id="chk-order-ref"
                    type="text"
                    value={orderRef}
                    onChange={(e) => setOrderRef(e.target.value)}
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="chk-amount" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Amount (GHS)
                  </label>
                  <input
                    id="chk-amount"
                    type="text"
                    inputMode="decimal"
                    value={checkoutAmount}
                    onChange={(e) => setCheckoutAmount(e.target.value)}
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="chk-desc" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Item Description
                </label>
                <input
                  id="chk-desc"
                  type="text"
                  value={checkoutDesc}
                  onChange={(e) => setCheckoutDesc(e.target.value)}
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="chk-cust-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Customer Name
                  </label>
                  <input
                    id="chk-cust-name"
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="chk-cust-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Customer Email
                  </label>
                  <input
                    id="chk-cust-email"
                    type="email"
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={submitting || role === 'VIEWER'}
                className="w-full py-2.5 px-4 min-h-[44px] text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 rounded-xl"
              >
                {role === 'VIEWER' ? 'Read-Only Access' : 'Create Checkout Session'}
              </button>
            </form>
          </div>

          <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Active Customer Checkouts</h2>
                <p className="text-xs text-slate-500 mt-1">
                  Complete or decline open customer checkout sessions.
                </p>
              </div>
              <QrCode className="w-5 h-5 text-blue-600 shrink-0" />
            </div>

            <div className="divide-y divide-slate-200 border-t border-slate-200">
              {snapshot.paymentIntents.map((pi) => (
                <div key={pi.id} className="py-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-mono text-slate-500">{pi.orderReference}</div>
                      <h3 className="text-sm font-semibold text-slate-900 mt-0.5">{pi.description}</h3>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-base font-bold font-mono tabular-nums text-slate-900">
                        {pi.formattedAmount}
                      </div>
                      <div className="text-xs font-medium text-slate-500">{formatStatus(pi.status)}</div>
                    </div>
                  </div>

                  {pi.status === 'REQUIRES_ACTION' && (
                    <div className="pt-2 space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <select
                          aria-label="Customer payment method"
                          value={checkoutMethod}
                          onChange={(e) => setCheckoutMethod(e.target.value as any)}
                          className="px-3 py-2 min-h-[42px] text-xs border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="MTN_MOMO_GH">MTN Mobile Money</option>
                          <option value="TELECEL_CASH_GH">Telecel Cash</option>
                          <option value="LOOMA_WALLET">Looma Wallet</option>
                          <option value="CARD_3DS">Debit / Credit Card</option>
                        </select>
                        <input
                          type="text"
                          aria-label="Customer payment account"
                          value={payerWalletNumber}
                          onChange={(e) => setPayerWalletNumber(e.target.value)}
                          className="px-3 py-2 min-h-[42px] text-xs font-mono border border-slate-300 rounded-lg bg-white"
                        />
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => handleConfirmPaymentIntent(pi.id, 'SUCCEED')}
                          className="sm:col-span-2 py-2.5 px-4 min-h-[42px] text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
                        >
                          Complete Payment ({pi.formattedAmount})
                        </button>
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => handleConfirmPaymentIntent(pi.id, 'FAIL')}
                          className="py-2.5 px-3 min-h-[42px] text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg"
                        >
                          Decline
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 3. BUSINESS ACCOUNTS (/business/accounts) */}
      {subRoute === '/business/accounts' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Operating &amp; Settlement Accounts</h2>
            <div className="md:hidden divide-y divide-slate-100">
              {businessAccounts.map((acc) => (
                <div key={acc.id} className="py-3.5 space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-semibold text-sm text-slate-900">{acc.label}</div>
                    <div className="font-mono font-bold text-sm text-slate-900">{acc.balance.formattedAvailable}</div>
                  </div>
                  <div className="text-xs text-slate-500">
                    {acc.currency} · Pending {acc.balance.formattedPending}
                  </div>
                </div>
              ))}
            </div>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500">
                    <th className="py-2.5 pr-4 font-medium">Account</th>
                    <th className="py-2.5 px-3 font-medium">Currency</th>
                    <th className="py-2.5 px-3 font-medium text-right">Total Balance</th>
                    <th className="py-2.5 px-3 font-medium text-right">Pending</th>
                    <th className="py-2.5 pl-3 font-medium text-right">Available</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {businessAccounts.map((acc) => (
                    <tr key={acc.id} className="hover:bg-slate-50/80">
                      <td className="py-3.5 pr-4 font-semibold text-slate-900">{acc.label}</td>
                      <td className="py-3.5 px-3 text-xs font-mono text-slate-600">{acc.currency}</td>
                      <td className="py-3.5 px-3 font-mono tabular-nums text-right text-slate-700">
                        {acc.balance.formattedPosted}
                      </td>
                      <td className="py-3.5 px-3 font-mono tabular-nums text-right text-amber-700">
                        {acc.balance.formattedPending}
                      </td>
                      <td className="py-3.5 pl-3 font-mono tabular-nums text-right font-bold text-slate-900">
                        {acc.balance.formattedAvailable}
                      </td>
                    </tr>
                  ))}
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
            <div className="p-1 bg-slate-100 rounded-lg inline-flex items-center gap-1 self-start">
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
          </div>

          {filteredCollections.length === 0 ? (
            <div className="p-8 text-center border border-dashed border-slate-200 rounded-xl text-sm text-slate-500">
              No collections match this status filter.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredCollections.map((pi) => (
                <div key={pi.id} className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900">{pi.description}</div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {pi.orderReference} · {pi.customerName || 'Customer'} · {formatStatus(pi.status)}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono font-bold text-sm text-slate-900">{pi.formattedAmount}</span>
                    {pi.status === 'REQUIRES_ACTION' && (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => handleConfirmPaymentIntent(pi.id, 'SUCCEED')}
                        className="px-3.5 py-2 min-h-[38px] text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
                      >
                        Collect Now
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 5. PAYOUTS (/business/payouts) */}
      {subRoute === '/business/payouts' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Send Payout to Bank</h2>
            <p className="text-xs text-slate-500">
              Payouts over GH₵5,000.00 require approval from a second Owner or Admin before transfer.
            </p>
            <form onSubmit={handleInitiatePayout} className="space-y-4">
              <div>
                <label htmlFor="po-amount" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Amount ({primaryMerchantAcc?.currency})
                </label>
                <input
                  id="po-amount"
                  type="text"
                  inputMode="decimal"
                  value={payoutAmount}
                  onChange={(e) => setPayoutAmount(e.target.value)}
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="po-bank" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Destination Bank
                </label>
                <input
                  id="po-bank"
                  type="text"
                  value={payoutProvider}
                  onChange={(e) => setPayoutProvider(e.target.value)}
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
              {snapshot.payouts.map((po) => (
                <div key={po.id} className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900">{po.destinationName}</div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {po.destinationProvider} · {po.destinationAccountMasked}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      Requested by {po.initiatedBy} · {formatStatus(po.status)}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 shrink-0">
                    <span className="font-mono font-bold text-sm text-slate-900">{po.formattedAmount}</span>
                    {po.status === 'PENDING_APPROVAL' ? (
                      perms.canApprovePayout ? (
                        <div className="flex items-center gap-2">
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
                            className="px-3 py-2 min-h-[38px] text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg"
                          >
                            Reject
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs font-medium text-amber-700">Needs Owner/Admin</span>
                      )
                    ) : (
                      <span className="text-xs font-medium text-slate-500">{formatStatus(po.status)}</span>
                    )}
                  </div>
                </div>
              ))}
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
      {subRoute === '/business/payment-links' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Create Invoice Payment Link</h2>
            <p className="text-xs text-slate-500">
              Send customers a hosted payment page that deposits directly into {primaryMerchantAcc.label}.
            </p>
            <form onSubmit={handleCreateBusinessPaymentLink} className="space-y-4">
              <div>
                <label htmlFor="biz-link-title" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Title
                </label>
                <input
                  id="biz-link-title"
                  type="text"
                  value={bizLinkTitle}
                  onChange={(e) => setBizLinkTitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg"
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
                  onChange={(e) => setBizLinkAmount(e.target.value)}
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono border border-slate-300 rounded-lg"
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
                  onChange={(e) => setBizLinkDesc(e.target.value)}
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <button
                type="submit"
                disabled={submitting || role === 'VIEWER'}
                className="w-full py-2.5 px-4 min-h-[44px] text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 rounded-xl"
              >
                {role === 'VIEWER' ? 'Read-Only Access' : 'Create Payment Link'}
              </button>
            </form>
          </div>

          <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Active Payment Links</h2>
            <div className="space-y-3">
              {snapshot.paymentLinks
                .filter((l) => l.ownerType === 'BUSINESS')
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
                    <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs text-slate-500">
                        {link.collectionsCount} payments received
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(link.urlSlug).catch(() => {});
                            setCopiedLinkId(link.id);
                            setTimeout(() => setCopiedLinkId(null), 1800);
                          }}
                          className="px-3 py-1.5 min-h-[36px] text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center gap-1.5"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          {copiedLinkId === link.id ? 'Copied' : 'Copy'}
                        </button>
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => handleCollectBusinessLink(link.id)}
                          className="px-3.5 py-1.5 min-h-[36px] text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
                        >
                          Test Payment
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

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
                return (
                  <div key={m.id} className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div>
                      <div className="text-sm font-semibold text-slate-900">{m.fullName}</div>
                      <div className="text-xs text-slate-500">{m.email} · {formatRoleBadge(m.role)}</div>
                    </div>
                    {isCurrent ? (
                      <span className="text-xs font-semibold text-blue-600">Current Profile</span>
                    ) : (
                      onSwitchUser && (
                        <button
                          type="button"
                          onClick={() => onSwitchUser(m.userId)}
                          className="px-3.5 py-2 min-h-[38px] text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg self-start sm:self-auto"
                        >
                          Switch to {formatRoleBadge(m.role)}
                        </button>
                      )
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

      {/* 11. INTEGRATIONS (/business/integrations) — Pure Business Storefronts, ZERO Developer links */}
      {subRoute === '/business/integrations' && (
        <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
          <div className="flex items-center gap-2">
            <Plug className="w-5 h-5 text-blue-600" />
            <h2 className="text-base font-semibold text-slate-900">Connected Storefronts &amp; Channels</h2>
          </div>
          <p className="text-xs text-slate-500">
            Enable or pause connected online stores and point-of-sale channels accepting Looma Pay.
          </p>
          <div className="divide-y divide-slate-100">
            {snapshot.developerApps.map((app) => (
              <div key={app.id} className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-slate-900">{app.name}</div>
                  <div className="text-xs text-slate-500 mt-0.5">{app.description}</div>
                  <div className="text-xs font-medium text-emerald-700 mt-1">
                    Status: {formatStatus(app.status)}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!perms.canManageTeam}
                  onClick={() => handleToggleIntegration(app.id)}
                  className="px-4 py-2 min-h-[40px] text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg self-start sm:self-auto"
                >
                  {app.status === 'ACTIVE' ? 'Pause Connection' : 'Reconnect'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 12. BUSINESS SETTINGS (/business/settings) */}
      {subRoute === '/business/settings' && (
        <form onSubmit={handleSaveBusinessSettings} className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Company Profile</h2>
            <div>
              <label htmlFor="biz-display-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                Business Display Name
              </label>
              <input
                id="biz-display-name"
                type="text"
                value={bizDisplayName}
                onChange={(e) => setBizDisplayName(e.target.value)}
                disabled={!perms.canChangePayoutDestination}
                className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Legal Entity</label>
              <input
                type="text"
                disabled
                value={`${business.legalEntityName} (${business.registrationNumber})`}
                className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-slate-50 text-slate-600 border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <div className="p-6 bg-white rounded-2xl border border-slate-200 flex flex-col justify-between space-y-4">
            <div className="space-y-4">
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

            <button
              type="submit"
              disabled={submitting || !perms.canChangePayoutDestination}
              className="w-full py-2.5 px-4 min-h-[44px] text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 rounded-xl"
            >
              {perms.canChangePayoutDestination ? 'Save Business Settings' : 'Owner Role Required'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
