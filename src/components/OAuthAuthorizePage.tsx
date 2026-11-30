import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Lock,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { PlatformSnapshot } from '../types';
import { apiFetch } from '../utils/api';

interface OAuthAuthorizePageProps {
  snapshot: PlatformSnapshot | null;
  isAuthenticated: boolean;
  sessionRestoring: boolean;
  onAuthenticatedPreserveRoute: (params: { token: string; snapshot: PlatformSnapshot }) => void;
  onSnapshotUpdated: (snapshot: PlatformSnapshot) => void;
  onSignOutPreserveRoute: () => Promise<void>;
  onBack: () => void;
}

interface ValidatedOAuthContext {
  client: {
    clientId: string;
    name: string;
    description: string;
    websiteUrl?: string;
    isPlatformVerified: boolean;
  };
  redirectUri: string;
  scopes: { id: string; label: string; description: string }[];
  scopeString: string;
  state?: string;
  pkceRequired: boolean;
  codeChallenge?: string;
  codeChallengeMethod?: 'S256';
}

function isSafeOAuthCallbackUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:') return true;
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function formatHost(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    return `${parsed.host}${parsed.pathname === '/' ? '' : parsed.pathname}`;
  } catch {
    return rawUrl;
  }
}

function formatHostname(rawUrl?: string): string | null {
  if (!rawUrl) return null;
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
}

function getMonogram(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'LP';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

export const OAuthAuthorizePage: React.FC<OAuthAuthorizePageProps> = ({
  snapshot,
  isAuthenticated,
  sessionRestoring,
  onAuthenticatedPreserveRoute,
  onSnapshotUpdated,
  onSignOutPreserveRoute,
  onBack,
}) => {
  const [contextLoading, setContextLoading] = useState(true);
  const [contextError, setContextError] = useState<string | null>(null);
  const [oauthRequest, setOauthRequest] = useState<ValidatedOAuthContext | null>(null);

  // Inline business login state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Decision state
  const [decisionSubmitting, setDecisionSubmitting] = useState(false);
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const [completedResult, setCompletedResult] = useState<{
    decision: 'approve' | 'deny';
    redirectUrl: string;
    code?: string;
    state?: string;
    loomaMerchantId?: string;
  } | null>(null);
  const [stayOnPage, setStayOnPage] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const searchParams = new URLSearchParams(window.location.search);
  const noRedirectFlag = searchParams.get('noredirect') === '1';

  useEffect(() => {
    let cancelled = false;
    async function loadContext() {
      setContextLoading(true);
      setContextError(null);
      try {
        const res = await fetch(`/v1/oauth/authorize/context${window.location.search}`);
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok) {
          setContextError(data.error || 'Invalid OAuth 2.0 Connect authorization request.');
          setOauthRequest(null);
          return;
        }
        setOauthRequest(data.request);
      } catch {
        if (!cancelled) {
          setContextError('Unable to validate OAuth authorization request right now.');
        }
      } finally {
        if (!cancelled) setContextLoading(false);
      }
    }
    loadContext();
    return () => {
      cancelled = true;
    };
  }, [window.location.search]);

  useEffect(() => {
    if (!completedResult || noRedirectFlag || stayOnPage) return;
    if (!isSafeOAuthCallbackUrl(completedResult.redirectUrl)) return;
    const timer = window.setTimeout(() => {
      window.location.assign(completedResult.redirectUrl);
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [completedResult, noRedirectFlag, stayOnPage]);

  async function submitBusinessLogin(loginEmail: string, loginPassword: string) {
    setAuthError(null);
    if (!loginEmail.trim() || !loginPassword) {
      setAuthError('Enter your Business email address and password.');
      return;
    }
    setAuthSubmitting(true);
    try {
      const res = await apiFetch('/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: loginEmail.trim(), password: loginPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'Invalid email or password.');
        return;
      }
      onAuthenticatedPreserveRoute({ token: data.token, snapshot: data.snapshot });
    } catch {
      setAuthError('Unable to sign in right now. Please try again.');
    } finally {
      setAuthSubmitting(false);
    }
  }

  async function handleDecision(decision: 'approve' | 'deny') {
    if (!oauthRequest) return;
    setDecisionError(null);
    setDecisionSubmitting(true);
    try {
      const res = await apiFetch('/v1/oauth/authorize/decision', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          decision,
          clientId: oauthRequest.client.clientId,
          redirectUri: oauthRequest.redirectUri,
          responseType: 'code',
          scope: oauthRequest.scopeString,
          state: oauthRequest.state,
          codeChallenge: oauthRequest.codeChallenge,
          codeChallengeMethod: oauthRequest.codeChallengeMethod,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setDecisionError(data.error || 'Unable to process authorization decision.');
        return;
      }
      if (data.snapshot) {
        onSnapshotUpdated(data.snapshot);
      }
      setCompletedResult({
        decision,
        redirectUrl: data.redirectUrl,
        code: data.code,
        state: data.state,
        loomaMerchantId: data.loomaMerchantId,
      });
    } catch {
      setDecisionError('Network error while completing authorization.');
    } finally {
      setDecisionSubmitting(false);
    }
  }

  async function copyValue(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      // Clipboard blocked
    }
  }

  const business = snapshot?.businesses?.[0];
  const isBusinessUser = isAuthenticated && snapshot?.user.accountType === 'BUSINESS';
  const canApproveRole =
    snapshot?.activeBusinessRole === 'OWNER' || snapshot?.activeBusinessRole === 'ADMIN';
  const partnerHost = formatHostname(oauthRequest?.client.websiteUrl);
  const callbackHost = oauthRequest ? formatHost(oauthRequest.redirectUri) : '';

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex flex-col">
      {/* Crisp 3-Zone Top Bar */}
      <header className="bg-white border-b border-slate-200/90 sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="w-8 h-8 rounded-lg bg-[#0F172A] text-white flex items-center justify-center font-bold text-sm tracking-tight">
              LP
            </div>
            <span className="text-sm font-bold text-slate-900 tracking-tight whitespace-nowrap">
              Looma Pay
            </span>
          </div>

          <div className="hidden sm:flex items-center gap-2 text-xs font-medium text-slate-500 whitespace-nowrap">
            <Lock className="w-3.5 h-3.5 text-slate-400" />
            <span>Connect OAuth 2.0 Authorization</span>
          </div>

          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 px-3 py-2 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Return to dashboard</span>
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
        {contextLoading || sessionRestoring ? (
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3 shadow-xs">
            <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 mx-auto flex items-center justify-center">
              <Lock className="w-4 h-4" />
            </div>
            <h1 className="text-base font-semibold text-slate-900">
              Verifying authorization request
            </h1>
            <p className="text-xs text-slate-500 leading-relaxed">
              Validating client credentials, registered callback URI, and requested Connect scopes.
            </p>
          </div>
        ) : contextError || !oauthRequest ? (
          <div className="w-full max-w-xl bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden divide-y divide-slate-100">
            <div className="p-6 sm:p-8 space-y-4">
              <div className="w-10 h-10 rounded-xl bg-red-50 text-red-600 flex items-center justify-center">
                <AlertCircle className="w-5 h-5" />
              </div>
              <div className="space-y-1.5">
                <h1 className="text-xl font-bold text-slate-900 tracking-tight">
                  Authorization request rejected
                </h1>
                <p className="text-sm text-slate-600 leading-relaxed">
                  {contextError ||
                    'Missing required OAuth 2.0 Connect parameters (client_id and redirect_uri).'}
                </p>
              </div>
            </div>
            <div className="px-6 sm:px-8 py-5 bg-slate-50/70 space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Expected Authorization URL Format
              </div>
              <code className="block font-mono text-xs text-slate-700 break-all leading-relaxed">
                /oauth/authorize?response_type=code&amp;client_id=ca_...&amp;redirect_uri=https://...&amp;scope=account:read%20payments:write&amp;state=...
              </code>
            </div>
            <div className="px-6 sm:px-8 py-5 flex items-center justify-between gap-4">
              <span className="text-xs text-slate-500">
                Confirm the client is active and the redirect URI matches exactly.
              </span>
              <button
                type="button"
                onClick={onBack}
                className="px-4 py-2.5 min-h-[42px] text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition-colors whitespace-nowrap shrink-0"
              >
                Return to Looma Pay
              </button>
            </div>
          </div>
        ) : (
          <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
            {/* LEFT COLUMN (5 cols): Partner Identity, Trust Architecture & Guarantees */}
            <section
              aria-label="Requesting platform details"
              className="lg:col-span-5 space-y-6 lg:pt-2"
            >
              {/* Platform <-> Looma Pay Monogram Handshake */}
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl bg-white border border-slate-200 shadow-xs flex items-center justify-center font-bold text-sm text-slate-900 tracking-tight shrink-0">
                  {getMonogram(oauthRequest.client.name)}
                </div>
                <div className="w-7 h-7 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center shrink-0">
                  <ArrowLeftRight className="w-3.5 h-3.5" />
                </div>
                <div className="w-12 h-12 rounded-xl bg-[#0F172A] text-white shadow-xs flex items-center justify-center font-bold text-sm tracking-tight shrink-0">
                  LP
                </div>
              </div>

              {/* Balanced Display Headline & Description */}
              <div className="space-y-3">
                <h1 className="text-2xl sm:text-[28px] font-bold text-slate-900 tracking-tight leading-[1.2] [text-wrap:balance]">
                  {completedResult
                    ? completedResult.decision === 'approve'
                      ? `${oauthRequest.client.name} is now connected`
                      : `Connection to ${oauthRequest.client.name} declined`
                    : `Authorize ${oauthRequest.client.name} to connect with Looma Pay`}
                </h1>
                <p className="text-sm text-slate-600 leading-relaxed">
                  {oauthRequest.client.description}
                </p>
              </div>

              {/* Clean Unboxed Metadata (Zero-Pill Discipline) */}
              <div className="space-y-1.5 text-xs text-slate-500">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  {oauthRequest.client.isPlatformVerified ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Verified partner</span>
                    </span>
                  ) : (
                    <span className="font-medium text-slate-700">Registered OAuth app</span>
                  )}
                  {partnerHost && (
                    <span className="inline-flex items-center gap-1 text-slate-600">
                      <span className="text-slate-300 mr-1">·</span>
                      <Globe className="w-3.5 h-3.5 text-slate-400" />
                      <span>{partnerHost}</span>
                    </span>
                  )}
                  {oauthRequest.pkceRequired && (
                    <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                      <span className="text-slate-300 mr-1">·</span>
                      <Lock className="w-3 h-3 text-emerald-600" />
                      <span>PKCE S256</span>
                    </span>
                  )}
                </div>
                <div className="font-mono text-[11px] text-slate-400 tabular-nums">
                  Client ID: <span className="text-slate-600">{oauthRequest.client.clientId}</span>
                </div>
              </div>

              {/* Hairline-Divided Security & Control Guarantees */}
              <div className="border-t border-slate-200/90 pt-5 space-y-4">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Security &amp; Merchant Control
                </div>
                <dl className="space-y-3.5 text-xs">
                  <div className="flex items-start gap-3">
                    <ShieldCheck className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                    <div>
                      <dt className="font-semibold text-slate-800">Least-privilege access</dt>
                      <dd className="text-slate-500 mt-0.5 leading-relaxed">
                        {oauthRequest.client.name} can only perform the{' '}
                        {oauthRequest.scopes.length}{' '}
                        {oauthRequest.scopes.length === 1 ? 'permission' : 'permissions'} listed.
                        Your Looma Pay password is never shared.
                      </dd>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <Globe className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <dt className="font-semibold text-slate-800">Verified callback endpoint</dt>
                      <dd className="text-slate-500 mt-0.5 leading-relaxed break-words">
                        Authorization returns strictly to{' '}
                        <span className="font-mono text-slate-700 [overflow-wrap:anywhere]">
                          {callbackHost}
                        </span>
                        .
                      </dd>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <KeyRound className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                    <div>
                      <dt className="font-semibold text-slate-800">Instant revocation</dt>
                      <dd className="text-slate-500 mt-0.5 leading-relaxed">
                        Revoke access and invalidate all tokens at any time from Business → API
                        Keys.
                      </dd>
                    </div>
                  </div>
                </dl>
              </div>
            </section>

            {/* RIGHT COLUMN (7 cols): Single-Elevation Decision Surface */}
            <section
              aria-label="Authorization decision"
              className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden divide-y divide-slate-100"
            >
              {completedResult ? (
                <>
                  {/* Post-Authorization Header */}
                  <div className="p-6 sm:p-8 flex items-start gap-4">
                    {completedResult.decision === 'approve' ? (
                      <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                        <CheckCircle2 className="w-5 h-5" />
                      </div>
                    ) : (
                      <div className="w-11 h-11 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                        <XCircle className="w-5 h-5" />
                      </div>
                    )}
                    <div className="min-w-0 space-y-1">
                      <h2 className="text-base font-bold text-slate-900">
                        {completedResult.decision === 'approve'
                          ? 'Single-use authorization code issued'
                          : 'No permissions were granted'}
                      </h2>
                      <p className="text-xs text-slate-500 leading-relaxed">
                        {completedResult.decision === 'approve'
                          ? `${oauthRequest.client.name} can exchange this code at /oauth/token using its default Secret API Key to link your Connect ID within 10 minutes.`
                          : `You declined access for ${oauthRequest.client.name}. Your merchant account remains unchanged.`}
                      </p>
                    </div>
                  </div>

                  {/* Issued Code & Merchant Connect ID */}
                  {completedResult.code && (
                    <div className="px-6 sm:px-8 py-5 space-y-3 bg-slate-50/50">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-700">
                          Authorization Code
                        </span>
                        <button
                          type="button"
                          onClick={() => copyValue('auth-code', completedResult.code!)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:text-blue-700 whitespace-nowrap"
                        >
                          {copiedKey === 'auth-code' ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{copiedKey === 'auth-code' ? 'Copied' : 'Copy code'}</span>
                        </button>
                      </div>
                      <code className="block font-mono text-xs text-slate-900 bg-white px-3.5 py-2.5 rounded-xl border border-slate-200 break-all tabular-nums">
                        {completedResult.code}
                      </code>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                        <span>Expires in 10 minutes</span>
                        {completedResult.loomaMerchantId && (
                          <>
                            <span className="text-slate-300">·</span>
                            <span>
                              Merchant ID{' '}
                              <span className="font-mono font-semibold text-slate-700 tabular-nums">
                                {completedResult.loomaMerchantId}
                              </span>
                            </span>
                          </>
                        )}
                        {completedResult.state && (
                          <>
                            <span className="text-slate-300">·</span>
                            <span>
                              State{' '}
                              <span className="font-mono text-slate-700">
                                {completedResult.state}
                              </span>
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Callback Redirect Footer */}
                  <div className="p-6 sm:p-8 space-y-4">
                    <div className="space-y-1">
                      <div className="text-xs font-semibold text-slate-800">
                        {noRedirectFlag || stayOnPage
                          ? 'Ready to continue to platform callback'
                          : `Redirecting you to ${oauthRequest.client.name}...`}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500 break-all">
                        {completedResult.redirectUrl}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      {isSafeOAuthCallbackUrl(completedResult.redirectUrl) && (
                        <a
                          href={completedResult.redirectUrl}
                          className="flex-1 min-w-[200px] py-2.5 px-4 min-h-[44px] text-sm font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-xl transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
                        >
                          <span>Continue to {oauthRequest.client.name}</span>
                          <ExternalLink className="w-4 h-4 shrink-0" />
                        </a>
                      )}
                      {!noRedirectFlag && !stayOnPage && (
                        <button
                          type="button"
                          onClick={() => setStayOnPage(true)}
                          className="py-2.5 px-4 min-h-[44px] text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-xl transition-colors whitespace-nowrap"
                        >
                          Stay on page
                        </button>
                      )}
                    </div>
                  </div>
                </>
              ) : (
                <>
                  {/* Section 1: Active Account Identity (when signed in as Business) */}
                  {isBusinessUser && snapshot && (
                    <div className="px-6 sm:px-8 py-5 flex items-center justify-between gap-4 bg-slate-50/60">
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-[#0F172A] text-white flex items-center justify-center shrink-0">
                          <Building2 className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-slate-900 truncate">
                            {business?.displayName || 'Business Account'}
                          </div>
                          <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                            <span>{snapshot.user.fullName}</span>
                            <span className="text-slate-300">·</span>
                            <span>{snapshot.activeBusinessRole}</span>
                          </div>
                          {business?.connectMerchantId && (
                            <div className="font-mono text-[11px] text-slate-500 tabular-nums mt-0.5 truncate">
                              {business.connectMerchantId}
                            </div>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onSignOutPreserveRoute()}
                        className="text-xs font-semibold text-[#2563EB] hover:text-blue-700 whitespace-nowrap shrink-0"
                      >
                        Switch account
                      </button>
                    </div>
                  )}

                  {/* Section 2: Hairline-Separated Requested Permissions */}
                  <div className="px-6 sm:px-8 py-6 space-y-4">
                    <div className="flex items-baseline justify-between gap-2">
                      <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                        Requested Permissions
                      </h2>
                      <span className="text-xs text-slate-400 tabular-nums">
                        {oauthRequest.scopes.length}{' '}
                        {oauthRequest.scopes.length === 1 ? 'scope' : 'scopes'}
                      </span>
                    </div>

                    <ul className="divide-y divide-slate-100">
                      {oauthRequest.scopes.map((scopeItem) => (
                        <li
                          key={scopeItem.id}
                          className="py-3.5 first:pt-1 last:pb-0 flex items-start justify-between gap-4"
                        >
                          <div className="flex items-start gap-3 min-w-0">
                            <div className="w-5 h-5 rounded-full bg-blue-50 text-[#2563EB] flex items-center justify-center shrink-0 mt-0.5">
                              <Check className="w-3 h-3 stroke-[2.5]" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-slate-900">
                                {scopeItem.label}
                              </div>
                              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                                {scopeItem.description}
                              </p>
                            </div>
                          </div>
                          <span className="font-mono text-[11px] text-slate-400 shrink-0 pt-0.5">
                            {scopeItem.id}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Section 3: Authentication Gate OR Decision Footer */}
                  {!isAuthenticated || !snapshot ? (
                    <div className="px-6 sm:px-8 py-6 space-y-5 bg-slate-50/40">
                      <div className="space-y-1">
                        <h2 className="text-sm font-bold text-slate-900">
                          Sign in to your Business account
                        </h2>
                        <p className="text-xs text-slate-500">
                          Authenticate as a Business Owner or Admin to approve this connection.
                        </p>
                      </div>

                      {authError && (
                        <div
                          role="alert"
                          className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium"
                        >
                          {authError}
                        </div>
                      )}

                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          submitBusinessLogin(email, password);
                        }}
                        className="space-y-3.5"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label
                              htmlFor="oauth-login-email"
                              className="block text-xs font-medium text-slate-700 mb-1.5"
                            >
                              Business Email
                            </label>
                            <input
                              id="oauth-login-email"
                              type="email"
                              required
                              value={email}
                              onChange={(e) => setEmail(e.target.value)}
                              placeholder="merchant@company.com"
                              className="w-full px-3.5 py-2.5 min-h-[42px] text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor="oauth-login-password"
                              className="block text-xs font-medium text-slate-700 mb-1.5"
                            >
                              Password
                            </label>
                            <div className="relative">
                              <input
                                id="oauth-login-password"
                                type={showPassword ? 'text' : 'password'}
                                required
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                placeholder="Enter password"
                                className="w-full pl-3.5 pr-10 py-2.5 min-h-[42px] text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                              />
                              <button
                                type="button"
                                aria-label={showPassword ? 'Hide password' : 'Show password'}
                                onClick={() => setShowPassword((v) => !v)}
                                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700"
                              >
                                {showPassword ? (
                                  <EyeOff className="w-4 h-4" />
                                ) : (
                                  <Eye className="w-4 h-4" />
                                )}
                              </button>
                            </div>
                          </div>
                        </div>

                        <button
                          type="submit"
                          disabled={authSubmitting}
                          className="w-full py-2.5 px-4 min-h-[44px] text-sm font-semibold text-white bg-[#2563EB] hover:bg-blue-700 disabled:opacity-60 rounded-xl transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
                        >
                          <span>{authSubmitting ? 'Signing in...' : 'Sign in to continue'}</span>
                          <ArrowRight className="w-4 h-4" />
                        </button>
                      </form>
                    </div>
                  ) : !isBusinessUser ? (
                    <div className="px-6 sm:px-8 py-6 space-y-4 bg-amber-50/40">
                      <div className="space-y-1">
                        <div className="text-sm font-bold text-amber-950">
                          Business account required
                        </div>
                        <p className="text-xs text-amber-900/90 leading-relaxed">
                          You are signed in as{' '}
                          <span className="font-semibold">{snapshot.user.fullName}</span> (Personal
                          account). OAuth 2.0 Connect authorizations are restricted to Business
                          merchant accounts.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onSignOutPreserveRoute()}
                        className="w-full py-2.5 px-4 min-h-[44px] text-sm font-semibold text-white bg-[#0F172A] hover:bg-slate-800 rounded-xl transition-colors whitespace-nowrap"
                      >
                        Sign out &amp; switch to a Business account
                      </button>
                    </div>
                  ) : (
                    <div className="px-6 sm:px-8 py-6 space-y-4 bg-slate-50/40">
                      {!canApproveRole && (
                        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                          Only a Business Owner or Admin can authorize external OAuth Connect
                          platforms.
                        </div>
                      )}

                      {decisionError && (
                        <div
                          role="alert"
                          className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium"
                        >
                          {decisionError}
                        </div>
                      )}

                      <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-3">
                        <button
                          type="button"
                          disabled={decisionSubmitting}
                          onClick={() => handleDecision('deny')}
                          className="sm:w-36 py-2.5 px-4 min-h-[44px] text-sm font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-xl transition-colors whitespace-nowrap"
                        >
                          Decline
                        </button>
                        <button
                          type="button"
                          disabled={decisionSubmitting || !canApproveRole}
                          onClick={() => handleDecision('approve')}
                          className="flex-1 py-2.5 px-5 min-h-[44px] text-sm font-semibold text-white bg-[#2563EB] hover:bg-blue-700 disabled:opacity-50 rounded-xl transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
                        >
                          <ShieldCheck className="w-4 h-4 shrink-0" />
                          <span>
                            {decisionSubmitting
                              ? 'Authorizing...'
                              : `Authorize ${oauthRequest.client.name}`}
                          </span>
                        </button>
                      </div>

                      <div className="text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2 pt-1">
                        <span>
                          Redirects to{' '}
                          <span className="font-mono text-slate-700">{callbackHost}</span>
                        </span>
                        <span>Revocable anytime in API Keys</span>
                      </div>
                    </div>
                  )}
                </>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
};
