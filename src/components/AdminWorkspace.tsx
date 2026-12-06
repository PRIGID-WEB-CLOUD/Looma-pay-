import React, { useEffect, useMemo, useState } from 'react';
import { AdminRelationalLedgerData, PlatformSnapshot } from '../types';
import { formatAdminRoleLabel } from '../core/compliance';
import { apiFetch, readApiJson } from '../utils/api';
import {
  buildAuditLogsCsv,
  buildComplianceCsv,
  buildLedgerAccountsCsv,
  buildPayoutsCsv,
  buildReconciliationCsv,
  buildTransactionsCsv,
  formatMinorToMajorInput,
  parseNonNegativeMajorToMinor,
  triggerCsvDownload,
} from '../utils/adminExport';
import {
  Lock,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Database,
  Download,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Eye,
  X,
} from 'lucide-react';

function getSafeHttpUrl(raw?: string): string | null {
  if (!raw || !raw.trim()) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

interface AdminProps {
  snapshot: PlatformSnapshot;
  subRoute: string;
  onNavigate?: (path: string) => void;
  onRefreshSnapshot: (snap: PlatformSnapshot) => void;
  onSwitchUser?: (userId: string) => void;
}

const ADMIN_ROLE_OPTIONS = [
  { value: 'NONE', label: 'None' },
  { value: 'STAFF', label: 'Staff' },
  { value: 'ADMIN_OPS', label: 'Operations Admin' },
  { value: 'ADMIN_FINANCE', label: 'Finance Admin' },
  { value: 'ADMIN_COMPLIANCE', label: 'Compliance Admin' },
  { value: 'SUPER_AUDITOR', label: 'Super Auditor' },
] as const;

const MARKET_STATUS_OPTIONS = [
  { value: 'ACTIVE_LAUNCH_MARKET', label: 'Active Launch Market' },
  { value: 'CORRIDOR_BETA', label: 'Corridor Beta' },
  { value: 'UNSUPPORTED_DISABLED', label: 'Unsupported / Disabled' },
] as const;

export const AdminWorkspace: React.FC<AdminProps> = ({
  snapshot,
  subRoute,
  onNavigate,
  onRefreshSnapshot,
}) => {
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  // KYC & KYB per-case notes + status filters + detail modal
  const [kycNotesByCase, setKycNotesByCase] = useState<Record<string, string>>({});
  const [kybNotesByCase, setKybNotesByCase] = useState<Record<string, string>>({});
  const [kycStatusFilter, setKycStatusFilter] = useState<string>('ALL');
  const [viewedVerificationCase, setViewedVerificationCase] = useState<{
    kind: 'kyb' | 'kyc';
    id: string;
  } | null>(null);

  // Relational ledger & reconciliation
  const [relationalLedger, setRelationalLedger] = useState<AdminRelationalLedgerData | null>(null);
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [reconcileLoading, setReconcileLoading] = useState(false);
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(
    snapshot.journalEntries[0]?.id || null
  );
  const [ledgerAccountQuery, setLedgerAccountQuery] = useState('');
  const [ledgerCurrencyFilter, setLedgerCurrencyFilter] = useState('ALL');
  const [journalQuery, setJournalQuery] = useState('');

  // Settlements
  const [payoutStatusFilter, setPayoutStatusFilter] = useState('ALL');
  const [payoutQuery, setPayoutQuery] = useState('');
  const [payoutRejectReasons, setPayoutRejectReasons] = useState<Record<string, string>>({});

  // Compliance
  const [complianceMarketFilter, setComplianceMarketFilter] = useState('ALL');

  // Risk Review
  const [riskStatusFilter, setRiskStatusFilter] = useState('ALL');
  const [riskSeverityFilter, setRiskSeverityFilter] = useState('ALL');
  const [riskSubjectType, setRiskSubjectType] = useState<'USER' | 'BUSINESS' | 'TRANSACTION'>('USER');
  const [riskSubjectId, setRiskSubjectId] = useState(snapshot.users[0]?.id || '');
  const [riskRuleCode, setRiskRuleCode] = useState('MANUAL_COMPLIANCE_HOLD');
  const [riskSeverity, setRiskSeverity] = useState<'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'>('HIGH');
  const [riskSummary, setRiskSummary] = useState('');

  // Users
  const [userQuery, setUserQuery] = useState('');
  const [userStatusFilter, setUserStatusFilter] = useState('ALL');
  const [userRoleDrafts, setUserRoleDrafts] = useState<Record<string, string>>({});

  // Accounts
  const [accountQuery, setAccountQuery] = useState('');
  const [accountCurrencyFilter, setAccountCurrencyFilter] = useState('ALL');
  const [accountStatusFilter, setAccountStatusFilter] = useState('ALL');
  const [expandedAccountIds, setExpandedAccountIds] = useState<Record<string, boolean>>({});

  // Transactions
  const [txQuery, setTxQuery] = useState('');
  const [txStatusFilter, setTxStatusFilter] = useState('ALL');
  const [txTypeFilter, setTxTypeFilter] = useState('ALL');
  const [expandedTxIds, setExpandedTxIds] = useState<Record<string, boolean>>({});

  // Merchants
  const [merchantQuery, setMerchantQuery] = useState('');
  const [merchantStatusFilter, setMerchantStatusFilter] = useState('ALL');
  const [expandedMerchantIds, setExpandedMerchantIds] = useState<Record<string, boolean>>({});

  // Providers & Connect Probes
  const [providerQuery, setProviderQuery] = useState('');
  const [providerCategoryFilter, setProviderCategoryFilter] = useState('ALL');
  const [certReport, setCertReport] = useState<any | null>(null);
  const [certLoading, setCertLoading] = useState(false);
  const [probeResults, setProbeResults] = useState<Record<string, any>>({});

  // Market Registry
  const [marketQuery, setMarketQuery] = useState('');
  const [marketStatusFilter, setMarketStatusFilter] = useState('ALL');
  const [marketDrafts, setMarketDrafts] = useState<
    Record<string, { launchStatus: string; singleTxMajor: string; dailyMajor: string }>
  >({});

  // Audit Trail
  const [auditQuery, setAuditQuery] = useState('');
  const [auditCategoryFilter, setAuditCategoryFilter] = useState('ALL');
  const [auditLimit, setAuditLimit] = useState(25);
  const [expandedAuditIds, setExpandedAuditIds] = useState<Record<string, boolean>>({});

  const isLedgerRoute =
    subRoute === '/admin' ||
    subRoute === '/admin/ledger' ||
    subRoute === '/admin/settlements' ||
    subRoute === '/admin/reconciliation';

  async function loadRelationalLedger() {
    if (!snapshot.activePermissions.canAccessAdmin || snapshot.user.adminRole === 'NONE') return;
    setLedgerLoading(true);
    try {
      const res = await apiFetch('/v1/admin/ledger');
      if (res.ok) {
        const data: AdminRelationalLedgerData = await readApiJson(res);
        setRelationalLedger(data);
        if (data.journalEntries.length > 0) {
          setSelectedEntryId((prev) =>
            prev && data.journalEntries.some((je) => je.id === prev) ? prev : data.journalEntries[0].id
          );
        }
      }
    } catch {
      // Non-blocking
    } finally {
      setLedgerLoading(false);
    }
  }

  async function loadConnectCertification() {
    if (!snapshot.activePermissions.canAccessAdmin || snapshot.user.adminRole === 'NONE') return;
    setCertLoading(true);
    try {
      const res = await apiFetch('/v1/connect/certification/report');
      if (res.ok) {
        const data = await readApiJson(res);
        setCertReport(data);
      }
    } catch {
      // Non-blocking
    } finally {
      setCertLoading(false);
    }
  }

  useEffect(() => {
    setFeedback(null);
    setViewedVerificationCase(null);
  }, [subRoute]);

  useEffect(() => {
    if (!viewedVerificationCase) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setViewedVerificationCase(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [viewedVerificationCase]);

  useEffect(() => {
    if (isLedgerRoute && snapshot.activePermissions.canAccessAdmin && snapshot.user.adminRole !== 'NONE') {
      void loadRelationalLedger();
    }
    if (subRoute === '/admin/providers' && snapshot.activePermissions.canAccessAdmin && snapshot.user.adminRole !== 'NONE') {
      void loadConnectCertification();
    }
  }, [subRoute, snapshot.user.id, snapshot.user.adminRole]);

  useEffect(() => {
    setMarketDrafts((prev) => {
      const next: Record<string, { launchStatus: string; singleTxMajor: string; dailyMajor: string }> = {};
      for (const c of snapshot.countries) {
        next[c.countryCode] = prev[c.countryCode] ?? {
          launchStatus: c.launchStatus,
          singleTxMajor: formatMinorToMajorInput(c.singleTxLimitMinor),
          dailyMajor: formatMinorToMajorInput(c.dailyLimitMinor),
        };
      }
      return next;
    });
  }, [snapshot.countries]);

  useEffect(() => {
    if (riskSubjectType === 'USER') {
      setRiskSubjectId((prev) => (snapshot.users.some((u) => u.id === prev) ? prev : snapshot.users[0]?.id || ''));
    } else if (riskSubjectType === 'BUSINESS') {
      setRiskSubjectId((prev) =>
        snapshot.businesses.some((b) => b.id === prev) ? prev : snapshot.businesses[0]?.id || ''
      );
    } else {
      setRiskSubjectId((prev) =>
        snapshot.transactions.some((t) => t.id === prev) ? prev : snapshot.transactions[0]?.id || ''
      );
    }
  }, [riskSubjectType, snapshot.users, snapshot.businesses, snapshot.transactions]);

  if (!snapshot.activePermissions.canAccessAdmin || snapshot.user.adminRole === 'NONE') {
    return (
      <div className="p-6 sm:p-8 bg-white rounded-2xl border border-slate-200 max-w-2xl space-y-5">
        <div className="flex items-center gap-2.5 text-slate-700">
          <Lock className="w-5 h-5 text-blue-600 shrink-0" />
          <span className="text-sm font-semibold">Administrator Access Required</span>
        </div>
        <h1 className="text-2xl font-bold text-slate-900">Sign in with an Admin Officer Profile</h1>
        <p className="text-sm text-slate-600 leading-relaxed">
          {snapshot.user.fullName} does not have administrative permissions. Sign in with an authorized administrator
          account to access this console.
        </p>
      </div>
    );
  }

  async function runBusy(key: string, fn: () => Promise<void>) {
    if (busyAction) return;
    setBusyAction(key);
    try {
      await fn();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err?.message || 'Unable to complete action.' });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleReviewKyc(caseId: string, decision: 'APPROVED' | 'REJECTED') {
    setFeedback(null);
    await runBusy(`kyc_${caseId}_${decision}`, async () => {
      const res = await apiFetch(`/v1/admin/kyc/${caseId}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision, notes: kycNotesByCase[caseId] || '' }),
      });
      const data = await readApiJson(res);
      if (res.ok) {
        onRefreshSnapshot(data.snapshot);
        setFeedback({ type: 'success', message: `KYC verification case ${caseId} marked ${decision}.` });
      } else {
        setFeedback({ type: 'error', message: data.error || 'Review failed.' });
      }
    });
  }

  async function handleReviewKyb(caseId: string, decision: 'APPROVED' | 'REJECTED') {
    setFeedback(null);
    await runBusy(`kyb_${caseId}_${decision}`, async () => {
      const res = await apiFetch(`/v1/admin/kyb/${caseId}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision, notes: kybNotesByCase[caseId] || '' }),
      });
      const data = await readApiJson(res);
      if (res.ok) {
        onRefreshSnapshot(data.snapshot);
        setFeedback({ type: 'success', message: `KYB verification case ${caseId} marked ${decision}.` });
      } else {
        setFeedback({ type: 'error', message: data.error || 'KYB review failed.' });
      }
    });
  }

  async function handleCreateRiskAlert(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    if (!riskSubjectId.trim() || !riskRuleCode.trim() || riskSummary.trim().length < 6) {
      setFeedback({
        type: 'error',
        message: 'Select a target subject, rule code, and enter a summary of at least 6 characters.',
      });
      return;
    }
    await runBusy('create_risk_alert', async () => {
      const res = await apiFetch('/v1/admin/risk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subjectType: riskSubjectType,
          subjectId: riskSubjectId.trim(),
          ruleCode: riskRuleCode.trim().toUpperCase(),
          severity: riskSeverity,
          summary: riskSummary.trim(),
        }),
      });
      const data = await readApiJson(res);
      if (res.ok) {
        onRefreshSnapshot(data.snapshot);
        setRiskSummary('');
        setFeedback({ type: 'success', message: `Risk alert ${data.alert.id} opened (${data.alert.ruleCode}).` });
      } else {
        setFeedback({ type: 'error', message: data.error || 'Unable to create risk alert.' });
      }
    });
  }

  async function handleRiskAlertStatus(alertId: string, status: 'OPEN' | 'INVESTIGATING' | 'RESOLVED') {
    setFeedback(null);
    await runBusy(`risk_${alertId}_${status}`, async () => {
      const res = await apiFetch(`/v1/admin/risk/${alertId}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const data = await readApiJson(res);
      if (res.ok) {
        onRefreshSnapshot(data.snapshot);
        setFeedback({ type: 'success', message: `Risk case ${alertId} updated to ${status}.` });
      } else {
        setFeedback({ type: 'error', message: data.error || 'Failed to update case.' });
      }
    });
  }

  async function handleUpdateUserRole(userId: string, nextRole: string) {
    setFeedback(null);
    await runBusy(`user_role_${userId}`, async () => {
      const res = await apiFetch(`/v1/admin/users/${encodeURIComponent(userId)}/role`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ adminRole: nextRole }),
      });
      const data = await readApiJson(res);
      if (res.ok) {
        onRefreshSnapshot(data.snapshot);
        setFeedback({
          type: 'success',
          message: `${data.user.fullName} admin role updated to ${formatAdminRoleLabel(data.user.adminRole)}.`,
        });
      } else {
        setFeedback({ type: 'error', message: data.error || 'Could not update user admin role.' });
      }
    });
  }

  async function handleUpdateUserStatus(userId: string, status: 'ACTIVE' | 'RESTRICTED' | 'SUSPENDED') {
    setFeedback(null);
    await runBusy(`user_status_${userId}_${status}`, async () => {
      const res = await apiFetch(`/v1/admin/users/${encodeURIComponent(userId)}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const data = await readApiJson(res);
      if (res.ok) {
        onRefreshSnapshot(data.snapshot);
        setFeedback({ type: 'success', message: `User ${data.user.fullName} status set to ${data.user.status}.` });
      } else {
        setFeedback({ type: 'error', message: data.error || 'Could not update user status.' });
      }
    });
  }

  async function handleUpdateAccountStatus(
    accountId: string,
    status: 'ACTIVE' | 'RESTRICTED' | 'SUSPENDED' | 'CLOSED'
  ) {
    setFeedback(null);
    await runBusy(`account_${accountId}_${status}`, async () => {
      const res = await apiFetch(`/v1/admin/accounts/${accountId}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const data = await readApiJson(res);
      if (res.ok) {
        onRefreshSnapshot(data.snapshot);
        setFeedback({ type: 'success', message: `Account ${accountId} status set to ${status}.` });
      } else {
        setFeedback({ type: 'error', message: data.error || 'Could not update account status.' });
      }
    });
  }

  async function handleUpdateMerchant(
    businessId: string,
    payload: { status?: 'ACTIVE' | 'RESTRICTED' | 'SUSPENDED'; payoutDestinationVerified?: boolean }
  ) {
    setFeedback(null);
    await runBusy(`merchant_${businessId}`, async () => {
      const res = await apiFetch(`/v1/admin/merchants/${encodeURIComponent(businessId)}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await readApiJson(res);
      if (res.ok) {
        onRefreshSnapshot(data.snapshot);
        setFeedback({
          type: 'success',
          message: `Merchant ${data.merchant.legalEntityName} updated (${data.merchant.status} · Payout ${
            data.merchant.payoutDestinationVerified ? 'Verified' : 'Unverified'
          }).`,
        });
      } else {
        setFeedback({ type: 'error', message: data.error || 'Could not update merchant.' });
      }
    });
  }

  async function handleDecidePayout(payoutId: string, decision: 'APPROVE' | 'REJECT') {
    setFeedback(null);
    await runBusy(`payout_${payoutId}_${decision}`, async () => {
      const reason = payoutRejectReasons[payoutId]?.trim();
      const res = await apiFetch(`/v1/admin/payouts/${encodeURIComponent(payoutId)}/decision`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision, ...(reason ? { reason } : {}) }),
      });
      const data = await readApiJson(res);
      if (res.ok) {
        onRefreshSnapshot(data.snapshot);
        await loadRelationalLedger();
        setFeedback({
          type: 'success',
          message:
            decision === 'APPROVE'
              ? `Payout ${payoutId} approved and settled to ledger.`
              : `Payout ${payoutId} rejected and held balance released.`,
        });
      } else {
        setFeedback({ type: 'error', message: data.error || 'Could not process payout decision.' });
      }
    });
  }

  async function handleSaveMarket(countryCode: string) {
    const draft = marketDrafts[countryCode];
    if (!draft) return;
    const singleMinor = parseNonNegativeMajorToMinor(draft.singleTxMajor);
    const dailyMinor = parseNonNegativeMajorToMinor(draft.dailyMajor);
    if (!singleMinor || !dailyMinor) {
      setFeedback({ type: 'error', message: 'Enter valid non-negative transaction limits (e.g. 50000.00).' });
      return;
    }
    setFeedback(null);
    await runBusy(`market_${countryCode}`, async () => {
      const res = await apiFetch(`/v1/admin/markets/${encodeURIComponent(countryCode)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          launchStatus: draft.launchStatus,
          singleTxLimitMinor: singleMinor,
          dailyLimitMinor: dailyMinor,
        }),
      });
      const data = await readApiJson(res);
      if (res.ok) {
        onRefreshSnapshot(data.snapshot);
        setMarketDrafts((prev) => ({
          ...prev,
          [countryCode]: {
            launchStatus: data.market.launchStatus,
            singleTxMajor: formatMinorToMajorInput(data.market.singleTxLimitMinor),
            dailyMajor: formatMinorToMajorInput(data.market.dailyLimitMinor),
          },
        }));
        setFeedback({
          type: 'success',
          message: `Market ${data.market.countryName} (${countryCode}) updated to ${data.market.launchStatus}.`,
        });
      } else {
        setFeedback({ type: 'error', message: data.error || 'Unable to save market configuration.' });
      }
    });
  }

  async function handleProbeConnectProvider(providerId: string) {
    setFeedback(null);
    await runBusy(`probe_${providerId}`, async () => {
      const res = await apiFetch(`/v1/connect/certification/probe/${encodeURIComponent(providerId)}`, {
        method: 'POST',
      });
      const data = await readApiJson(res);
      setProbeResults((prev) => ({ ...prev, [providerId]: { httpStatus: res.status, ...data } }));
      if (res.ok && data.status === 'SANDBOX_PROBE_PASSED') {
        setFeedback({ type: 'success', message: `Connector ${providerId} sandbox probe passed.` });
      } else {
        setFeedback({
          type: 'error',
          message: data.error || `Connector ${providerId} returned ${data.status || `HTTP ${res.status}`}.`,
        });
      }
    });
  }

  async function handleRunLedgerVerify() {
    setFeedback(null);
    const res = await apiFetch('/v1/admin/ledger/verify');
    const data = await readApiJson(res);
    await loadRelationalLedger();
    if (!res.ok) {
      setFeedback({ type: 'error', message: data.error || 'Could not verify relational ledger.' });
      return;
    }
    const recMatched = data.reconciliation ? data.reconciliation.matched : true;
    setFeedback({
      type: data.integrity?.valid && recMatched ? 'success' : 'error',
      message:
        data.integrity?.valid && recMatched
          ? `Relational trial balance & reconciliation verified (${
              data.source === 'postgres_relational' ? 'PostgreSQL Relational' : 'Memory'
            }): ${data.integrity.totalEntriesChecked} journal entries balanced across all currencies.`
          : 'Trial balance or snapshot reconciliation discrepancy detected.',
    });
  }

  async function handleRunReconcile() {
    setFeedback(null);
    setReconcileLoading(true);
    try {
      const res = await apiFetch('/v1/admin/ledger/reconcile');
      const data = await readApiJson(res);
      await loadRelationalLedger();
      if (!res.ok) {
        setFeedback({ type: 'error', message: data.error || 'Could not reconcile ledger.' });
        return;
      }
      const matched = Boolean(data.reconciliation?.matched);
      const count = Array.isArray(data.reconciliation?.discrepancies)
        ? data.reconciliation.discrepancies.length
        : 0;
      setFeedback({
        type: matched ? 'success' : 'error',
        message: matched
          ? `Ledger reconciliation passed with 0 discrepancies (${
              data.source === 'postgres_relational' ? 'PostgreSQL Relational' : 'Memory'
            }).`
          : `Reconciliation detected ${count} discrepanc${count === 1 ? 'y' : 'ies'}.`,
      });
    } catch {
      setFeedback({ type: 'error', message: 'Unable to run ledger reconciliation right now.' });
    } finally {
      setReconcileLoading(false);
    }
  }

  const displayedLedgerAccounts = relationalLedger?.ledgerAccounts ?? snapshot.ledgerAccounts;
  const displayedJournalEntries = relationalLedger?.journalEntries ?? snapshot.journalEntries;
  const displayedIntegrity = relationalLedger?.ledgerIntegrity ?? snapshot.ledgerIntegrity;
  const reconciliation = relationalLedger?.reconciliation;

  const filteredLedgerAccounts = useMemo(
    () =>
      displayedLedgerAccounts.filter((la) => {
        const matchesCcy = ledgerCurrencyFilter === 'ALL' || la.currency === ledgerCurrencyFilter;
        const q = ledgerAccountQuery.trim().toLowerCase();
        const matchesQ =
          q === '' ||
          la.code.toLowerCase().includes(q) ||
          la.name.toLowerCase().includes(q) ||
          la.accountClass.toLowerCase().includes(q);
        return matchesCcy && matchesQ;
      }),
    [displayedLedgerAccounts, ledgerAccountQuery, ledgerCurrencyFilter]
  );

  const filteredJournalEntries = useMemo(
    () =>
      displayedJournalEntries.filter((je) => {
        const q = journalQuery.trim().toLowerCase();
        return (
          q === '' ||
          je.entryNumber.toLowerCase().includes(q) ||
          je.description.toLowerCase().includes(q) ||
          je.transactionId.toLowerCase().includes(q)
        );
      }),
    [displayedJournalEntries, journalQuery]
  );

  const inspectedEntry =
    displayedJournalEntries.find((je) => je.id === selectedEntryId) ?? filteredJournalEntries[0];

  const pendingPayouts = useMemo(
    () =>
      snapshot.payouts.filter(
        (p) => p.status === 'PENDING_APPROVAL' || p.approvalStatus === 'AWAITING_SECOND_APPROVER'
      ),
    [snapshot.payouts]
  );

  const filteredPayouts = useMemo(
    () =>
      snapshot.payouts.filter((p) => {
        const matchesStatus =
          payoutStatusFilter === 'ALL' ||
          (payoutStatusFilter === 'PENDING'
            ? p.status === 'PENDING_APPROVAL' || p.approvalStatus === 'AWAITING_SECOND_APPROVER'
            : payoutStatusFilter === 'SETTLED'
            ? p.status === 'SETTLED' || p.status === 'COMPLETED'
            : p.status === payoutStatusFilter);
        const q = payoutQuery.trim().toLowerCase();
        const matchesQ =
          q === '' ||
          p.id.toLowerCase().includes(q) ||
          p.destinationName.toLowerCase().includes(q) ||
          p.destinationProvider.toLowerCase().includes(q);
        return matchesStatus && matchesQ;
      }),
    [snapshot.payouts, payoutStatusFilter, payoutQuery]
  );

  const filteredKybCases = useMemo(
    () =>
      (snapshot.kybCases || []).filter(
        (kb) => kycStatusFilter === 'ALL' || kb.status === kycStatusFilter
      ),
    [snapshot.kybCases, kycStatusFilter]
  );

  const filteredKycCases = useMemo(
    () =>
      snapshot.kycCases.filter((kc) => kycStatusFilter === 'ALL' || kc.status === kycStatusFilter),
    [snapshot.kycCases, kycStatusFilter]
  );

  const filteredRiskAlerts = useMemo(
    () =>
      snapshot.riskAlerts.filter((ra) => {
        const matchesStatus = riskStatusFilter === 'ALL' || ra.status === riskStatusFilter;
        const matchesSeverity = riskSeverityFilter === 'ALL' || ra.severity === riskSeverityFilter;
        return matchesStatus && matchesSeverity;
      }),
    [snapshot.riskAlerts, riskStatusFilter, riskSeverityFilter]
  );

  const filteredUsers = useMemo(
    () =>
      snapshot.users.filter((u) => {
        const matchesStatus = userStatusFilter === 'ALL' || u.status === userStatusFilter;
        const q = userQuery.trim().toLowerCase();
        const matchesQ =
          q === '' ||
          u.fullName.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q) ||
          u.loomaAuthId.toLowerCase().includes(q);
        return matchesStatus && matchesQ;
      }),
    [snapshot.users, userQuery, userStatusFilter]
  );

  const filteredAccounts = useMemo(
    () =>
      snapshot.accounts.filter((acc) => {
        const matchesCcy = accountCurrencyFilter === 'ALL' || acc.currency === accountCurrencyFilter;
        const matchesStatus = accountStatusFilter === 'ALL' || acc.status === accountStatusFilter;
        const q = accountQuery.trim().toLowerCase();
        const matchesQ =
          q === '' ||
          acc.label.toLowerCase().includes(q) ||
          acc.id.toLowerCase().includes(q) ||
          acc.balance.ledgerCode.toLowerCase().includes(q);
        return matchesCcy && matchesStatus && matchesQ;
      }),
    [snapshot.accounts, accountQuery, accountCurrencyFilter, accountStatusFilter]
  );

  const txTypes = useMemo(
    () => Array.from(new Set(snapshot.transactions.map((t) => t.transactionType))).sort(),
    [snapshot.transactions]
  );

  const filteredTransactions = useMemo(
    () =>
      snapshot.transactions.filter((t) => {
        const matchesStatus = txStatusFilter === 'ALL' || t.status === txStatusFilter;
        const matchesType = txTypeFilter === 'ALL' || t.transactionType === txTypeFilter;
        const q = txQuery.trim().toLowerCase();
        const matchesQ =
          q === '' ||
          t.reference.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q) ||
          t.id.toLowerCase().includes(q) ||
          (t.customerName || '').toLowerCase().includes(q);
        return matchesStatus && matchesType && matchesQ;
      }),
    [snapshot.transactions, txQuery, txStatusFilter, txTypeFilter]
  );

  const filteredMerchants = useMemo(
    () =>
      snapshot.businesses.filter((b) => {
        const matchesStatus = merchantStatusFilter === 'ALL' || b.status === merchantStatusFilter;
        const q = merchantQuery.trim().toLowerCase();
        const matchesQ =
          q === '' ||
          b.legalEntityName.toLowerCase().includes(q) ||
          b.displayName.toLowerCase().includes(q) ||
          b.registrationNumber.toLowerCase().includes(q) ||
          (b.connectMerchantId || '').toLowerCase().includes(q);
        return matchesStatus && matchesQ;
      }),
    [snapshot.businesses, merchantQuery, merchantStatusFilter]
  );

  const filteredProviders = useMemo(
    () =>
      snapshot.providers.filter((p) => {
        const matchesCat =
          providerCategoryFilter === 'ALL' || p.category === providerCategoryFilter;
        const q = providerQuery.trim().toLowerCase();
        const matchesQ =
          q === '' ||
          p.displayName.toLowerCase().includes(q) ||
          p.code.toLowerCase().includes(q) ||
          p.currencies.some((c) => c.toLowerCase().includes(q));
        return matchesCat && matchesQ;
      }),
    [snapshot.providers, providerQuery, providerCategoryFilter]
  );

  const connectWave1Entries = useMemo(() => {
    if (!certReport?.waves) return [];
    const combined = [
      ...(certReport.waves.wave1 || []),
      ...(certReport.waves.wave2 || []),
      ...(certReport.waves.wave3 || []),
    ];
    const q = providerQuery.trim().toLowerCase();
    return combined.filter(
      (entry: any) =>
        q === '' ||
        String(entry.providerId || '').toLowerCase().includes(q) ||
        String(entry.protocol || '').toLowerCase().includes(q)
    );
  }, [certReport, providerQuery]);

  const filteredMarkets = useMemo(
    () =>
      snapshot.countries.filter((c) => {
        const matchesStatus = marketStatusFilter === 'ALL' || c.launchStatus === marketStatusFilter;
        const q = marketQuery.trim().toLowerCase();
        const matchesQ =
          q === '' ||
          c.countryName.toLowerCase().includes(q) ||
          c.countryCode.toLowerCase().includes(q) ||
          c.operatingEntity.toLowerCase().includes(q);
        return matchesStatus && matchesQ;
      }),
    [snapshot.countries, marketQuery, marketStatusFilter]
  );

  const filteredAuditLogs = useMemo(
    () =>
      snapshot.auditLogs.filter((log) => {
        const matchesCat =
          auditCategoryFilter === 'ALL' ||
          (auditCategoryFilter === 'ADMIN' && log.action.includes('ADMIN')) ||
          (auditCategoryFilter === 'KYC_KYB' && (log.action.includes('KYC') || log.action.includes('KYB'))) ||
          (auditCategoryFilter === 'RISK' && log.action.includes('RISK')) ||
          (auditCategoryFilter === 'PAYOUT' && log.action.includes('PAYOUT')) ||
          (auditCategoryFilter === 'LEDGER' && (log.action.includes('LEDGER') || log.action.includes('ACCOUNT')));
        const q = auditQuery.trim().toLowerCase();
        const matchesQ =
          q === '' ||
          log.action.toLowerCase().includes(q) ||
          log.actorName.toLowerCase().includes(q) ||
          log.resourceId.toLowerCase().includes(q);
        return matchesCat && matchesQ;
      }),
    [snapshot.auditLogs, auditQuery, auditCategoryFilter]
  );

  const adminTitles: Record<string, string> = {
    '/admin': 'Operations Overview',
    '/admin/ledger': 'Double-Entry Ledger',
    '/admin/kyc': 'Verification Queue',
    '/admin/compliance': 'Compliance Overview',
    '/admin/risk': 'Risk Review',
    '/admin/providers': 'Payment Providers',
    '/admin/settlements': 'Settlements',
    '/admin/reconciliation': 'Reconciliation',
    '/admin/users': 'User Directory',
    '/admin/accounts': 'Account Controls',
    '/admin/transactions': 'All Transactions',
    '/admin/merchants': 'Merchants',
    '/admin/audit': 'Audit Trail',
    '/admin/settings': 'Market Registry',
  };

  const openVerificationCount =
    snapshot.kycCases.filter((k) => k.status === 'IN_REVIEW').length +
    (snapshot.kybCases || []).filter((k) => k.status === 'IN_REVIEW').length;
  const activeRiskCount = snapshot.riskAlerts.filter((r) => r.status !== 'RESOLVED').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <div className="text-xs text-slate-500">
            Officer: {snapshot.user.fullName} · {formatAdminRoleLabel(snapshot.user.adminRole)}
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 mt-1">
            {adminTitles[subRoute] || 'Administration'}
          </h1>
        </div>
        <button
          type="button"
          onClick={handleRunLedgerVerify}
          className="px-4 py-2.5 min-h-[42px] text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl inline-flex items-center justify-center gap-1.5 whitespace-nowrap self-start sm:self-auto"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Verify Trial Balance
        </button>
      </div>

      {feedback && (
        <div
          role="status"
          className={`p-4 rounded-xl border text-sm flex items-start sm:items-center justify-between gap-3 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <div className="flex items-start sm:items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5 sm:mt-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5 sm:mt-0" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-semibold underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 1. OVERVIEW (/admin) */}
      {subRoute === '/admin' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-5 bg-white rounded-2xl border border-slate-200 flex flex-col justify-between gap-3">
              <div>
                <div className="text-xs text-slate-500">Ledger Integrity</div>
                <div className="text-lg font-bold text-emerald-700 mt-1.5">
                  {displayedIntegrity.valid ? 'Balanced' : 'Check Needed'}
                </div>
                <div className="text-xs text-slate-500 mt-1 tabular-nums">
                  {displayedIntegrity.totalEntriesChecked} entries · {displayedLedgerAccounts.length} accounts
                </div>
              </div>
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate('/admin/ledger')}
                  className="text-xs font-semibold text-blue-700 hover:underline inline-flex items-center gap-1 self-start"
                >
                  Inspect Ledger <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="p-5 bg-white rounded-2xl border border-slate-200 flex flex-col justify-between gap-3">
              <div>
                <div className="text-xs text-slate-500">Open Verification Cases</div>
                <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1.5">
                  {openVerificationCount}
                </div>
                <div className="text-xs text-slate-500 mt-1">Personal KYC &amp; Business KYB</div>
              </div>
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate('/admin/kyc')}
                  className="text-xs font-semibold text-blue-700 hover:underline inline-flex items-center gap-1 self-start"
                >
                  Review Queue <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="p-5 bg-white rounded-2xl border border-slate-200 flex flex-col justify-between gap-3">
              <div>
                <div className="text-xs text-slate-500">Active Risk Cases</div>
                <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1.5">
                  {activeRiskCount}
                </div>
                <div className="text-xs text-slate-500 mt-1">Open or investigating alerts</div>
              </div>
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate('/admin/risk')}
                  className="text-xs font-semibold text-blue-700 hover:underline inline-flex items-center gap-1 self-start"
                >
                  Review Risk <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="p-5 bg-white rounded-2xl border border-slate-200 flex flex-col justify-between gap-3">
              <div>
                <div className="text-xs text-slate-500">Pending Payout Approvals</div>
                <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1.5">
                  {pendingPayouts.length}
                </div>
                <div className="text-xs text-slate-500 mt-1 tabular-nums">
                  {snapshot.accounts.length} active platform accounts
                </div>
              </div>
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate('/admin/settlements')}
                  className="text-xs font-semibold text-blue-700 hover:underline inline-flex items-center gap-1 self-start"
                >
                  Review Settlements <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-slate-900">Action Queues</h2>
                <button
                  type="button"
                  onClick={handleRunReconcile}
                  disabled={reconcileLoading}
                  className="px-3 py-1.5 text-xs font-semibold text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg"
                >
                  {reconcileLoading ? 'Reconciling...' : 'Run Reconciliation'}
                </button>
              </div>
              {pendingPayouts.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No payouts awaiting dual-officer approval. Verification cases ({openVerificationCount}) and active
                  risk alerts ({activeRiskCount}) are accessible via the queues above.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {pendingPayouts.map((p) => (
                    <div key={p.id} className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div>
                        <div className="font-semibold text-slate-900">
                          {p.destinationName} · <span className="font-mono">{p.formattedAmount}</span>
                        </div>
                        <div className="text-slate-500 font-mono">
                          {p.id} · {p.destinationProvider} · {p.approvalStatus}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() => void handleDecidePayout(p.id, 'APPROVE')}
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-60"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() => void handleDecidePayout(p.id, 'REJECT')}
                          className="px-3 py-1.5 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg disabled:opacity-60"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {onNavigate && (
                <div className="pt-2 border-t border-slate-100 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onNavigate('/admin/users')}
                    className="px-3 py-1.5 text-xs font-semibold text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg"
                  >
                    User Directory ({snapshot.users.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('/admin/merchants')}
                    className="px-3 py-1.5 text-xs font-semibold text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg"
                  >
                    Merchants ({snapshot.businesses.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('/admin/settings')}
                    className="px-3 py-1.5 text-xs font-semibold text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg"
                  >
                    Market Registry ({snapshot.countries.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('/admin/providers')}
                    className="px-3 py-1.5 text-xs font-semibold text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg"
                  >
                    Providers ({snapshot.providers.length})
                  </button>
                </div>
              )}
            </div>

            <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-slate-900">Recent Administrative Activity</h2>
                {onNavigate && (
                  <button
                    type="button"
                    onClick={() => onNavigate('/admin/audit')}
                    className="text-xs font-semibold text-blue-700 hover:underline inline-flex items-center gap-1"
                  >
                    Full Audit Trail <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              {snapshot.auditLogs.length === 0 ? (
                <p className="text-xs text-slate-500">No audit entries recorded yet.</p>
              ) : (
                <div className="divide-y divide-slate-100 text-xs">
                  {snapshot.auditLogs.slice(0, 6).map((log) => (
                    <div key={log.id} className="py-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-mono font-semibold text-slate-900 truncate">{log.action}</div>
                        <div className="text-slate-500 truncate">
                          {log.actorName} · {log.resourceType} {log.resourceId}
                        </div>
                      </div>
                      <span className="font-mono text-slate-400 tabular-nums shrink-0">
                        {new Date(log.createdAt).toLocaleTimeString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2. DOUBLE-ENTRY LEDGER (/admin/ledger) */}
      {subRoute === '/admin/ledger' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-5 bg-white rounded-2xl border border-slate-200">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Database className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                <span>Authoritative Ledger Store</span>
              </div>
              <div className="text-base font-bold text-slate-900 mt-1.5">
                {relationalLedger?.source === 'postgres_relational'
                  ? 'PostgreSQL Relational Tables'
                  : ledgerLoading
                  ? 'Loading relational ledger...'
                  : 'In-Memory Ledger'}
              </div>
              <div className="text-xs text-slate-500 mt-1 tabular-nums">
                {displayedLedgerAccounts.length} accounts · {displayedJournalEntries.length} entries ·{' '}
                {relationalLedger?.ledgerIntegrity.totalLinesChecked ??
                  displayedJournalEntries.reduce((sum, je) => sum + je.lines.length, 0)}{' '}
                lines
              </div>
            </div>

            <div className="p-5 bg-white rounded-2xl border border-slate-200">
              <div className="text-xs text-slate-500">Trial Balance By Currency</div>
              <div className="mt-1.5 space-y-1">
                {Object.entries(displayedIntegrity.currenciesVerified || {}).length === 0 ? (
                  <div className="text-sm text-slate-600">No posted entries yet</div>
                ) : (
                  Object.entries(displayedIntegrity.currenciesVerified).map(([ccy, totals]) => (
                    <div key={ccy} className="flex items-center justify-between text-xs font-mono tabular-nums">
                      <span className="font-semibold text-slate-900">{ccy}</span>
                      <span
                        className={
                          totals.balanced ? 'text-emerald-700 font-semibold' : 'text-red-700 font-semibold'
                        }
                      >
                        Dr {totals.totalDebits} = Cr {totals.totalCredits}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="p-5 bg-white rounded-2xl border border-slate-200">
              <div className="text-xs text-slate-500">Snapshot Reconciliation</div>
              <div
                className={`text-base font-bold mt-1.5 ${
                  reconciliation?.matched ?? true ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                {reconciliation
                  ? reconciliation.matched
                    ? 'Reconciled (0 Discrepancies)'
                    : `${reconciliation.discrepancies.length} Discrepancies`
                  : 'Checking...'}
              </div>
              <div className="text-xs text-slate-500 mt-1 tabular-nums">
                {reconciliation
                  ? `Relational ${reconciliation.relationalAccountCount}/${reconciliation.relationalEntryCount}/${reconciliation.relationalLineCount} vs Snapshot ${reconciliation.snapshotAccountCount}/${reconciliation.snapshotEntryCount}/${reconciliation.snapshotLineCount}`
                  : 'Comparing PostgreSQL tables against snapshot'}
              </div>
            </div>
          </div>

          {reconciliation && !reconciliation.matched && reconciliation.discrepancies.length > 0 && (
            <div className="p-4 rounded-xl border border-red-200 bg-red-50 text-xs text-red-900 space-y-1">
              <div className="font-semibold">Reconciliation Discrepancies</div>
              {reconciliation.discrepancies.map((d, idx) => (
                <div key={`${d.scope}-${d.id}-${idx}`}>
                  {d.scope} ({d.id}): {d.reason}
                </div>
              ))}
            </div>
          )}

          <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <h2 className="text-base font-semibold text-slate-900">
                Chart of Accounts ({filteredLedgerAccounts.length})
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="search"
                  aria-label="Filter chart of accounts"
                  value={ledgerAccountQuery}
                  onChange={(e) => setLedgerAccountQuery(e.target.value)}
                  placeholder="Filter code or name..."
                  className="px-3 py-2 min-h-[38px] text-xs border border-slate-300 rounded-lg"
                />
                <select
                  aria-label="Filter accounts by currency"
                  value={ledgerCurrencyFilter}
                  onChange={(e) => setLedgerCurrencyFilter(e.target.value)}
                  className="px-3 py-2 min-h-[38px] text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="ALL">All Currencies</option>
                  {Array.from(new Set(displayedLedgerAccounts.map((a) => a.currency))).map((ccy) => (
                    <option key={ccy} value={ccy}>
                      {ccy}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() =>
                    triggerCsvDownload(
                      `looma-ledger-accounts-${new Date().toISOString().slice(0, 10)}.csv`,
                      buildLedgerAccountsCsv(filteredLedgerAccounts)
                    )
                  }
                  className="px-3 py-2 min-h-[38px] text-xs font-semibold text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export CSV
                </button>
              </div>
            </div>
            <div className="divide-y divide-slate-100">
              {filteredLedgerAccounts.map((la) => (
                <div
                  key={la.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="font-mono font-semibold text-slate-900">{la.code}</div>
                    <div className="text-slate-500">
                      {la.name} · {la.accountClass} ({la.currency})
                    </div>
                  </div>
                  <div className="flex items-center gap-4 font-mono tabular-nums">
                    <span className="text-slate-500">Dr {la.formattedDebits}</span>
                    <span className="text-slate-500">Cr {la.formattedCredits}</span>
                    <span className="font-bold text-slate-900">{la.formattedPosted}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-slate-900">
                  Journal Entries ({filteredJournalEntries.length})
                </h2>
                <input
                  type="search"
                  aria-label="Filter journal entries"
                  value={journalQuery}
                  onChange={(e) => setJournalQuery(e.target.value)}
                  placeholder="Search entry or tx ID..."
                  className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div className="space-y-2 max-h-96 overflow-y-auto">
                {filteredJournalEntries.map((je) => (
                  <button
                    key={je.id}
                    type="button"
                    onClick={() => setSelectedEntryId(je.id)}
                    className={`w-full text-left p-3.5 rounded-xl border transition-colors ${
                      inspectedEntry?.id === je.id
                        ? 'border-blue-600 bg-blue-50/50'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex justify-between text-xs font-mono tabular-nums">
                      <span className="font-semibold text-slate-900">{je.entryNumber}</span>
                      <span className="font-semibold text-blue-700">{je.formattedTotal}</span>
                    </div>
                    <div className="text-xs text-slate-600 mt-1">{je.description}</div>
                    <div className="text-[11px] text-slate-400 font-mono mt-1 tabular-nums">
                      {je.transactionId} · {je.accountingPeriodCode} ·{' '}
                      {new Date(je.postedAt).toLocaleString()}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-slate-900">Entry Lines</h2>
                {inspectedEntry && (
                  <span className="text-xs font-mono text-slate-500">{inspectedEntry.entryNumber}</span>
                )}
              </div>
              {inspectedEntry ? (
                <div className="space-y-3">
                  <div className="text-[11px] font-mono text-slate-500 break-all bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                    Hash: {inspectedEntry.immutableHash}
                  </div>
                  <div className="divide-y divide-slate-100 text-xs">
                    {inspectedEntry.lines.map((line) => (
                      <div key={line.id} className="py-2.5 flex justify-between gap-3">
                        <div>
                          <div className="font-mono font-semibold text-slate-900">{line.accountCode}</div>
                          <div className="text-slate-500">{line.lineMemo}</div>
                        </div>
                        <div className="text-right font-mono tabular-nums shrink-0">
                          <div className="font-semibold">{line.direction}</div>
                          <div className="text-blue-700">{line.formattedAmount}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="text-xs text-slate-500">
                  Select a journal entry to inspect debit and credit lines.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 3. SETTLEMENTS (/admin/settlements) */}
      {subRoute === '/admin/settlements' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-5 bg-white rounded-2xl border border-slate-200">
              <div className="text-xs text-slate-500">Total Payout Settlements</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1.5">
                {snapshot.payouts.length}
              </div>
              <div className="text-xs text-slate-500 mt-1 tabular-nums">
                {
                  snapshot.payouts.filter(
                    (p) => p.status === 'SUCCEEDED' || p.status === 'SETTLED' || p.status === 'COMPLETED'
                  ).length
                }{' '}
                settled ·{' '}
                {
                  snapshot.payouts.filter(
                    (p) => p.status !== 'SUCCEEDED' && p.status !== 'SETTLED' && p.status !== 'COMPLETED'
                  ).length
                }{' '}
                pending/other
              </div>
            </div>
            <div className="p-5 bg-white rounded-2xl border border-slate-200">
              <div className="text-xs text-slate-500">Dual Approval Queue</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1.5">
                {pendingPayouts.length}
              </div>
              <div className="text-xs text-slate-500 mt-1">Awaiting second approver or admin release</div>
            </div>
            <div className="p-5 bg-white rounded-2xl border border-slate-200">
              <div className="text-xs text-slate-500">Settlement Payable Accounts</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1.5">
                {displayedLedgerAccounts.filter((la) => la.code.includes('SETTLEMENT')).length}
              </div>
              <div className="text-xs text-slate-500 mt-1">System clearing &amp; settlement ledgers</div>
            </div>
          </div>

          <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <h2 className="text-base font-semibold text-slate-900">
                Payout &amp; Settlement Transfers ({filteredPayouts.length})
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="search"
                  aria-label="Search payouts"
                  value={payoutQuery}
                  onChange={(e) => setPayoutQuery(e.target.value)}
                  placeholder="Search destination or ID..."
                  className="px-3 py-2 min-h-[38px] text-xs border border-slate-300 rounded-lg"
                />
                <select
                  aria-label="Filter payouts by status"
                  value={payoutStatusFilter}
                  onChange={(e) => setPayoutStatusFilter(e.target.value)}
                  className="px-3 py-2 min-h-[38px] text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="PENDING">Pending Approval</option>
                  <option value="SETTLED">Settled</option>
                  <option value="CANCELLED">Rejected / Cancelled</option>
                </select>
                <button
                  type="button"
                  onClick={() =>
                    triggerCsvDownload(
                      `looma-payouts-${new Date().toISOString().slice(0, 10)}.csv`,
                      buildPayoutsCsv(filteredPayouts)
                    )
                  }
                  className="px-3 py-2 min-h-[38px] text-xs font-semibold text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export CSV
                </button>
              </div>
            </div>
            {filteredPayouts.length === 0 ? (
              <p className="text-sm text-slate-500">No payouts match the current filter.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredPayouts.map((p) => {
                  const isPending =
                    p.status === 'PENDING_APPROVAL' || p.approvalStatus === 'AWAITING_SECOND_APPROVER';
                  return (
                    <div key={p.id} className="py-3.5 space-y-2.5 text-xs">
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                        <div className="space-y-0.5">
                          <div className="font-semibold text-sm text-slate-900">
                            {p.destinationName} · {p.destinationProvider}
                          </div>
                          <div className="text-slate-500 font-mono">
                            {p.id} · {p.destinationType} ({p.destinationAccountMasked}) · {p.approvalStatus}
                            {p.approvedBy ? ` · ${p.approvedBy}` : ''}
                          </div>
                        </div>
                        <div className="text-left sm:text-right font-mono tabular-nums shrink-0">
                          <div className="text-sm font-bold text-slate-900">{p.formattedAmount}</div>
                          <div className="text-slate-500">
                            {p.status} · {new Date(p.createdAt).toLocaleDateString()}
                          </div>
                        </div>
                      </div>
                      {isPending && (
                        <div className="flex flex-col sm:flex-row gap-2 pt-1">
                          <input
                            type="text"
                            aria-label={`Rejection reason for ${p.id}`}
                            placeholder="Optional rejection reason..."
                            value={payoutRejectReasons[p.id] || ''}
                            onChange={(e) =>
                              setPayoutRejectReasons((prev) => ({ ...prev, [p.id]: e.target.value }))
                            }
                            className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                          />
                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() => void handleDecidePayout(p.id, 'APPROVE')}
                            className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-60 whitespace-nowrap"
                          >
                            Approve &amp; Settle
                          </button>
                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() => void handleDecidePayout(p.id, 'REJECT')}
                            className="px-3.5 py-2 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg disabled:opacity-60 whitespace-nowrap"
                          >
                            Reject
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Settlement Ledger Balances</h2>
            <div className="divide-y divide-slate-100">
              {displayedLedgerAccounts
                .filter((la) => la.code.includes('SETTLEMENT') || la.code.includes('CLEARING'))
                .map((la) => (
                  <div
                    key={la.id}
                    className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs"
                  >
                    <div>
                      <div className="font-mono font-semibold text-slate-900">{la.code}</div>
                      <div className="text-slate-500">
                        {la.name} ({la.currency})
                      </div>
                    </div>
                    <div className="flex items-center gap-4 font-mono tabular-nums">
                      <span className="text-slate-500">Dr {la.formattedDebits}</span>
                      <span className="text-slate-500">Cr {la.formattedCredits}</span>
                      <span className="font-bold text-slate-900">{la.formattedPosted}</span>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* 4. RECONCILIATION (/admin/reconciliation) */}
      {subRoute === '/admin/reconciliation' && (
        <div className="space-y-6">
          <div className="p-5 bg-white rounded-2xl border border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="text-xs text-slate-500">Snapshot vs Authoritative Ledger Parity</div>
              <div
                className={`text-lg font-bold mt-1 ${
                  reconciliation?.matched ?? true ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                {reconciliation
                  ? reconciliation.matched
                    ? 'Matched (0 Discrepancies)'
                    : `${reconciliation.discrepancies.length} Discrepancies Found`
                  : ledgerLoading
                  ? 'Running comparison...'
                  : 'Ready to reconcile'}
              </div>
              {reconciliation && (
                <div className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                  Last checked: {new Date(reconciliation.checkedAt).toLocaleString()} · Source:{' '}
                  {reconciliation.source}
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
              <button
                type="button"
                onClick={() =>
                  triggerCsvDownload(
                    `looma-reconciliation-${new Date().toISOString().slice(0, 10)}.csv`,
                    buildReconciliationCsv(reconciliation, displayedIntegrity)
                  )
                }
                className="px-3.5 py-2.5 min-h-[42px] text-xs font-semibold text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-xl inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
              <button
                type="button"
                disabled={reconcileLoading}
                onClick={handleRunReconcile}
                className="px-4 py-2.5 min-h-[42px] text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-xl inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${reconcileLoading ? 'animate-spin' : ''}`} />
                <span>{reconcileLoading ? 'Reconciling...' : 'Run Reconciliation'}</span>
              </button>
            </div>
          </div>

          {reconciliation && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-5 bg-white rounded-2xl border border-slate-200">
                <div className="text-xs text-slate-500">Ledger Accounts Parity</div>
                <div className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-1.5">
                  {reconciliation.relationalAccountCount} / {reconciliation.snapshotAccountCount}
                </div>
                <div className="text-xs text-slate-500 mt-1">Relational vs Snapshot</div>
              </div>
              <div className="p-5 bg-white rounded-2xl border border-slate-200">
                <div className="text-xs text-slate-500">Journal Entries Parity</div>
                <div className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-1.5">
                  {reconciliation.relationalEntryCount} / {reconciliation.snapshotEntryCount}
                </div>
                <div className="text-xs text-slate-500 mt-1">Relational vs Snapshot</div>
              </div>
              <div className="p-5 bg-white rounded-2xl border border-slate-200">
                <div className="text-xs text-slate-500">Journal Lines Parity</div>
                <div className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-1.5">
                  {reconciliation.relationalLineCount} / {reconciliation.snapshotLineCount}
                </div>
                <div className="text-xs text-slate-500 mt-1">Relational vs Snapshot</div>
              </div>
            </div>
          )}

          <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Currency Trial Balance Parity</h2>
            {Object.entries(reconciliation?.currencyTotals ?? displayedIntegrity.currenciesVerified ?? {})
              .length === 0 ? (
              <p className="text-sm text-slate-500">No currency entries posted yet.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {Object.entries(reconciliation?.currencyTotals ?? {}).length > 0
                  ? Object.entries(reconciliation!.currencyTotals).map(([ccy, row]) => (
                      <div
                        key={ccy}
                        className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs font-mono tabular-nums"
                      >
                        <div className="font-semibold text-slate-900">
                          {ccy} · {row.entryCount} entries ({row.lineCount} lines)
                        </div>
                        <div
                          className={
                            row.balanced ? 'text-emerald-700 font-semibold' : 'text-red-700 font-semibold'
                          }
                        >
                          Dr {row.totalDebitsMinor} = Cr {row.totalCreditsMinor} ·{' '}
                          {row.balanced ? 'Balanced' : 'Unbalanced'}
                        </div>
                      </div>
                    ))
                  : Object.entries(displayedIntegrity.currenciesVerified || {}).map(([ccy, row]) => (
                      <div
                        key={ccy}
                        className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs font-mono tabular-nums"
                      >
                        <div className="font-semibold text-slate-900">{ccy}</div>
                        <div
                          className={
                            row.balanced ? 'text-emerald-700 font-semibold' : 'text-red-700 font-semibold'
                          }
                        >
                          Dr {row.totalDebits} = Cr {row.totalCredits} ·{' '}
                          {row.balanced ? 'Balanced' : 'Unbalanced'}
                        </div>
                      </div>
                    ))}
              </div>
            )}
          </div>

          {reconciliation && !reconciliation.matched && reconciliation.discrepancies.length > 0 && (
            <div className="p-5 rounded-2xl border border-red-200 bg-red-50 text-xs text-red-900 space-y-2">
              <div className="font-semibold text-sm">Detected Discrepancies</div>
              {reconciliation.discrepancies.map((d, idx) => (
                <div key={`${d.scope}-${d.id}-${idx}`} className="font-mono">
                  [{d.scope}] {d.id}: {d.reason}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 5. VERIFICATION QUEUE (/admin/kyc) */}
      {subRoute === '/admin/kyc' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white rounded-2xl border border-slate-200 px-5 py-3.5">
            <div className="text-xs font-medium text-slate-600">Filter Verification Cases</div>
            <div className="flex flex-wrap gap-2">
              {['ALL', 'IN_REVIEW', 'APPROVED', 'REJECTED'].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setKycStatusFilter(st)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                    kycStatusFilter === st
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {st === 'ALL' ? 'All Cases' : st.replace('_', ' ')}
                </button>
              ))}
            </div>
          </div>

          <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900">
                Business Verification (KYB) Queue
              </h2>
              <span className="text-xs text-slate-500 tabular-nums">
                {filteredKybCases.length} submissions
              </span>
            </div>
            {filteredKybCases.length === 0 ? (
              <p className="text-sm text-slate-500">No business KYB submissions match this filter.</p>
            ) : (
              <div className="space-y-3">
                {filteredKybCases.map((kb) => (
                  <div key={kb.id} className="p-4 rounded-xl border border-slate-200 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-sm text-slate-900">{kb.legalName}</span>
                        <span className="text-xs text-slate-500 ml-2">
                          {kb.submittedByName} ({kb.submittedByEmail})
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-mono font-semibold text-slate-700">
                          {kb.entityType} · {kb.status}
                        </span>
                        <button
                          type="button"
                          aria-label={`View KYB dossier for ${kb.legalName}`}
                          onClick={() => setViewedVerificationCase({ kind: 'kyb', id: kb.id })}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          View
                        </button>
                      </div>
                    </div>
                    <div className="text-xs text-slate-600 space-y-0.5">
                      <div>
                        Reg: {kb.registrationNumber} · TIN: {kb.taxId} · Country: {kb.countryCode}
                      </div>
                      <div>
                        UBO: {kb.beneficialOwnerName} ({kb.beneficialOwnerOwnershipPct}%) · ID{' '}
                        {kb.beneficialOwnerIdMasked}
                      </div>
                      <div className="text-slate-500">{kb.registeredAddress}</div>
                    </div>
                    {kb.status === 'IN_REVIEW' ? (
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          aria-label={`KYB review notes for ${kb.legalName}`}
                          placeholder="Compliance review notes..."
                          value={kybNotesByCase[kb.id] || ''}
                          onChange={(e) =>
                            setKybNotesByCase((prev) => ({ ...prev, [kb.id]: e.target.value }))
                          }
                          className="flex-1 px-3 py-2 min-h-[40px] text-xs border border-slate-300 rounded-lg"
                        />
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() => void handleReviewKyb(kb.id, 'APPROVED')}
                          className="px-4 py-2 min-h-[40px] text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-60"
                        >
                          Approve KYB
                        </button>
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() => void handleReviewKyb(kb.id, 'REJECTED')}
                          className="px-4 py-2 min-h-[40px] text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg disabled:opacity-60"
                        >
                          Reject KYB
                        </button>
                      </div>
                    ) : (
                      <div className="text-xs text-slate-500">
                        {kb.reviewerNotes ? `Notes: ${kb.reviewerNotes}` : 'Reviewed'}{' '}
                        {kb.decidedAt ? `· ${new Date(kb.decidedAt).toLocaleString()}` : ''}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900">
                Personal Identity Verification (KYC) Queue
              </h2>
              <span className="text-xs text-slate-500 tabular-nums">
                {filteredKycCases.length} submissions
              </span>
            </div>
            {filteredKycCases.length === 0 ? (
              <p className="text-sm text-slate-500">No personal KYC submissions match this filter.</p>
            ) : (
              <div className="space-y-3">
                {filteredKycCases.map((kc) => (
                  <div key={kc.id} className="p-4 rounded-xl border border-slate-200 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-sm text-slate-900">{kc.userFullName}</span>
                        <span className="text-xs text-slate-500 ml-2">{kc.userEmail}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-mono font-semibold text-slate-700">
                          {kc.requestedTier} · {kc.status}
                        </span>
                        <button
                          type="button"
                          aria-label={`View KYC dossier for ${kc.userFullName}`}
                          onClick={() => setViewedVerificationCase({ kind: 'kyc', id: kc.id })}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          View
                        </button>
                      </div>
                    </div>
                    <div className="text-xs text-slate-600">
                      {kc.idDocumentType} ({kc.idDocumentNumberMasked})
                    </div>
                    {kc.status === 'IN_REVIEW' ? (
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          aria-label={`KYC review notes for ${kc.userFullName}`}
                          placeholder="Compliance review notes..."
                          value={kycNotesByCase[kc.id] || ''}
                          onChange={(e) =>
                            setKycNotesByCase((prev) => ({ ...prev, [kc.id]: e.target.value }))
                          }
                          className="flex-1 px-3 py-2 min-h-[40px] text-xs border border-slate-300 rounded-lg"
                        />
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() => void handleReviewKyc(kc.id, 'APPROVED')}
                          className="px-4 py-2 min-h-[40px] text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-60"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() => void handleReviewKyc(kc.id, 'REJECTED')}
                          className="px-4 py-2 min-h-[40px] text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg disabled:opacity-60"
                        >
                          Reject
                        </button>
                      </div>
                    ) : (
                      <div className="text-xs text-slate-500">
                        {kc.reviewerNotes ? `Notes: ${kc.reviewerNotes}` : 'Reviewed'}{' '}
                        {kc.decidedAt ? `· ${new Date(kc.decidedAt).toLocaleString()}` : ''}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {viewedVerificationCase && (() => {
            if (viewedVerificationCase.kind === 'kyb') {
              const kb = (snapshot.kybCases || []).find((c) => c.id === viewedVerificationCase.id);
              if (!kb) return null;
              const linkedBusiness = snapshot.businesses.find((b) => b.id === kb.businessId);
              const linkedUser = snapshot.users.find((u) => u.id === kb.userId);
              const relatedAlerts = snapshot.riskAlerts.filter(
                (r) => r.subjectId === kb.businessId || r.subjectId === kb.userId
              );
              const relatedAudit = snapshot.auditLogs
                .filter((a) => a.resourceId === kb.id || a.resourceId === kb.businessId)
                .slice(0, 6);
              const safeWebsite = getSafeHttpUrl(kb.websiteUrl);
              const statusTone =
                kb.status === 'APPROVED'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : kb.status === 'REJECTED'
                    ? 'bg-red-50 text-red-800 border-red-200'
                    : 'bg-amber-50 text-amber-800 border-amber-200';

              return (
                <div
                  className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
                  onClick={() => setViewedVerificationCase(null)}
                >
                  <div
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="kyb-detail-title"
                    className="w-full max-w-2xl max-h-[88vh] overflow-y-auto bg-white rounded-2xl border border-slate-200 shadow-xl"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="sticky top-0 z-10 bg-white border-b border-slate-200 px-6 py-4 flex items-start justify-between gap-4">
                      <div>
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                          Business Verification (KYB) Dossier
                        </div>
                        <h3 id="kyb-detail-title" className="text-lg font-bold text-slate-900 mt-0.5">
                          {kb.legalName}
                        </h3>
                        <div className="flex flex-wrap items-center gap-2 mt-1.5 text-xs">
                          <span className={`px-2 py-0.5 rounded-md border font-semibold ${statusTone}`}>
                            {kb.status}
                          </span>
                          <span className="font-mono text-slate-500">{kb.id}</span>
                          <span className="text-slate-400">·</span>
                          <span className="text-slate-600">{kb.entityType}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-label="Close KYB details"
                        onClick={() => setViewedVerificationCase(null)}
                        className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="p-6 space-y-5 text-xs">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200">
                        <div>
                          <div className="text-slate-500">Legal Entity Name</div>
                          <div className="font-semibold text-slate-900 mt-0.5">{kb.legalName}</div>
                        </div>
                        <div>
                          <div className="text-slate-500">Entity Type</div>
                          <div className="font-semibold text-slate-900 mt-0.5">{kb.entityType}</div>
                        </div>
                        <div>
                          <div className="text-slate-500">Registration Number</div>
                          <div className="font-mono font-semibold text-slate-900 mt-0.5">
                            {kb.registrationNumber}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-500">Tax Identification Number (TIN)</div>
                          <div className="font-mono font-semibold text-slate-900 mt-0.5">{kb.taxId}</div>
                        </div>
                        <div>
                          <div className="text-slate-500">Jurisdiction / Country</div>
                          <div className="font-semibold text-slate-900 mt-0.5">{kb.countryCode}</div>
                        </div>
                        <div>
                          <div className="text-slate-500">Incorporation Document Ref</div>
                          <div className="font-mono text-slate-900 mt-0.5">
                            {kb.incorporationDocumentRef || 'Not provided'}
                          </div>
                        </div>
                        <div className="sm:col-span-2">
                          <div className="text-slate-500">Registered Address</div>
                          <div className="text-slate-900 mt-0.5">{kb.registeredAddress}</div>
                        </div>
                        <div className="sm:col-span-2">
                          <div className="text-slate-500">Business Website</div>
                          <div className="mt-0.5">
                            {safeWebsite ? (
                              <a
                                href={safeWebsite}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-blue-600 hover:underline break-all"
                              >
                                {safeWebsite}
                              </a>
                            ) : (
                              <span className="text-slate-900">{kb.websiteUrl || 'Not provided'}</span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="p-4 rounded-xl border border-slate-200 space-y-2.5">
                        <div className="font-semibold text-slate-900">Ultimate Beneficial Owner (UBO)</div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <div className="text-slate-500">Full Name</div>
                            <div className="font-semibold text-slate-900 mt-0.5">
                              {kb.beneficialOwnerName}
                            </div>
                          </div>
                          <div>
                            <div className="text-slate-500">Ownership Share</div>
                            <div className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
                              {kb.beneficialOwnerOwnershipPct}%
                            </div>
                          </div>
                          <div>
                            <div className="text-slate-500">Beneficial Owner ID (Masked)</div>
                            <div className="font-mono text-slate-900 mt-0.5">
                              {kb.beneficialOwnerIdMasked}
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="p-4 rounded-xl border border-slate-200 space-y-2.5">
                        <div className="font-semibold text-slate-900">Submitter &amp; Merchant Record</div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <div className="text-slate-500">Submitted By</div>
                            <div className="text-slate-900 mt-0.5">
                              {kb.submittedByName} ({kb.submittedByEmail})
                            </div>
                            <div className="font-mono text-[11px] text-slate-500 mt-0.5">{kb.userId}</div>
                          </div>
                          <div>
                            <div className="text-slate-500">Submitted At</div>
                            <div className="text-slate-900 mt-0.5 tabular-nums">
                              {new Date(kb.submittedAt).toLocaleString()}
                            </div>
                            {kb.decidedAt && (
                              <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                                Decided: {new Date(kb.decidedAt).toLocaleString()}
                              </div>
                            )}
                          </div>
                          <div>
                            <div className="text-slate-500">Merchant Business ID</div>
                            <div className="font-mono text-slate-900 mt-0.5">{kb.businessId}</div>
                            {linkedBusiness?.connectMerchantId && (
                              <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                                Connect: {linkedBusiness.connectMerchantId}
                              </div>
                            )}
                          </div>
                          <div>
                            <div className="text-slate-500">Merchant Account Status</div>
                            <div className="text-slate-900 mt-0.5">
                              {linkedBusiness
                                ? `${linkedBusiness.status} · KYB ${linkedBusiness.kybStatus} · Payout ${linkedBusiness.payoutDestinationVerified ? 'Verified' : 'Unverified'}`
                                : 'Merchant record unavailable'}
                            </div>
                            {linkedUser && (
                              <div className="text-[11px] text-slate-500 mt-0.5">
                                Owner MFA: {linkedUser.mfaEnabled ? 'Enabled' : 'Disabled'} · Status{' '}
                                {linkedUser.status}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      {relatedAlerts.length > 0 && (
                        <div className="p-4 rounded-xl border border-amber-200 bg-amber-50/50 space-y-2">
                          <div className="font-semibold text-amber-900">
                            Related Risk Alerts ({relatedAlerts.length})
                          </div>
                          {relatedAlerts.map((alert) => (
                            <div key={alert.id} className="text-amber-900">
                              <span className="font-mono font-semibold">{alert.ruleCode}</span> ·{' '}
                              {alert.severity} · {alert.status} — {alert.summary}
                            </div>
                          ))}
                        </div>
                      )}

                      {relatedAudit.length > 0 && (
                        <div className="p-4 rounded-xl border border-slate-200 space-y-2">
                          <div className="font-semibold text-slate-900">
                            Audit History ({relatedAudit.length})
                          </div>
                          <div className="divide-y divide-slate-100">
                            {relatedAudit.map((entry) => (
                              <div key={entry.id} className="py-1.5 flex items-center justify-between gap-2">
                                <div>
                                  <span className="font-mono font-semibold text-slate-800">
                                    {entry.action}
                                  </span>
                                  <span className="text-slate-500 ml-2">{entry.actorName}</span>
                                </div>
                                <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                                  {new Date(entry.createdAt).toLocaleString()}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="p-4 rounded-xl border border-slate-200 space-y-3">
                        <div className="font-semibold text-slate-900">Compliance Decision</div>
                        {kb.status === 'IN_REVIEW' ? (
                          <div className="flex flex-col sm:flex-row gap-2">
                            <input
                              type="text"
                              aria-label={`Modal KYB review notes for ${kb.legalName}`}
                              placeholder="Compliance review notes..."
                              value={kybNotesByCase[kb.id] || ''}
                              onChange={(e) =>
                                setKybNotesByCase((prev) => ({ ...prev, [kb.id]: e.target.value }))
                              }
                              className="flex-1 px-3 py-2 min-h-[40px] text-xs border border-slate-300 rounded-lg"
                            />
                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() => void handleReviewKyb(kb.id, 'APPROVED')}
                              className="px-4 py-2 min-h-[40px] text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-60"
                            >
                              Approve KYB
                            </button>
                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() => void handleReviewKyb(kb.id, 'REJECTED')}
                              className="px-4 py-2 min-h-[40px] text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg disabled:opacity-60"
                            >
                              Reject KYB
                            </button>
                          </div>
                        ) : (
                          <div className="text-slate-600 space-y-1">
                            <div>
                              Decision: <span className="font-semibold text-slate-900">{kb.status}</span>
                            </div>
                            <div>Notes: {kb.reviewerNotes || 'No notes recorded'}</div>
                            {kb.decidedAt && (
                              <div className="text-slate-500 tabular-nums">
                                Decided at {new Date(kb.decidedAt).toLocaleString()}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            }

            const kc = (snapshot.kycCases || []).find((c) => c.id === viewedVerificationCase.id);
            if (!kc) return null;
            const linkedUser = snapshot.users.find((u) => u.id === kc.userId);
            const userAccounts = snapshot.accounts.filter(
              (a) => a.ownerType === 'USER' && a.ownerId === kc.userId
            );
            const relatedAlerts = snapshot.riskAlerts.filter((r) => r.subjectId === kc.userId);
            const relatedAudit = snapshot.auditLogs
              .filter((a) => a.resourceId === kc.id || a.resourceId === kc.userId)
              .slice(0, 6);
            const statusTone =
              kc.status === 'APPROVED'
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : kc.status === 'REJECTED'
                  ? 'bg-red-50 text-red-800 border-red-200'
                  : 'bg-amber-50 text-amber-800 border-amber-200';

            return (
              <div
                className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
                onClick={() => setViewedVerificationCase(null)}
              >
                <div
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="kyc-detail-title"
                  className="w-full max-w-2xl max-h-[88vh] overflow-y-auto bg-white rounded-2xl border border-slate-200 shadow-xl"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="sticky top-0 z-10 bg-white border-b border-slate-200 px-6 py-4 flex items-start justify-between gap-4">
                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        Personal Identity Verification (KYC) Dossier
                      </div>
                      <h3 id="kyc-detail-title" className="text-lg font-bold text-slate-900 mt-0.5">
                        {kc.userFullName}
                      </h3>
                      <div className="flex flex-wrap items-center gap-2 mt-1.5 text-xs">
                        <span className={`px-2 py-0.5 rounded-md border font-semibold ${statusTone}`}>
                          {kc.status}
                        </span>
                        <span className="font-mono text-slate-500">{kc.id}</span>
                        <span className="text-slate-400">·</span>
                        <span className="font-mono text-slate-600">{kc.requestedTier}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label="Close KYC details"
                      onClick={() => setViewedVerificationCase(null)}
                      className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="p-6 space-y-5 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200">
                      <div>
                        <div className="text-slate-500">Identity Document Type</div>
                        <div className="font-semibold text-slate-900 mt-0.5">{kc.idDocumentType}</div>
                      </div>
                      <div>
                        <div className="text-slate-500">Document Number (Masked)</div>
                        <div className="font-mono font-semibold text-slate-900 mt-0.5">
                          {kc.idDocumentNumberMasked}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500">Requested Verification Tier</div>
                        <div className="font-mono font-semibold text-slate-900 mt-0.5">
                          {kc.requestedTier}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500">Tax Identification Number (TIN)</div>
                        <div className="font-mono text-slate-900 mt-0.5">
                          {kc.tinNumber || 'Not provided'}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500">Submitted At</div>
                        <div className="text-slate-900 mt-0.5 tabular-nums">
                          {new Date(kc.submittedAt).toLocaleString()}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500">Looma Social Badge</div>
                        <div className="text-slate-900 mt-0.5">
                          {kc.socialBadgePresent
                            ? 'Present (does not satisfy financial KYC)'
                            : 'Not present'}
                        </div>
                      </div>
                    </div>

                    <div className="p-4 rounded-xl border border-slate-200 space-y-2.5">
                      <div className="font-semibold text-slate-900">Applicant Profile &amp; Accounts</div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <div className="text-slate-500">Full Name &amp; Email</div>
                          <div className="font-semibold text-slate-900 mt-0.5">{kc.userFullName}</div>
                          <div className="text-slate-600 mt-0.5">{kc.userEmail}</div>
                        </div>
                        <div>
                          <div className="text-slate-500">User ID</div>
                          <div className="font-mono text-slate-900 mt-0.5">{kc.userId}</div>
                          {linkedUser && (
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {linkedUser.accountType} · {linkedUser.countryCode} · Status{' '}
                              {linkedUser.status}
                            </div>
                          )}
                        </div>
                        {linkedUser && (
                          <>
                            <div>
                              <div className="text-slate-500">Phone</div>
                              <div className="text-slate-900 mt-0.5">{linkedUser.phone || 'Not set'}</div>
                            </div>
                            <div>
                              <div className="text-slate-500">Security Controls</div>
                              <div className="text-slate-900 mt-0.5">
                                MFA {linkedUser.mfaEnabled ? 'Enabled' : 'Disabled'} · Passkey{' '}
                                {linkedUser.passkeyRegistered ? 'Registered' : 'Not registered'}
                              </div>
                            </div>
                          </>
                        )}
                        {userAccounts.length > 0 && (
                          <div className="sm:col-span-2">
                            <div className="text-slate-500">Linked Personal Wallets</div>
                            <div className="text-slate-900 mt-0.5 font-mono">
                              {userAccounts
                                .map((acc) => `${acc.currency} (${acc.balance.formattedAvailable} · ${acc.status})`)
                                .join(' · ')}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    {relatedAlerts.length > 0 && (
                      <div className="p-4 rounded-xl border border-amber-200 bg-amber-50/50 space-y-2">
                        <div className="font-semibold text-amber-900">
                          Related Risk Alerts ({relatedAlerts.length})
                        </div>
                        {relatedAlerts.map((alert) => (
                          <div key={alert.id} className="text-amber-900">
                            <span className="font-mono font-semibold">{alert.ruleCode}</span> ·{' '}
                            {alert.severity} · {alert.status} — {alert.summary}
                          </div>
                        ))}
                      </div>
                    )}

                    {relatedAudit.length > 0 && (
                      <div className="p-4 rounded-xl border border-slate-200 space-y-2">
                        <div className="font-semibold text-slate-900">
                          Audit History ({relatedAudit.length})
                        </div>
                        <div className="divide-y divide-slate-100">
                          {relatedAudit.map((entry) => (
                            <div key={entry.id} className="py-1.5 flex items-center justify-between gap-2">
                              <div>
                                <span className="font-mono font-semibold text-slate-800">
                                  {entry.action}
                                </span>
                                <span className="text-slate-500 ml-2">{entry.actorName}</span>
                              </div>
                              <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                                {new Date(entry.createdAt).toLocaleString()}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="p-4 rounded-xl border border-slate-200 space-y-3">
                      <div className="font-semibold text-slate-900">Compliance Decision</div>
                      {kc.status === 'IN_REVIEW' ? (
                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            aria-label={`Modal KYC review notes for ${kc.userFullName}`}
                            placeholder="Compliance review notes..."
                            value={kycNotesByCase[kc.id] || ''}
                            onChange={(e) =>
                              setKycNotesByCase((prev) => ({ ...prev, [kc.id]: e.target.value }))
                            }
                            className="flex-1 px-3 py-2 min-h-[40px] text-xs border border-slate-300 rounded-lg"
                          />
                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() => void handleReviewKyc(kc.id, 'APPROVED')}
                            className="px-4 py-2 min-h-[40px] text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-60"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() => void handleReviewKyc(kc.id, 'REJECTED')}
                            className="px-4 py-2 min-h-[40px] text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg disabled:opacity-60"
                          >
                            Reject
                          </button>
                        </div>
                      ) : (
                        <div className="text-slate-600 space-y-1">
                          <div>
                            Decision: <span className="font-semibold text-slate-900">{kc.status}</span>
                          </div>
                          <div>Notes: {kc.reviewerNotes || 'No notes recorded'}</div>
                          {kc.decidedAt && (
                            <div className="text-slate-500 tabular-nums">
                              Decided at {new Date(kc.decidedAt).toLocaleString()}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* 6. COMPLIANCE OVERVIEW (/admin/compliance) */}
      {subRoute === '/admin/compliance' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white rounded-2xl border border-slate-200 px-5 py-3.5">
            <div className="flex flex-wrap gap-2">
              {onNavigate && (
                <>
                  <button
                    type="button"
                    onClick={() => onNavigate('/admin/kyc')}
                    className="px-3 py-1.5 text-xs font-semibold text-blue-700 border border-blue-200 hover:bg-blue-50 rounded-lg"
                  >
                    Open Verification Queue
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('/admin/risk')}
                    className="px-3 py-1.5 text-xs font-semibold text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg"
                  >
                    Open Risk Review
                  </button>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={() =>
                triggerCsvDownload(
                  `looma-compliance-register-${new Date().toISOString().slice(0, 10)}.csv`,
                  buildComplianceCsv(snapshot)
                )
              }
              className="px-3 py-1.5 text-xs font-semibold text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              Export Compliance CSV
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-5 bg-white rounded-2xl border border-slate-200">
              <div className="text-xs text-slate-500">Approved KYB Entities</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1.5">
                {(snapshot.kybCases || []).filter((k) => k.status === 'APPROVED').length}
              </div>
              <div className="text-xs text-slate-500 mt-1 tabular-nums">
                {(snapshot.kybCases || []).filter((k) => k.status === 'IN_REVIEW').length} pending review
              </div>
            </div>
            <div className="p-5 bg-white rounded-2xl border border-slate-200">
              <div className="text-xs text-slate-500">Approved Personal KYC</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1.5">
                {snapshot.kycCases.filter((k) => k.status === 'APPROVED').length}
              </div>
              <div className="text-xs text-slate-500 mt-1 tabular-nums">
                {snapshot.kycCases.filter((k) => k.status === 'IN_REVIEW').length} pending review
              </div>
            </div>
            <div className="p-5 bg-white rounded-2xl border border-slate-200">
              <div className="text-xs text-slate-500">MFA Enrollment</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1.5">
                {snapshot.users.filter((u) => u.mfaEnabled).length} / {snapshot.users.length}
              </div>
              <div className="text-xs text-slate-500 mt-1">Active accounts with MFA enabled</div>
            </div>
            <div className="p-5 bg-white rounded-2xl border border-slate-200">
              <div className="text-xs text-slate-500">Open Risk Flags</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1.5">
                {activeRiskCount}
              </div>
              <div className="text-xs text-slate-500 mt-1">Unresolved compliance alerts</div>
            </div>
          </div>

          <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900">
                Jurisdiction Regulatory &amp; KYC Rules
              </h2>
              <select
                aria-label="Filter jurisdictions by launch status"
                value={complianceMarketFilter}
                onChange={(e) => setComplianceMarketFilter(e.target.value)}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="ALL">All Markets</option>
                {MARKET_STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="divide-y divide-slate-100">
              {snapshot.countries
                .filter((c) => complianceMarketFilter === 'ALL' || c.launchStatus === complianceMarketFilter)
                .map((c) => (
                  <div key={c.countryCode} className="py-3.5 space-y-1 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-sm text-slate-900">
                        {c.countryName} ({c.countryCode}) · {c.operatingEntity}
                      </span>
                      <span className="font-mono font-semibold text-slate-700">{c.launchStatus}</span>
                    </div>
                    <div className="text-slate-600">{c.regulatoryConfiguration}</div>
                    <div className="text-slate-500">
                      Requirements: {c.kycRequirements.join(' · ') || 'Standard KYC'}
                    </div>
                  </div>
                ))}
            </div>
          </div>

          <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Recent Compliance Decisions</h2>
            {snapshot.auditLogs.filter(
              (log) =>
                log.action.includes('KYC') ||
                log.action.includes('KYB') ||
                log.action.includes('RISK') ||
                log.action.includes('COMPLIANCE')
            ).length === 0 ? (
              <p className="text-sm text-slate-500">No compliance review actions recorded yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 text-xs">
                {snapshot.auditLogs
                  .filter(
                    (log) =>
                      log.action.includes('KYC') ||
                      log.action.includes('KYB') ||
                      log.action.includes('RISK') ||
                      log.action.includes('COMPLIANCE')
                  )
                  .slice(0, 10)
                  .map((log) => (
                    <div
                      key={log.id}
                      className="py-2.5 flex flex-col sm:flex-row sm:justify-between gap-1"
                    >
                      <div>
                        <span className="font-mono font-semibold text-slate-900">{log.action}</span>
                        <span className="text-slate-500 ml-2">{log.actorName}</span>
                      </div>
                      <span className="font-mono text-slate-400 tabular-nums">
                        {new Date(log.createdAt).toLocaleString()}
                      </span>
                    </div>
                  ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 7. RISK REVIEW (/admin/risk) */}
      {subRoute === '/admin/risk' && (
        <div className="space-y-6">
          <form
            noValidate
            onSubmit={handleCreateRiskAlert}
            className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4"
          >
            <h2 className="text-base font-semibold text-slate-900">Open Risk Alert</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label htmlFor="risk-subject-type" className="block text-xs font-medium text-slate-700 mb-1">
                  Subject Type
                </label>
                <select
                  id="risk-subject-type"
                  value={riskSubjectType}
                  onChange={(e) => setRiskSubjectType(e.target.value as 'USER' | 'BUSINESS' | 'TRANSACTION')}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="USER">User</option>
                  <option value="BUSINESS">Business Merchant</option>
                  <option value="TRANSACTION">Transaction</option>
                </select>
              </div>
              <div>
                <label htmlFor="risk-subject-id" className="block text-xs font-medium text-slate-700 mb-1">
                  Subject Record
                </label>
                <select
                  id="risk-subject-id"
                  value={riskSubjectId}
                  onChange={(e) => setRiskSubjectId(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {riskSubjectType === 'USER' &&
                    snapshot.users.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.fullName} ({u.email})
                      </option>
                    ))}
                  {riskSubjectType === 'BUSINESS' &&
                    snapshot.businesses.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.legalEntityName}
                      </option>
                    ))}
                  {riskSubjectType === 'TRANSACTION' &&
                    snapshot.transactions.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.reference} · {t.formattedAmount}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label htmlFor="risk-rule-code" className="block text-xs font-medium text-slate-700 mb-1">
                  Rule Code
                </label>
                <input
                  id="risk-rule-code"
                  value={riskRuleCode}
                  onChange={(e) => setRiskRuleCode(e.target.value.toUpperCase())}
                  placeholder="VELOCITY_SPIKE"
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="risk-severity" className="block text-xs font-medium text-slate-700 mb-1">
                  Severity
                </label>
                <select
                  id="risk-severity"
                  value={riskSeverity}
                  onChange={(e) => setRiskSeverity(e.target.value as 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL')}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="LOW">LOW</option>
                  <option value="MEDIUM">MEDIUM</option>
                  <option value="HIGH">HIGH</option>
                  <option value="CRITICAL">CRITICAL</option>
                </select>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                aria-label="Risk alert summary"
                value={riskSummary}
                onChange={(e) => setRiskSummary(e.target.value)}
                placeholder="Describe anomalous pattern, KYC discrepancy, or compliance hold..."
                className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
              <button
                type="submit"
                disabled={busyAction === 'create_risk_alert'}
                className="px-4 py-2 min-h-[38px] text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-60 whitespace-nowrap"
              >
                {busyAction === 'create_risk_alert' ? 'Creating...' : 'Create Risk Alert'}
              </button>
            </div>
          </form>

          <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <h2 className="text-base font-semibold text-slate-900">
                Risk Cases ({filteredRiskAlerts.length})
              </h2>
              <div className="flex flex-wrap gap-2">
                <select
                  aria-label="Filter risk cases by status"
                  value={riskStatusFilter}
                  onChange={(e) => setRiskStatusFilter(e.target.value)}
                  className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="OPEN">OPEN</option>
                  <option value="INVESTIGATING">INVESTIGATING</option>
                  <option value="RESOLVED">RESOLVED</option>
                </select>
                <select
                  aria-label="Filter risk cases by severity"
                  value={riskSeverityFilter}
                  onChange={(e) => setRiskSeverityFilter(e.target.value)}
                  className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="ALL">All Severities</option>
                  <option value="CRITICAL">CRITICAL</option>
                  <option value="HIGH">HIGH</option>
                  <option value="MEDIUM">MEDIUM</option>
                  <option value="LOW">LOW</option>
                </select>
              </div>
            </div>
            <div className="space-y-3">
              {filteredRiskAlerts.length === 0 ? (
                <p className="text-sm text-slate-500">No risk cases match the current filters.</p>
              ) : (
                filteredRiskAlerts.map((ra) => (
                  <div key={ra.id} className="p-4 rounded-xl border border-slate-200 space-y-2.5">
                    <div className="flex flex-wrap justify-between gap-2 text-xs">
                      <span className="font-mono font-semibold text-slate-900">{ra.ruleCode}</span>
                      <span className="font-semibold text-slate-700">
                        {ra.severity} · {ra.status}
                      </span>
                    </div>
                    <div className="text-sm font-medium text-slate-900">{ra.subjectLabel}</div>
                    <p className="text-xs text-slate-600">{ra.summary}</p>
                    <div className="flex flex-wrap gap-2 pt-1">
                      {ra.status !== 'INVESTIGATING' && (
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() => void handleRiskAlertStatus(ra.id, 'INVESTIGATING')}
                          className="px-3.5 py-2 min-h-[38px] text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-60"
                        >
                          Investigate
                        </button>
                      )}
                      {ra.status !== 'RESOLVED' && (
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() => void handleRiskAlertStatus(ra.id, 'RESOLVED')}
                          className="px-3.5 py-2 min-h-[38px] text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-60"
                        >
                          Resolve Case
                        </button>
                      )}
                      {ra.status === 'RESOLVED' && (
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() => void handleRiskAlertStatus(ra.id, 'OPEN')}
                          className="px-3.5 py-2 min-h-[38px] text-xs font-semibold text-amber-800 bg-amber-50 rounded-lg disabled:opacity-60"
                        >
                          Reopen
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* 8. USERS (/admin/users) */}
      {subRoute === '/admin/users' && (
        <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <h2 className="text-base font-semibold text-slate-900">
              User Directory ({filteredUsers.length})
            </h2>
            <div className="flex flex-wrap gap-2">
              <input
                type="search"
                aria-label="Search users"
                value={userQuery}
                onChange={(e) => setUserQuery(e.target.value)}
                placeholder="Search name or email..."
                className="px-3.5 py-2 min-h-[38px] text-xs border border-slate-300 rounded-lg"
              />
              <select
                aria-label="Filter users by status"
                value={userStatusFilter}
                onChange={(e) => setUserStatusFilter(e.target.value)}
                className="px-3 py-2 min-h-[38px] text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="ALL">All Statuses</option>
                <option value="ACTIVE">ACTIVE</option>
                <option value="RESTRICTED">RESTRICTED</option>
                <option value="SUSPENDED">SUSPENDED</option>
              </select>
            </div>
          </div>
          <div className="divide-y divide-slate-100">
            {filteredUsers.map((u) => {
              const isSelf = u.id === snapshot.user.id;
              const draftRole = userRoleDrafts[u.id] ?? u.adminRole;
              return (
                <div
                  key={u.id}
                  className="py-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 text-sm"
                >
                  <div>
                    <div className="font-semibold text-slate-900">
                      {u.fullName}{' '}
                      {isSelf && (
                        <span className="text-xs font-mono text-blue-700 ml-1">(Current Session)</span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500">
                      {u.email} · {u.accountType} · {u.countryCode} · MFA {u.mfaEnabled ? 'On' : 'Off'} ·{' '}
                      <span className="font-mono font-semibold text-slate-700">{u.status}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label={`Admin role for ${u.fullName}`}
                      value={draftRole}
                      onChange={(e) =>
                        setUserRoleDrafts((prev) => ({ ...prev, [u.id]: e.target.value }))
                      }
                      className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      {ADMIN_ROLE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={busyAction !== null || draftRole === u.adminRole}
                      onClick={() => void handleUpdateUserRole(u.id, draftRole)}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg"
                    >
                      Save Role
                    </button>
                    {u.status !== 'ACTIVE' && (
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => void handleUpdateUserStatus(u.id, 'ACTIVE')}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg"
                      >
                        Activate
                      </button>
                    )}
                    {!isSelf && u.status !== 'RESTRICTED' && (
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => void handleUpdateUserStatus(u.id, 'RESTRICTED')}
                        className="px-3 py-1.5 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 disabled:opacity-60 rounded-lg"
                      >
                        Restrict
                      </button>
                    )}
                    {!isSelf && u.status !== 'SUSPENDED' && (
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => void handleUpdateUserStatus(u.id, 'SUSPENDED')}
                        className="px-3 py-1.5 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 disabled:opacity-60 rounded-lg"
                      >
                        Suspend
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 9. ACCOUNTS (/admin/accounts) */}
      {subRoute === '/admin/accounts' && (
        <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <h2 className="text-base font-semibold text-slate-900">
              Account Compliance States ({filteredAccounts.length})
            </h2>
            <div className="flex flex-wrap gap-2">
              <input
                type="search"
                aria-label="Search accounts"
                value={accountQuery}
                onChange={(e) => setAccountQuery(e.target.value)}
                placeholder="Search wallet or code..."
                className="px-3.5 py-2 min-h-[38px] text-xs border border-slate-300 rounded-lg"
              />
              <select
                aria-label="Filter accounts by currency"
                value={accountCurrencyFilter}
                onChange={(e) => setAccountCurrencyFilter(e.target.value)}
                className="px-3 py-2 min-h-[38px] text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="ALL">All Currencies</option>
                {Array.from(new Set(snapshot.accounts.map((a) => a.currency))).map((ccy) => (
                  <option key={ccy} value={ccy}>
                    {ccy}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filter accounts by status"
                value={accountStatusFilter}
                onChange={(e) => setAccountStatusFilter(e.target.value)}
                className="px-3 py-2 min-h-[38px] text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="ALL">All Statuses</option>
                <option value="ACTIVE">ACTIVE</option>
                <option value="RESTRICTED">RESTRICTED</option>
                <option value="SUSPENDED">SUSPENDED</option>
                <option value="CLOSED">CLOSED</option>
              </select>
            </div>
          </div>
          <div className="space-y-3">
            {filteredAccounts.map((acc) => {
              const expanded = Boolean(expandedAccountIds[acc.id]);
              return (
                <div key={acc.id} className="p-4 rounded-xl border border-slate-200 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div>
                      <div className="text-sm font-semibold text-slate-900">{acc.label}</div>
                      <div className="text-xs text-slate-500 tabular-nums">
                        {acc.currency} · Available {acc.balance.formattedAvailable} · Posted{' '}
                        {acc.balance.formattedPosted} ·{' '}
                        <span className="font-mono font-semibold text-slate-700">{acc.status}</span>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedAccountIds((prev) => ({ ...prev, [acc.id]: !prev[acc.id] }))
                        }
                        className="px-3 py-2 min-h-[38px] text-xs font-semibold text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1"
                      >
                        Details {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      </button>
                      {acc.status !== 'ACTIVE' && (
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() => void handleUpdateAccountStatus(acc.id, 'ACTIVE')}
                          className="px-3 py-2 min-h-[38px] text-xs font-semibold text-white bg-blue-600 rounded-lg disabled:opacity-60"
                        >
                          Activate
                        </button>
                      )}
                      {acc.status !== 'RESTRICTED' && acc.status !== 'CLOSED' && (
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() => void handleUpdateAccountStatus(acc.id, 'RESTRICTED')}
                          className="px-3 py-2 min-h-[38px] text-xs font-semibold text-amber-800 bg-amber-50 rounded-lg disabled:opacity-60"
                        >
                          Restrict
                        </button>
                      )}
                      {acc.status !== 'SUSPENDED' && acc.status !== 'CLOSED' && (
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() => void handleUpdateAccountStatus(acc.id, 'SUSPENDED')}
                          className="px-3 py-2 min-h-[38px] text-xs font-semibold text-red-700 bg-red-50 rounded-lg disabled:opacity-60"
                        >
                          Suspend
                        </button>
                      )}
                      {acc.status !== 'CLOSED' && (
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() => void handleUpdateAccountStatus(acc.id, 'CLOSED')}
                          className="px-3 py-2 min-h-[38px] text-xs font-semibold text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-60"
                        >
                          Close
                        </button>
                      )}
                    </div>
                  </div>
                  {expanded && (
                    <div className="pt-2.5 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs font-mono text-slate-600 tabular-nums">
                      <div>Ledger Code: {acc.balance.ledgerCode}</div>
                      <div>Compliance: {acc.complianceStatus}</div>
                      <div>Jurisdiction: {acc.jurisdiction}</div>
                      <div>Pending Holds: {acc.balance.formattedPending}</div>
                      <div>Reserved: {acc.balance.formattedReserved}</div>
                      <div>
                        Limits: {formatMinorToMajorInput(acc.singleTxLimitMinor)} /{' '}
                        {formatMinorToMajorInput(acc.dailyLimitMinor)} {acc.currency}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 10. TRANSACTIONS (/admin/transactions) */}
      {subRoute === '/admin/transactions' && (
        <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <h2 className="text-base font-semibold text-slate-900">
              All Platform Transactions ({filteredTransactions.length})
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="search"
                aria-label="Search transactions"
                value={txQuery}
                onChange={(e) => setTxQuery(e.target.value)}
                placeholder="Search ref or desc..."
                className="px-3.5 py-2 min-h-[38px] text-xs border border-slate-300 rounded-lg"
              />
              <select
                aria-label="Filter transactions by status"
                value={txStatusFilter}
                onChange={(e) => setTxStatusFilter(e.target.value)}
                className="px-3 py-2 min-h-[38px] text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="ALL">All Statuses</option>
                <option value="SUCCEEDED">SUCCEEDED</option>
                <option value="PENDING">PENDING</option>
                <option value="FAILED">FAILED</option>
                <option value="REVERSED">REVERSED</option>
              </select>
              <select
                aria-label="Filter transactions by type"
                value={txTypeFilter}
                onChange={(e) => setTxTypeFilter(e.target.value)}
                className="px-3 py-2 min-h-[38px] text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="ALL">All Types</option>
                {txTypes.map((tp) => (
                  <option key={tp} value={tp}>
                    {tp}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() =>
                  triggerCsvDownload(
                    `looma-transactions-${new Date().toISOString().slice(0, 10)}.csv`,
                    buildTransactionsCsv(filteredTransactions)
                  )
                }
                className="px-3 py-2 min-h-[38px] text-xs font-semibold text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
            </div>
          </div>
          <div className="divide-y divide-slate-100">
            {filteredTransactions.map((tx) => {
              const expanded = Boolean(expandedTxIds[tx.id]);
              return (
                <div key={tx.id} className="py-3 space-y-2 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="font-medium text-slate-900">{tx.description}</div>
                      <div className="text-xs text-slate-500 font-mono tabular-nums">
                        {tx.reference} · {tx.transactionType} · {tx.status} ·{' '}
                        {new Date(tx.createdAt).toLocaleString()}
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {tx.formattedAmount}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedTxIds((prev) => ({ ...prev, [tx.id]: !prev[tx.id] }))
                        }
                        className="px-2.5 py-1 text-xs font-semibold text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg"
                      >
                        {expanded ? 'Hide' : 'Inspect'}
                      </button>
                    </div>
                  </div>
                  {expanded && (
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs font-mono text-slate-600 tabular-nums">
                      <div>ID: {tx.id}</div>
                      <div>Channel: {tx.channel}</div>
                      <div>Journal Entry: {tx.journalEntryNumber || 'Pending'}</div>
                      <div>Source: {tx.sourceAccountLabel || tx.sourceAccountId || 'External'}</div>
                      <div>Dest: {tx.destinationAccountLabel || tx.destinationAccountId || 'External'}</div>
                      <div>
                        Fee {tx.formattedFee} · Net {tx.formattedNet}
                      </div>
                      <div>Settlement: {tx.settlementStatus}</div>
                      <div>Reconciliation: {tx.reconciliationStatus}</div>
                      {tx.customerEmail && <div>Customer: {tx.customerEmail}</div>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 11. MERCHANTS (/admin/merchants) */}
      {subRoute === '/admin/merchants' && (
        <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <h2 className="text-base font-semibold text-slate-900">
              Registered Merchants ({filteredMerchants.length})
            </h2>
            <div className="flex flex-wrap gap-2">
              <input
                type="search"
                aria-label="Search merchants"
                value={merchantQuery}
                onChange={(e) => setMerchantQuery(e.target.value)}
                placeholder="Search merchant..."
                className="px-3.5 py-2 min-h-[38px] text-xs border border-slate-300 rounded-lg"
              />
              <select
                aria-label="Filter merchants by status"
                value={merchantStatusFilter}
                onChange={(e) => setMerchantStatusFilter(e.target.value)}
                className="px-3 py-2 min-h-[38px] text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="ALL">All Statuses</option>
                <option value="ACTIVE">ACTIVE</option>
                <option value="RESTRICTED">RESTRICTED</option>
                <option value="SUSPENDED">SUSPENDED</option>
              </select>
            </div>
          </div>
          <div className="space-y-3">
            {filteredMerchants.map((b) => {
              const expanded = Boolean(expandedMerchantIds[b.id]);
              return (
                <div key={b.id} className="p-4 rounded-xl border border-slate-200 space-y-3 text-sm">
                  <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                    <div>
                      <div className="font-semibold text-slate-900">
                        {b.legalEntityName}{' '}
                        {b.connectMerchantId && (
                          <span className="font-mono text-xs text-slate-500 ml-1">
                            ({b.connectMerchantId})
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        Reg {b.registrationNumber} · {b.payoutDestinationBank} ({b.payoutDestinationAccountMasked}
                        ) · <span className="font-semibold text-slate-700">{b.status}</span> · Payout{' '}
                        <span className="font-semibold text-slate-700">
                          {b.payoutDestinationVerified ? 'Verified' : 'Unverified'}
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedMerchantIds((prev) => ({ ...prev, [b.id]: !prev[b.id] }))
                        }
                        className="px-3 py-1.5 text-xs font-semibold text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg"
                      >
                        {expanded ? 'Hide Info' : 'Details'}
                      </button>
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() =>
                          void handleUpdateMerchant(b.id, {
                            payoutDestinationVerified: !b.payoutDestinationVerified,
                          })
                        }
                        className="px-3 py-1.5 text-xs font-semibold text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-60"
                      >
                        {b.payoutDestinationVerified ? 'Revoke Payout Verif.' : 'Verify Payout Dest.'}
                      </button>
                      {b.status !== 'ACTIVE' && (
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() => void handleUpdateMerchant(b.id, { status: 'ACTIVE' })}
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-60"
                        >
                          Activate
                        </button>
                      )}
                      {b.status !== 'RESTRICTED' && (
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() => void handleUpdateMerchant(b.id, { status: 'RESTRICTED' })}
                          className="px-3 py-1.5 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 rounded-lg disabled:opacity-60"
                        >
                          Restrict
                        </button>
                      )}
                      {b.status !== 'SUSPENDED' && (
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() => void handleUpdateMerchant(b.id, { status: 'SUSPENDED' })}
                          className="px-3 py-1.5 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg disabled:opacity-60"
                        >
                          Suspend
                        </button>
                      )}
                    </div>
                  </div>
                  {expanded && (
                    <div className="pt-2.5 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs font-mono text-slate-600">
                      <div>TIN: {b.tin}</div>
                      <div>MCC: {b.mcc}</div>
                      <div>
                        Market: {b.countryCode} / {b.defaultCurrency}
                      </div>
                      <div>KYB Status: {b.kybStatus}</div>
                      <div>Team Members: {b.members.length}</div>
                      <div>Contact: {b.contactEmail || 'N/A'}</div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 12. PAYMENT PROVIDERS (/admin/providers) */}
      {subRoute === '/admin/providers' && (
        <div className="space-y-6">
          <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Core Clearing &amp; Settlement Adapters ({filteredProviders.length})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Configured collection and payout rail adapters with clearing ledger codes.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <input
                  type="search"
                  aria-label="Filter payment providers"
                  value={providerQuery}
                  onChange={(e) => setProviderQuery(e.target.value)}
                  placeholder="Search providers..."
                  className="px-3.5 py-2 min-h-[38px] text-xs border border-slate-300 rounded-lg"
                />
                <select
                  aria-label="Filter providers by category"
                  value={providerCategoryFilter}
                  onChange={(e) => setProviderCategoryFilter(e.target.value)}
                  className="px-3 py-2 min-h-[38px] text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="ALL">All Categories</option>
                  {Array.from(new Set(snapshot.providers.map((p) => p.category))).map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredProviders.map((p) => (
                <div key={p.code} className="p-4 rounded-xl border border-slate-200 text-xs space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-semibold text-sm text-slate-900">{p.displayName}</div>
                    <span className="font-mono text-slate-600 shrink-0">{p.code}</span>
                  </div>
                  <div className="text-slate-600">
                    Category: {p.category} · Countries: {p.countries.join(', ')}
                  </div>
                  <div className="text-slate-600">
                    Currencies: {p.currencies.join(', ')} · Capabilities: {p.capabilities.join(', ')}
                  </div>
                  <div className="pt-1 border-t border-slate-100 flex flex-wrap justify-between gap-2 text-slate-500 font-mono">
                    <span>{p.settlementAccountCode}</span>
                    <span>{p.implementationStatus}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Live Connector Sandbox Probes
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Execute real external sandbox probes against configured Wave 1–3 connectors. Unconfigured
                  connectors fail honestly with BLOCKED_BY_PROVIDER.
                </p>
              </div>
              <button
                type="button"
                disabled={certLoading}
                onClick={() => void loadConnectCertification()}
                className="px-3 py-1.5 text-xs font-semibold text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${certLoading ? 'animate-spin' : ''}`} />
                Refresh Probes
              </button>
            </div>
            {certReport ? (
              <div className="divide-y divide-slate-100 text-xs">
                {connectWave1Entries.slice(0, 20).map((entry: any) => {
                  const probe = probeResults[entry.providerId];
                  return (
                    <div
                      key={entry.providerId}
                      className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
                    >
                      <div className="space-y-0.5">
                        <div className="font-mono font-semibold text-slate-900">
                          {entry.providerId} · <span className="text-slate-500">{entry.wave}</span>
                        </div>
                        <div className="text-slate-500">
                          {entry.protocol} · {entry.truth?.adapter_status} · Sandbox:{' '}
                          {entry.truth?.sandbox_status}
                          {entry.requiredEnvKeys?.length
                            ? ` · Env: ${entry.requiredEnvKeys.join(', ')}`
                            : ''}
                        </div>
                        {probe && (
                          <div
                            className={`font-mono ${
                              probe.status === 'SANDBOX_PROBE_PASSED'
                                ? 'text-emerald-700'
                                : 'text-red-700'
                            }`}
                          >
                            Probe: {probe.status} {probe.error ? `— ${probe.error}` : ''}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={busyAction === `probe_${entry.providerId}`}
                        onClick={() => void handleProbeConnectProvider(entry.providerId)}
                        className="px-3 py-1.5 text-xs font-semibold text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-60 self-start sm:self-auto whitespace-nowrap"
                      >
                        {busyAction === `probe_${entry.providerId}` ? 'Probing...' : 'Run Sandbox Probe'}
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-slate-500">Loading Connect provider probes...</p>
            )}
          </div>
        </div>
      )}

      {/* 13. MARKET REGISTRY (/admin/settings) */}
      {subRoute === '/admin/settings' && (
        <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Market Registry ({filteredMarkets.length})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Configure country launch statuses, single-transaction limits, and daily limits.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                type="search"
                aria-label="Filter markets"
                value={marketQuery}
                onChange={(e) => setMarketQuery(e.target.value)}
                placeholder="Search country..."
                className="px-3.5 py-2 min-h-[38px] text-xs border border-slate-300 rounded-lg"
              />
              <select
                aria-label="Filter markets by launch status"
                value={marketStatusFilter}
                onChange={(e) => setMarketStatusFilter(e.target.value)}
                className="px-3 py-2 min-h-[38px] text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="ALL">All Statuses</option>
                {MARKET_STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="space-y-4">
            {filteredMarkets.map((c) => {
              const draft = marketDrafts[c.countryCode] ?? {
                launchStatus: c.launchStatus,
                singleTxMajor: formatMinorToMajorInput(c.singleTxLimitMinor),
                dailyMajor: formatMinorToMajorInput(c.dailyLimitMinor),
              };
              return (
                <div key={c.countryCode} className="p-4 rounded-xl border border-slate-200 text-xs space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-semibold text-sm text-slate-900">
                      {c.countryName} ({c.countryCode})
                    </div>
                    <span className="font-mono font-semibold text-slate-700">
                      {c.launchStatus} · Default {c.defaultCurrency}
                    </span>
                  </div>
                  <div className="text-slate-600">
                    Operating Entity: {c.operatingEntity} · {c.regulatoryConfiguration}
                  </div>
                  <div className="text-slate-500">
                    Currencies: {c.supportedCurrencies.join(', ')} · Methods:{' '}
                    {c.availablePaymentMethods.join(', ')}
                  </div>
                  <div className="pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                    <div>
                      <label
                        htmlFor={`market-status-${c.countryCode}`}
                        className="block text-[11px] font-medium text-slate-600 mb-1"
                      >
                        Launch Status
                      </label>
                      <select
                        id={`market-status-${c.countryCode}`}
                        value={draft.launchStatus}
                        onChange={(e) =>
                          setMarketDrafts((prev) => ({
                            ...prev,
                            [c.countryCode]: { ...draft, launchStatus: e.target.value },
                          }))
                        }
                        className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        {MARKET_STATUS_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor={`market-single-${c.countryCode}`}
                        className="block text-[11px] font-medium text-slate-600 mb-1"
                      >
                        Single Tx Limit ({c.defaultCurrency})
                      </label>
                      <input
                        id={`market-single-${c.countryCode}`}
                        value={draft.singleTxMajor}
                        onChange={(e) =>
                          setMarketDrafts((prev) => ({
                            ...prev,
                            [c.countryCode]: { ...draft, singleTxMajor: e.target.value },
                          }))
                        }
                        className="w-full px-2.5 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor={`market-daily-${c.countryCode}`}
                        className="block text-[11px] font-medium text-slate-600 mb-1"
                      >
                        Daily Limit ({c.defaultCurrency})
                      </label>
                      <input
                        id={`market-daily-${c.countryCode}`}
                        value={draft.dailyMajor}
                        onChange={(e) =>
                          setMarketDrafts((prev) => ({
                            ...prev,
                            [c.countryCode]: { ...draft, dailyMajor: e.target.value },
                          }))
                        }
                        className="w-full px-2.5 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-lg"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={busyAction === `market_${c.countryCode}`}
                      onClick={() => void handleSaveMarket(c.countryCode)}
                      className="px-3.5 py-2 min-h-[36px] text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-60 whitespace-nowrap"
                    >
                      {busyAction === `market_${c.countryCode}` ? 'Saving...' : 'Save Market Config'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 14. AUDIT TRAIL (/admin/audit) */}
      {subRoute === '/admin/audit' && (
        <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <h2 className="text-base font-semibold text-slate-900">
              Audit Trail ({filteredAuditLogs.length})
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="search"
                aria-label="Filter audit logs"
                value={auditQuery}
                onChange={(e) => setAuditQuery(e.target.value)}
                placeholder="Search action or actor..."
                className="px-3.5 py-2 min-h-[38px] text-xs border border-slate-300 rounded-lg"
              />
              <select
                aria-label="Filter audit logs by category"
                value={auditCategoryFilter}
                onChange={(e) => setAuditCategoryFilter(e.target.value)}
                className="px-3 py-2 min-h-[38px] text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="ALL">All Events</option>
                <option value="ADMIN">Admin Governance</option>
                <option value="KYC_KYB">KYC / KYB</option>
                <option value="RISK">Risk Alerts</option>
                <option value="PAYOUT">Payouts</option>
                <option value="LEDGER">Accounts / Ledger</option>
              </select>
              <button
                type="button"
                onClick={() =>
                  triggerCsvDownload(
                    `looma-audit-trail-${new Date().toISOString().slice(0, 10)}.csv`,
                    buildAuditLogsCsv(filteredAuditLogs)
                  )
                }
                className="px-3 py-2 min-h-[38px] text-xs font-semibold text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
            </div>
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {filteredAuditLogs.slice(0, auditLimit).map((log) => {
              const expanded = Boolean(expandedAuditIds[log.id]);
              return (
                <div key={log.id} className="py-3 space-y-2">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div>
                      <span className="font-mono font-semibold text-slate-900">{log.action}</span>
                      <span className="text-slate-500 ml-2">
                        {log.actorName} ({formatAdminRoleLabel(log.actorRole)})
                      </span>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-mono text-slate-400 tabular-nums">
                        {new Date(log.createdAt).toLocaleString()}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedAuditIds((prev) => ({ ...prev, [log.id]: !prev[log.id] }))
                        }
                        className="px-2.5 py-1 text-xs font-semibold text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg"
                      >
                        {expanded ? 'Hide Details' : 'Details'}
                      </button>
                    </div>
                  </div>
                  {expanded && (
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl font-mono text-[11px] text-slate-600 space-y-1 break-all">
                      <div>
                        Resource: {log.resourceType} ({log.resourceId}) · IP: {log.ipAddress} · MFA:{' '}
                        {log.mfaVerified ? 'Verified' : 'Standard'}
                      </div>
                      <div>Immutable Hash: {log.immutableHash}</div>
                      <div>Details: {JSON.stringify(log.details || {})}</div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {filteredAuditLogs.length > auditLimit && (
            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAuditLimit((n) => n + 25)}
                className="px-3.5 py-2 text-xs font-semibold text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg"
              >
                Show 25 More
              </button>
              <button
                type="button"
                onClick={() => setAuditLimit(filteredAuditLogs.length)}
                className="px-3.5 py-2 text-xs font-semibold text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg"
              >
                Show All ({filteredAuditLogs.length})
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
