import React, { useState } from 'react';
import { PlatformSnapshot } from '../types';
import { Lock, CheckCircle2, AlertCircle, RefreshCw } from 'lucide-react';

interface AdminProps {
  snapshot: PlatformSnapshot;
  subRoute: string;
  onRefreshSnapshot: (snap: PlatformSnapshot) => void;
  onSwitchUser?: (userId: string) => void;
}

export const AdminWorkspace: React.FC<AdminProps> = ({
  snapshot,
  subRoute,
  onRefreshSnapshot,
  onSwitchUser,
}) => {
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [kycNotes, setKycNotes] = useState('Verified government ID and tax record.');
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(
    snapshot.journalEntries[0]?.id || null
  );
  const [auditQuery, setAuditQuery] = useState('');
  const [txQuery, setTxQuery] = useState('');

  if (!snapshot.activePermissions.canAccessAdmin || snapshot.user.adminRole === 'NONE') {
    return (
      <div className="p-6 sm:p-8 bg-white rounded-2xl border border-slate-200 max-w-2xl space-y-5">
        <div className="flex items-center gap-2.5 text-slate-700">
          <Lock className="w-5 h-5 text-blue-600 shrink-0" />
          <span className="text-sm font-semibold">Administrator Access Required</span>
        </div>
        <h1 className="text-2xl font-bold text-slate-900">Sign in with an Admin Officer Profile</h1>
        <p className="text-sm text-slate-600 leading-relaxed">
          {snapshot.user.fullName} does not have administrative permissions. Switch to an authorized officer profile below.
        </p>
        {onSwitchUser && (
          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <button
              type="button"
              onClick={() => onSwitchUser('usr_kwame_mensah_01')}
              className="px-4 py-2.5 min-h-[44px] text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl"
            >
              Sign in as Kwame Mensah (Super Auditor)
            </button>
            <button
              type="button"
              onClick={() => onSwitchUser('usr_ama_osei_02')}
              className="px-4 py-2.5 min-h-[44px] text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl"
            >
              Sign in as Ama Osei (Finance Admin)
            </button>
          </div>
        )}
      </div>
    );
  }

  async function handleReviewKyc(caseId: string, decision: 'APPROVED' | 'REJECTED') {
    setFeedback(null);
    const res = await fetch(`/v1/admin/kyc/${caseId}/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision, notes: kycNotes }),
    });
    const data = await res.json();
    if (res.ok) {
      onRefreshSnapshot(data.snapshot);
      setFeedback({ type: 'success', message: `Verification case ${caseId} marked ${decision}.` });
    } else {
      setFeedback({ type: 'error', message: data.error || 'Review failed.' });
    }
  }

  async function handleRiskAlertStatus(alertId: string, status: 'OPEN' | 'INVESTIGATING' | 'RESOLVED') {
    setFeedback(null);
    const res = await fetch(`/v1/admin/risk/${alertId}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    const data = await res.json();
    if (res.ok) {
      onRefreshSnapshot(data.snapshot);
      setFeedback({ type: 'success', message: `Risk case ${alertId} updated to ${status}.` });
    } else {
      setFeedback({ type: 'error', message: data.error || 'Failed to update case.' });
    }
  }

  async function handleUpdateAccountStatus(accountId: string, status: 'ACTIVE' | 'RESTRICTED' | 'SUSPENDED') {
    setFeedback(null);
    const res = await fetch(`/v1/admin/accounts/${accountId}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    const data = await res.json();
    if (res.ok) {
      onRefreshSnapshot(data.snapshot);
      setFeedback({ type: 'success', message: `Account ${accountId} status set to ${status}.` });
    } else {
      setFeedback({ type: 'error', message: data.error || 'Could not update account status.' });
    }
  }

  async function handleRunLedgerVerify() {
    const res = await fetch('/v1/admin/ledger/verify');
    const data = await res.json();
    setFeedback({
      type: data.integrity?.valid ? 'success' : 'error',
      message: data.integrity?.valid
        ? `Trial balance verified: ${data.integrity.totalEntriesChecked} journal entries balanced across all currencies.`
        : 'Trial balance discrepancy detected.',
    });
  }

  const inspectedEntry = snapshot.journalEntries.find((je) => je.id === selectedEntryId);
  const filteredAuditLogs = snapshot.auditLogs.filter(
    (log) =>
      auditQuery.trim() === '' ||
      log.action.toLowerCase().includes(auditQuery.toLowerCase()) ||
      log.actorName.toLowerCase().includes(auditQuery.toLowerCase())
  );
  const filteredTransactions = snapshot.transactions.filter(
    (t) =>
      txQuery.trim() === '' ||
      t.reference.toLowerCase().includes(txQuery.toLowerCase()) ||
      t.description.toLowerCase().includes(txQuery.toLowerCase())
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

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <div className="text-xs text-slate-500">
            Officer: {snapshot.user.fullName} · {snapshot.user.adminRole}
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
          <button type="button" onClick={() => setFeedback(null)} className="text-xs font-semibold underline shrink-0">
            Dismiss
          </button>
        </div>
      )}

      {/* OVERVIEW (/admin) */}
      {subRoute === '/admin' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-5 bg-white rounded-2xl border border-slate-200">
            <div className="text-xs text-slate-500">Ledger Integrity</div>
            <div className="text-lg font-bold text-emerald-700 mt-1.5">
              {snapshot.ledgerIntegrity.valid ? 'Balanced' : 'Check Needed'}
            </div>
            <div className="text-xs text-slate-500 mt-1">{snapshot.ledgerIntegrity.totalEntriesChecked} entries</div>
          </div>
          <div className="p-5 bg-white rounded-2xl border border-slate-200">
            <div className="text-xs text-slate-500">Open Verification Cases</div>
            <div className="text-2xl font-bold font-mono text-slate-900 mt-1.5">
              {snapshot.kycCases.filter((k) => k.status === 'IN_REVIEW').length}
            </div>
          </div>
          <div className="p-5 bg-white rounded-2xl border border-slate-200">
            <div className="text-xs text-slate-500">Active Risk Cases</div>
            <div className="text-2xl font-bold font-mono text-slate-900 mt-1.5">
              {snapshot.riskAlerts.filter((r) => r.status !== 'RESOLVED').length}
            </div>
          </div>
          <div className="p-5 bg-white rounded-2xl border border-slate-200">
            <div className="text-xs text-slate-500">Active Accounts</div>
            <div className="text-2xl font-bold font-mono text-slate-900 mt-1.5">
              {snapshot.accounts.length}
            </div>
          </div>
        </div>
      )}

      {/* LEDGER / SETTLEMENTS / RECONCILIATION */}
      {(subRoute === '/admin/ledger' || subRoute === '/admin/settlements' || subRoute === '/admin/reconciliation') && (
        <div className="space-y-6">
          <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Chart of Accounts</h2>
            <div className="divide-y divide-slate-100">
              {snapshot.ledgerAccounts.map((la) => (
                <div key={la.id} className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
                  <div>
                    <div className="font-mono font-semibold text-slate-900">{la.code}</div>
                    <div className="text-slate-500">{la.name} · {la.accountClass}</div>
                  </div>
                  <div className="font-mono font-bold text-slate-900">{la.formattedPosted}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-3">
              <h2 className="text-base font-semibold text-slate-900">Journal Entries</h2>
              <div className="space-y-2 max-h-96 overflow-y-auto">
                {snapshot.journalEntries.map((je) => (
                  <button
                    key={je.id}
                    type="button"
                    onClick={() => setSelectedEntryId(je.id)}
                    className={`w-full text-left p-3.5 rounded-xl border transition-colors ${
                      selectedEntryId === je.id ? 'border-blue-600 bg-blue-50/50' : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex justify-between text-xs font-mono">
                      <span className="font-semibold text-slate-900">{je.entryNumber}</span>
                      <span className="font-semibold text-blue-700">{je.formattedTotal}</span>
                    </div>
                    <div className="text-xs text-slate-600 mt-1">{je.description}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-3">
              <h2 className="text-base font-semibold text-slate-900">Entry Lines</h2>
              {inspectedEntry && (
                <div className="divide-y divide-slate-100 text-xs">
                  {inspectedEntry.lines.map((line) => (
                    <div key={line.id} className="py-2.5 flex justify-between gap-3">
                      <div>
                        <div className="font-mono font-semibold text-slate-900">{line.accountCode}</div>
                        <div className="text-slate-500">{line.lineMemo}</div>
                      </div>
                      <div className="text-right font-mono shrink-0">
                        <div className="font-semibold">{line.direction}</div>
                        <div className="text-blue-700">{line.formattedAmount}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* KYC / COMPLIANCE */}
      {(subRoute === '/admin/kyc' || subRoute === '/admin/compliance') && (
        <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Identity Verification Queue</h2>
          <div className="space-y-3">
            {snapshot.kycCases.map((kc) => (
              <div key={kc.id} className="p-4 rounded-xl border border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-semibold text-sm text-slate-900">{kc.userFullName}</span>
                    <span className="text-xs text-slate-500 ml-2">{kc.userEmail}</span>
                  </div>
                  <span className="text-xs font-mono font-semibold text-slate-700">{kc.requestedTier} · {kc.status}</span>
                </div>
                <div className="text-xs text-slate-600">
                  {kc.idDocumentType} ({kc.idDocumentNumberMasked})
                </div>
                {kc.status === 'IN_REVIEW' && (
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      aria-label="Review notes"
                      value={kycNotes}
                      onChange={(e) => setKycNotes(e.target.value)}
                      className="flex-1 px-3 py-2 min-h-[40px] text-xs border border-slate-300 rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={() => handleReviewKyc(kc.id, 'APPROVED')}
                      className="px-4 py-2 min-h-[40px] text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReviewKyc(kc.id, 'REJECTED')}
                      className="px-4 py-2 min-h-[40px] text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg"
                    >
                      Reject
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* RISK */}
      {subRoute === '/admin/risk' && (
        <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Risk Cases</h2>
          <div className="space-y-3">
            {snapshot.riskAlerts.map((ra) => (
              <div key={ra.id} className="p-4 rounded-xl border border-slate-200 space-y-2.5">
                <div className="flex flex-wrap justify-between gap-2 text-xs">
                  <span className="font-mono font-semibold text-slate-900">{ra.ruleCode}</span>
                  <span className="font-semibold text-slate-700">{ra.severity} · {ra.status}</span>
                </div>
                <div className="text-sm font-medium text-slate-900">{ra.subjectLabel}</div>
                <p className="text-xs text-slate-600">{ra.summary}</p>
                <div className="flex flex-wrap gap-2 pt-1">
                  {ra.status !== 'INVESTIGATING' && (
                    <button
                      type="button"
                      onClick={() => handleRiskAlertStatus(ra.id, 'INVESTIGATING')}
                      className="px-3.5 py-2 min-h-[38px] text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                    >
                      Investigate
                    </button>
                  )}
                  {ra.status !== 'RESOLVED' && (
                    <button
                      type="button"
                      onClick={() => handleRiskAlertStatus(ra.id, 'RESOLVED')}
                      className="px-3.5 py-2 min-h-[38px] text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
                    >
                      Resolve Case
                    </button>
                  )}
                  {ra.status === 'RESOLVED' && (
                    <button
                      type="button"
                      onClick={() => handleRiskAlertStatus(ra.id, 'OPEN')}
                      className="px-3.5 py-2 min-h-[38px] text-xs font-semibold text-amber-800 bg-amber-50 rounded-lg"
                    >
                      Reopen
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* USERS */}
      {subRoute === '/admin/users' && (
        <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Users</h2>
          <div className="divide-y divide-slate-100">
            {snapshot.users.map((u) => (
              <div key={u.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-sm">
                <div>
                  <div className="font-semibold text-slate-900">{u.fullName}</div>
                  <div className="text-xs text-slate-500">{u.email} · MFA {u.mfaEnabled ? 'On' : 'Off'}</div>
                </div>
                <span className="text-xs font-mono font-semibold text-slate-700">{u.adminRole} · {u.status}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ACCOUNTS */}
      {subRoute === '/admin/accounts' && (
        <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Account Compliance States</h2>
          <div className="space-y-3">
            {snapshot.accounts.map((acc) => (
              <div key={acc.id} className="p-4 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-slate-900">{acc.label}</div>
                  <div className="text-xs text-slate-500">
                    {acc.currency} · Available {acc.balance.formattedAvailable} · {acc.status}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {acc.status !== 'ACTIVE' && (
                    <button
                      type="button"
                      onClick={() => handleUpdateAccountStatus(acc.id, 'ACTIVE')}
                      className="px-3 py-2 min-h-[38px] text-xs font-semibold text-white bg-blue-600 rounded-lg"
                    >
                      Activate
                    </button>
                  )}
                  {acc.status !== 'RESTRICTED' && (
                    <button
                      type="button"
                      onClick={() => handleUpdateAccountStatus(acc.id, 'RESTRICTED')}
                      className="px-3 py-2 min-h-[38px] text-xs font-semibold text-amber-800 bg-amber-50 rounded-lg"
                    >
                      Restrict
                    </button>
                  )}
                  {acc.status !== 'SUSPENDED' && (
                    <button
                      type="button"
                      onClick={() => handleUpdateAccountStatus(acc.id, 'SUSPENDED')}
                      className="px-3 py-2 min-h-[38px] text-xs font-semibold text-red-700 bg-red-50 rounded-lg"
                    >
                      Suspend
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TRANSACTIONS */}
      {subRoute === '/admin/transactions' && (
        <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <h2 className="text-base font-semibold text-slate-900">All Platform Transactions</h2>
            <input
              type="search"
              aria-label="Search transactions"
              value={txQuery}
              onChange={(e) => setTxQuery(e.target.value)}
              placeholder="Search..."
              className="px-3.5 py-2 min-h-[40px] text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <div className="divide-y divide-slate-100">
            {filteredTransactions.map((tx) => (
              <div key={tx.id} className="py-3 flex justify-between gap-3 text-sm">
                <div>
                  <div className="font-medium text-slate-900">{tx.description}</div>
                  <div className="text-xs text-slate-500">{tx.reference} · {tx.status}</div>
                </div>
                <span className="font-mono font-semibold text-slate-900 shrink-0">{tx.formattedAmount}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* MERCHANTS */}
      {subRoute === '/admin/merchants' && (
        <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Verified Merchants</h2>
          {snapshot.businesses.map((b) => (
            <div key={b.id} className="p-4 rounded-xl border border-slate-200 space-y-1 text-sm">
              <div className="font-semibold text-slate-900">{b.legalEntityName}</div>
              <div className="text-xs text-slate-500">
                Reg {b.registrationNumber} · {b.payoutDestinationBank} ({b.payoutDestinationAccountMasked})
              </div>
            </div>
          ))}
        </div>
      )}

      {/* PROVIDERS / SETTINGS */}
      {(subRoute === '/admin/providers' || subRoute === '/admin/settings') && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-3">
            <h2 className="text-base font-semibold text-slate-900">Payment Providers</h2>
            {snapshot.providers.map((p) => (
              <div key={p.code} className="p-3.5 rounded-xl border border-slate-200 text-xs space-y-1">
                <div className="font-semibold text-slate-900">{p.displayName}</div>
                <div className="text-slate-500">{p.currencies.join(', ')} · {p.implementationStatus}</div>
              </div>
            ))}
          </div>
          <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-3">
            <h2 className="text-base font-semibold text-slate-900">Market Registry</h2>
            {snapshot.countries.map((c) => (
              <div key={c.countryCode} className="p-3.5 rounded-xl border border-slate-200 text-xs space-y-1">
                <div className="font-semibold text-slate-900">{c.countryName} ({c.countryCode})</div>
                <div className="text-slate-500">{c.launchStatus} · {c.supportedCurrencies.join(', ')}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* AUDIT TRAIL */}
      {subRoute === '/admin/audit' && (
        <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <h2 className="text-base font-semibold text-slate-900">Audit Trail</h2>
            <input
              type="search"
              aria-label="Filter audit logs"
              value={auditQuery}
              onChange={(e) => setAuditQuery(e.target.value)}
              placeholder="Filter action or actor..."
              className="px-3.5 py-2 min-h-[40px] text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {filteredAuditLogs.slice(0, 15).map((log) => (
              <div key={log.id} className="py-3 flex flex-col sm:flex-row sm:justify-between gap-1">
                <div>
                  <span className="font-mono font-semibold text-slate-900">{log.action}</span>
                  <span className="text-slate-500 ml-2">{log.actorName}</span>
                </div>
                <span className="font-mono text-slate-400">{new Date(log.createdAt).toLocaleTimeString()}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
