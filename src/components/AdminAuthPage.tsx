import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  ShieldCheck,
} from 'lucide-react';
import { PlatformSnapshot } from '../types';
import { apiFetch, readApiJson, setAuthToken } from '../utils/api';
import { LoomaBrandMark } from './LoomaBrandMark';

interface AdminAuthStatusResponse {
  hasAdminAccount: boolean;
  passcodeRequired: boolean;
}

interface AdminAuthPageProps {
  currentUser?: PlatformSnapshot['user'] | null;
  onAuthenticated: (params: {
    token: string;
    snapshot: PlatformSnapshot;
  }) => void;
  onNavigateToStandardAuth: () => void;
  onReturnToUserWorkspace?: () => void;
  onSignOutCurrentSession?: () => Promise<void> | void;
}

export const AdminAuthPage: React.FC<AdminAuthPageProps> = ({
  currentUser,
  onAuthenticated,
  onNavigateToStandardAuth,
  onReturnToUserWorkspace,
  onSignOutCurrentSession,
}) => {
  const [statusLoading, setStatusLoading] = useState(true);
  const [authStatus, setAuthStatus] = useState<AdminAuthStatusResponse>({
    hasAdminAccount: true,
    passcodeRequired: false,
  });
  const [mode, setMode] = useState<'signin' | 'setup'>('signin');

  // Sign-in form state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginPasscode, setLoginPasscode] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  // Initial administrator setup state (only available when zero admin accounts exist)
  const [setupFullName, setSetupFullName] = useState('');
  const [setupEmail, setSetupEmail] = useState('');
  const [setupPassword, setSetupPassword] = useState('');
  const [setupConfirmPassword, setSetupConfirmPassword] = useState('');
  const [setupPasscode, setSetupPasscode] = useState('');
  const [showSetupPassword, setShowSetupPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function loadAdminAuthStatus() {
      setStatusLoading(true);
      try {
        const res = await apiFetch('/v1/admin/auth/status');
        const data = await readApiJson<AdminAuthStatusResponse>(res);
        if (cancelled) return;
        if (res.ok && typeof data.hasAdminAccount === 'boolean') {
          setAuthStatus(data);
          if (!data.hasAdminAccount) {
            setMode('setup');
          }
        }
      } catch {
        // Keep safe default sign-in mode if status endpoint is temporarily unreachable
      } finally {
        if (!cancelled) {
          setStatusLoading(false);
        }
      }
    }
    void loadAdminAuthStatus();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleAdminSignIn(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!loginEmail.trim() || !loginPassword) {
      setError('Please enter both your administrator email and password.');
      return;
    }
    if (authStatus.passcodeRequired && !loginPasscode.trim()) {
      setError('Please enter your administrator access passcode.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch('/v1/admin/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: loginEmail.trim(),
          password: loginPassword,
          ...(authStatus.passcodeRequired ? { adminPasscode: loginPasscode.trim() } : {}),
        }),
      });
      const data = await readApiJson<{
        token?: string;
        snapshot?: PlatformSnapshot;
        error?: string;
      }>(res);
      if (!res.ok || !data.token || !data.snapshot) {
        setError(data.error || 'Unable to authenticate administrator credentials.');
        return;
      }
      setAuthToken(data.token);
      onAuthenticated({ token: data.token, snapshot: data.snapshot });
    } catch (err: any) {
      setError(err?.message || 'Unable to reach Looma Admin right now. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAdminSetup(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (setupFullName.trim().length < 2) {
      setError('Please enter the administrator full name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(setupEmail.trim())) {
      setError('Please enter a valid administrator email address.');
      return;
    }
    if (setupPassword.length < 10) {
      setError('Administrator password must be at least 10 characters.');
      return;
    }
    if (setupPassword !== setupConfirmPassword) {
      setError('Administrator passwords do not match.');
      return;
    }
    if (authStatus.passcodeRequired && !setupPasscode.trim()) {
      setError('Please enter the configured administrator access passcode.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch('/v1/admin/auth/bootstrap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: setupFullName.trim(),
          email: setupEmail.trim(),
          password: setupPassword,
          ...(authStatus.passcodeRequired ? { adminPasscode: setupPasscode.trim() } : {}),
        }),
      });
      const data = await readApiJson<{
        token?: string;
        snapshot?: PlatformSnapshot;
        error?: string;
      }>(res);
      if (!res.ok || !data.token || !data.snapshot) {
        if (res.status === 409) {
          setAuthStatus((prev) => ({ ...prev, hasAdminAccount: true }));
          setMode('signin');
        }
        setError(data.error || 'Unable to initialize administrator account.');
        return;
      }
      setAuthToken(data.token);
      onAuthenticated({ token: data.token, snapshot: data.snapshot });
    } catch (err: any) {
      setError(err?.message || 'Unable to reach Looma Admin right now. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  const nonAdminSessionActive = Boolean(currentUser && currentUser.adminRole === 'NONE');

  return (
    <div className="min-h-screen w-full grid grid-cols-1 lg:grid-cols-12 bg-white text-slate-900">
      {/* Left Brand & Governance Panel */}
      <aside className="hidden lg:flex lg:col-span-5 bg-slate-950 text-white flex-col justify-between p-12 xl:p-16 border-r border-slate-900">
        <div>
          <LoomaBrandMark label="Looma Admin" size="lg" tone="light" />
        </div>

        <div className="space-y-10 max-w-md">
          <div className="space-y-4">
            <h1 className="text-3xl xl:text-4xl font-bold tracking-tight leading-[1.15] text-white text-balance">
              Operations, ledger, and compliance console.
            </h1>
            <p className="text-base text-slate-300 leading-relaxed">
              Dedicated administrative sign-in for authoritative ledger verification, safeguarded settlement accounts, KYB/KYC queues, and global tax governance.
            </p>
          </div>

          <div className="border-t border-slate-800 pt-7 space-y-6">
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-white tracking-wide">
                01. Double-Entry Ledger Oversight
              </h2>
              <p className="text-sm text-slate-400 leading-relaxed">
                Inspect relational trial balances, journal entries, and settlement reconciliation records.
              </p>
            </div>
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-white tracking-wide">
                02. Risk, KYC &amp; KYB Decisions
              </h2>
              <p className="text-sm text-slate-400 leading-relaxed">
                Review merchant verification cases, AML alerts, and immutable compliance audit trails.
              </p>
            </div>
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-white tracking-wide">
                03. Role-Enforced Access
              </h2>
              <p className="text-sm text-slate-400 leading-relaxed">
                Only accounts assigned an active Looma administrator role may open the console.
              </p>
            </div>
          </div>
        </div>

        <div className="border-t border-slate-800/90 pt-6 flex items-center justify-between gap-4 text-xs text-slate-400">
          <span>© 2026 Looma Pay</span>
          <span>Administrator Portal · Audit Logged</span>
        </div>
      </aside>

      {/* Right Authentication Workspace */}
      <div className="lg:col-span-7 flex flex-col min-h-screen bg-white">
        <header className="lg:hidden px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-white">
          <LoomaBrandMark label="Looma Admin" size="md" tone="dark" />
          <span className="text-xs font-medium text-slate-500 whitespace-nowrap">
            Administrator Portal
          </span>
        </header>

        <main className="flex-1 flex flex-col justify-center px-6 py-10 sm:px-12 lg:px-16 xl:px-24">
          <div className="w-full max-w-lg mx-auto space-y-6">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-600">
                <ShieldCheck className="w-4 h-4 text-slate-900 shrink-0" />
                <span>Restricted Administrator Access</span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                {mode === 'setup' && !authStatus.hasAdminAccount
                  ? 'Initialize Administrator Account'
                  : 'Sign in to Looma Admin'}
              </h2>
              <p className="text-sm text-slate-500 leading-relaxed">
                {mode === 'setup' && !authStatus.hasAdminAccount
                  ? 'No administrator profile exists yet. Create the primary Super Auditor account to manage platform compliance and ledger operations.'
                  : 'Authenticate with your authorized Looma administrator email and password.'}
              </p>
            </div>

            {nonAdminSessionActive && currentUser && (
              <div
                role="status"
                data-testid="non-admin-session-notice"
                className="p-4 rounded-xl border border-amber-200 bg-amber-50 space-y-3 text-sm text-amber-950"
              >
                <div className="space-y-1">
                  <div className="font-semibold">
                    Signed in as {currentUser.fullName} ({currentUser.email})
                  </div>
                  <p className="text-xs text-amber-900 leading-relaxed">
                    This {currentUser.accountType === 'BUSINESS' ? 'Business' : 'Personal'} account does not have administrator permissions. Sign in below with an administrator profile to switch sessions.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {onReturnToUserWorkspace && (
                    <button
                      type="button"
                      onClick={onReturnToUserWorkspace}
                      className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg bg-white border border-amber-300 text-xs font-semibold text-amber-950 hover:bg-amber-100/70 transition-colors"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>Return to {currentUser.accountType === 'BUSINESS' ? 'Business' : 'Personal'}</span>
                    </button>
                  )}
                  {onSignOutCurrentSession && (
                    <button
                      type="button"
                      onClick={() => void onSignOutCurrentSession()}
                      className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg border border-amber-300 text-xs font-semibold text-amber-950 hover:bg-amber-100/70 transition-colors"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sign Out Current Session</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {!statusLoading && !authStatus.hasAdminAccount && (
              <div
                role="tablist"
                aria-label="Administrator authentication mode"
                className="p-1 bg-slate-100 rounded-xl grid grid-cols-2 gap-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'setup'}
                  onClick={() => {
                    setMode('setup');
                    setError(null);
                  }}
                  className={`py-2.5 px-4 min-h-[44px] text-sm font-semibold rounded-lg transition-all whitespace-nowrap ${
                    mode === 'setup'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Initial Admin Setup
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'signin'}
                  onClick={() => {
                    setMode('signin');
                    setError(null);
                  }}
                  className={`py-2.5 px-4 min-h-[44px] text-sm font-semibold rounded-lg transition-all whitespace-nowrap ${
                    mode === 'signin'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Admin Sign In
                </button>
              </div>
            )}

            {error && (
              <div
                role="alert"
                data-testid="admin-auth-error"
                className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800"
              >
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {statusLoading ? (
              <div className="space-y-4 py-2" aria-busy="true" aria-label="Checking administrator portal status">
                <div className="h-12 w-full rounded-xl bg-slate-100 animate-pulse" />
                <div className="h-12 w-full rounded-xl bg-slate-100 animate-pulse" />
                <div className="h-12 w-full rounded-xl bg-slate-200 animate-pulse" />
              </div>
            ) : mode === 'setup' && !authStatus.hasAdminAccount ? (
              <form onSubmit={handleAdminSetup} className="space-y-4" data-testid="admin-setup-form">
                <div>
                  <label
                    htmlFor="admin-setup-name"
                    className="block text-sm font-medium text-slate-700 mb-1.5"
                  >
                    Full name
                  </label>
                  <input
                    id="admin-setup-name"
                    type="text"
                    autoComplete="name"
                    required
                    minLength={2}
                    value={setupFullName}
                    onChange={(e) => setSetupFullName(e.target.value)}
                    placeholder="Chief Compliance Officer"
                    className="w-full px-4 py-3 min-h-[48px] text-[15px] bg-white border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:border-slate-900"
                  />
                </div>

                <div>
                  <label
                    htmlFor="admin-setup-email"
                    className="block text-sm font-medium text-slate-700 mb-1.5"
                  >
                    Administrator email
                  </label>
                  <input
                    id="admin-setup-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={setupEmail}
                    onChange={(e) => setSetupEmail(e.target.value)}
                    placeholder="admin@yourcompany.com"
                    className="w-full px-4 py-3 min-h-[48px] text-[15px] bg-white border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:border-slate-900"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="admin-setup-password"
                      className="block text-sm font-medium text-slate-700 mb-1.5"
                    >
                      Password
                    </label>
                    <div className="relative">
                      <input
                        id="admin-setup-password"
                        type={showSetupPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        minLength={10}
                        value={setupPassword}
                        onChange={(e) => setSetupPassword(e.target.value)}
                        placeholder="Min 10 characters"
                        className="w-full pl-4 pr-11 py-3 min-h-[48px] text-[15px] bg-white border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:border-slate-900"
                      />
                      <button
                        type="button"
                        aria-label={showSetupPassword ? 'Hide password' : 'Show password'}
                        onClick={() => setShowSetupPassword((v) => !v)}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-lg"
                      >
                        {showSetupPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label
                      htmlFor="admin-setup-confirm-password"
                      className="block text-sm font-medium text-slate-700 mb-1.5"
                    >
                      Confirm password
                    </label>
                    <input
                      id="admin-setup-confirm-password"
                      type={showSetupPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      minLength={10}
                      value={setupConfirmPassword}
                      onChange={(e) => setSetupConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      className="w-full px-4 py-3 min-h-[48px] text-[15px] bg-white border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:border-slate-900"
                    />
                  </div>
                </div>

                {authStatus.passcodeRequired && (
                  <div>
                    <label
                      htmlFor="admin-setup-passcode"
                      className="block text-sm font-medium text-slate-700 mb-1.5"
                    >
                      Admin access passcode
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="admin-setup-passcode"
                        type="password"
                        autoComplete="off"
                        required
                        value={setupPasscode}
                        onChange={(e) => setSetupPasscode(e.target.value)}
                        placeholder="Enter server-configured admin passcode"
                        className="w-full pl-10 pr-4 py-3 min-h-[48px] text-[15px] bg-white border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:border-slate-900"
                      />
                    </div>
                  </div>
                )}

                <p className="text-xs text-slate-500 leading-relaxed">
                  First-time setup locks immediately after creating the primary Super Auditor profile.
                </p>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3 px-5 min-h-[48px] text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-xl transition-colors flex items-center justify-center gap-2"
                >
                  <span>{submitting ? 'Creating Administrator...' : 'Create Administrator Account'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            ) : (
              <form onSubmit={handleAdminSignIn} className="space-y-5" data-testid="admin-login-form">
                <div>
                  <label
                    htmlFor="admin-login-email"
                    className="block text-sm font-medium text-slate-700 mb-1.5"
                  >
                    Administrator email
                  </label>
                  <input
                    id="admin-login-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="officer@looma.com"
                    className="w-full px-4 py-3 min-h-[48px] text-[15px] bg-white border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:border-slate-900"
                  />
                </div>

                <div>
                  <label
                    htmlFor="admin-login-password"
                    className="block text-sm font-medium text-slate-700 mb-1.5"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="admin-login-password"
                      type={showLoginPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="Enter administrator password"
                      className="w-full pl-4 pr-12 py-3 min-h-[48px] text-[15px] bg-white border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:border-slate-900"
                    />
                    <button
                      type="button"
                      aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                      onClick={() => setShowLoginPassword((v) => !v)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-lg"
                    >
                      {showLoginPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                {authStatus.passcodeRequired && (
                  <div>
                    <label
                      htmlFor="admin-login-passcode"
                      className="block text-sm font-medium text-slate-700 mb-1.5"
                    >
                      Admin access passcode
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="admin-login-passcode"
                        type="password"
                        autoComplete="off"
                        required
                        value={loginPasscode}
                        onChange={(e) => setLoginPasscode(e.target.value)}
                        placeholder="Enter administrator access passcode"
                        className="w-full pl-10 pr-4 py-3 min-h-[48px] text-[15px] bg-white border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:border-slate-900"
                      />
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3 px-5 min-h-[48px] text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-xl transition-colors flex items-center justify-center gap-2"
                >
                  <span>{submitting ? 'Verifying Credentials...' : 'Sign In to Admin Console'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            )}

            <div className="pt-5 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-sm">
              <span className="text-slate-500">Customer or merchant account?</span>
              <a
                href="/auth"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigateToStandardAuth();
                }}
                className="font-semibold text-blue-600 hover:text-blue-700 transition-colors whitespace-nowrap"
              >
                Go to Looma Pay Sign In
              </a>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
};
