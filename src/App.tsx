import React, { useEffect, useState } from 'react';
import { LoomaBrandMark } from './components/LoomaBrandMark';
import {
  Menu,
  X,
  Home,
  Wallet,
  Globe,
  ReceiptText,
  Send,
  ArrowDownLeft,
  Landmark,
  Repeat,
  ShieldCheck,
  Settings,
  LayoutGrid,
  ShoppingBag,
  Building2,
  Inbox,
  ArrowUpRight,
  RotateCcw,
  Link2,
  Users,
  BarChart3,
  Plug,
  KeyRound,
  Webhook,
  BookOpen,
  Activity,
  Scale,
  AlertTriangle,
  FileText,
  LogOut,
} from 'lucide-react';
import { PlatformSnapshot, ProjectAppId, WorkspaceId } from './types';
import { formatAdminRoleLabel } from './core/compliance';
import { apiFetch, setAuthToken } from './utils/api';
import { AuthPage } from './components/AuthPage';
import { PersonalWorkspace } from './components/PersonalWorkspace';
import { BusinessWorkspace } from './components/BusinessWorkspace';
import { DeveloperWorkspace } from './components/CreatorAndDeveloperWorkspaces';
import { AdminWorkspace } from './components/AdminWorkspace';
import { HostedCheckoutPage } from './components/HostedCheckoutPage';
import { PaymentLinkPage } from './components/PaymentLinkPage';
import { OAuthAuthorizePage } from './components/OAuthAuthorizePage';

interface NavSubItem {
  label: string;
  path: string;
  icon: React.ComponentType<{ className?: string }>;
}

const WORKSPACE_ROUTES: Record<
  WorkspaceId,
  { title: string; project: ProjectAppId; defaultPath: string; items: NavSubItem[] }
> = {
  personal: {
    title: 'Personal',
    project: 'core-pay',
    defaultPath: '/personal',
    items: [
      { label: 'Home', path: '/personal', icon: Home },
      { label: 'Add Money', path: '/personal/wallet', icon: Wallet },
      { label: 'Accounts', path: '/personal/accounts', icon: Globe },
      { label: 'Activity', path: '/personal/transactions', icon: ReceiptText },
      { label: 'Send Money', path: '/personal/send', icon: Send },
      { label: 'Bank Transfer', path: '/personal/bank-transfer', icon: Building2 },
      { label: 'Request Money', path: '/personal/receive', icon: ArrowDownLeft },
      { label: 'Recurring Bills', path: '/personal/subscriptions', icon: Repeat },
      { label: 'Security', path: '/personal/security', icon: ShieldCheck },
      { label: 'Settings', path: '/personal/settings', icon: Settings },
    ],
  },
  business: {
    title: 'Business',
    project: 'core-pay',
    defaultPath: '/business',
    items: [
      { label: 'Overview', path: '/business', icon: LayoutGrid },
      { label: 'Checkout Integration', path: '/business/checkout', icon: Plug },
      { label: 'Accounts', path: '/business/accounts', icon: Building2 },
      { label: 'Banks & MoMo', path: '/business/payment-methods', icon: Landmark },
      { label: 'Collections', path: '/business/collections', icon: Inbox },
      { label: 'Payouts', path: '/business/payouts', icon: ArrowUpRight },
      { label: 'Refunds', path: '/business/refunds', icon: RotateCcw },
      { label: 'Payment Links', path: '/business/payment-links', icon: Link2 },
      { label: 'Subscriptions', path: '/business/subscriptions', icon: Repeat },
      { label: 'Transactions', path: '/business/transactions', icon: ReceiptText },
      { label: 'Team', path: '/business/team', icon: Users },
      { label: 'Reports', path: '/business/reports', icon: BarChart3 },
      { label: 'API Keys', path: '/business/api-keys', icon: KeyRound },
      { label: 'Settings', path: '/business/settings', icon: Settings },
    ],
  },
  developers: {
    title: 'Developers',
    project: 'developer-portal',
    defaultPath: '/developers',
    items: [
      { label: 'Overview', path: '/developers', icon: LayoutGrid },
      { label: 'Applications', path: '/developers/apps', icon: Plug },
      { label: 'API Keys', path: '/developers/api-keys', icon: KeyRound },
      { label: 'Webhooks', path: '/developers/webhooks', icon: Webhook },
      { label: 'Event Logs', path: '/developers/events', icon: Activity },
      { label: 'API Reference', path: '/developers/documentation', icon: BookOpen },
      { label: 'Usage', path: '/developers/usage', icon: BarChart3 },
    ],
  },
  admin: {
    title: 'Administration',
    project: 'admin-console',
    defaultPath: '/admin',
    items: [
      { label: 'Overview', path: '/admin', icon: LayoutGrid },
      { label: 'Ledger', path: '/admin/ledger', icon: Scale },
      { label: 'Verification Queue', path: '/admin/kyc', icon: ShieldCheck },
      { label: 'Compliance', path: '/admin/compliance', icon: FileText },
      { label: 'Risk Review', path: '/admin/risk', icon: AlertTriangle },
      { label: 'Providers', path: '/admin/providers', icon: Plug },
      { label: 'Settlements', path: '/admin/settlements', icon: ArrowUpRight },
      { label: 'Reconciliation', path: '/admin/reconciliation', icon: Repeat },
      { label: 'Users', path: '/admin/users', icon: Users },
      { label: 'Accounts', path: '/admin/accounts', icon: Building2 },
      { label: 'Transactions', path: '/admin/transactions', icon: ReceiptText },
      { label: 'Merchants', path: '/admin/merchants', icon: ShoppingBag },
      { label: 'Audit Trail', path: '/admin/audit', icon: Activity },
      { label: 'Markets', path: '/admin/settings', icon: Globe },
    ],
  },
};

function stripQuery(rawPath: string): string {
  const qIndex = rawPath.indexOf('?');
  const pathOnly = qIndex >= 0 ? rawPath.slice(0, qIndex) : rawPath;
  return pathOnly.replace(/\/+$/, '') || '/';
}

function isStandalonePortalPath(pathname: string): boolean {
  const cleaned = stripQuery(pathname);
  return cleaned.startsWith('/developers') || cleaned.startsWith('/admin');
}

function parseHostedRoute(
  pathname: string
): { mode: 'payment-link' | 'checkout' | 'oauth-authorize'; identifier: string } | null {
  const cleaned = stripQuery(pathname);
  if (cleaned === '/oauth/authorize' || cleaned === '/connect/oauth/authorize') {
    return { mode: 'oauth-authorize', identifier: 'authorize' };
  }
  const payMatch = cleaned.match(/^\/pay\/([^/]+)$/);
  if (payMatch) {
    return { mode: 'payment-link', identifier: decodeURIComponent(payMatch[1]) };
  }
  const checkoutMatch = cleaned.match(/^\/checkout\/([^/]+)$/);
  if (checkoutMatch) {
    return { mode: 'checkout', identifier: decodeURIComponent(checkoutMatch[1]) };
  }
  return null;
}

function isPublicHostedPath(pathname: string): boolean {
  return parseHostedRoute(pathname) !== null;
}

function normalizePath(rawPath: string): string {
  const qIndex = rawPath.indexOf('?');
  const query = qIndex >= 0 ? rawPath.slice(qIndex) : '';
  const cleaned = stripQuery(rawPath);
  if (cleaned === '/' || cleaned === '/auth' || cleaned === '/login' || cleaned === '/signup') {
    return cleaned;
  }
  if (isPublicHostedPath(cleaned)) {
    return `${cleaned}${query}`;
  }
  if (cleaned.startsWith('/creator')) return '/personal';
  const allValidPaths = Object.values(WORKSPACE_ROUTES).flatMap((w) => w.items.map((i) => i.path));
  if (allValidPaths.includes(cleaned)) return cleaned;
  if (cleaned === '/business/connect') return '/business/api-keys';
  if (cleaned.startsWith('/business')) return '/business';
  if (cleaned.startsWith('/developers')) return '/developers';
  if (cleaned.startsWith('/admin')) return '/admin';
  return '/personal';
}

function resolveWorkspaceFromPath(pathname: string): WorkspaceId {
  const cleaned = stripQuery(pathname);
  if (cleaned.startsWith('/business')) return 'business';
  if (cleaned.startsWith('/developers')) return 'developers';
  if (cleaned.startsWith('/admin')) return 'admin';
  return 'personal';
}

function formatRoleLabel(role: string): string {
  switch (role) {
    case 'OWNER':
      return 'Business Owner';
    case 'ADMIN':
      return 'Business Admin';
    case 'FINANCE_STAFF':
      return 'Finance Team';
    case 'VIEWER':
      return 'Viewer';
    default:
      return 'Personal Account';
  }
}

export function App() {
  const [currentPath, setCurrentPath] = useState<string>(() =>
    normalizePath(`${window.location.pathname}${window.location.search}`)
  );
  const [snapshot, setSnapshot] = useState<PlatformSnapshot | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [sessionRestoring, setSessionRestoring] = useState<boolean>(
    () => !isStandalonePortalPath(window.location.pathname)
  );
  const [loading, setLoading] = useState<boolean>(() => isStandalonePortalPath(window.location.pathname));
  const [error, setError] = useState<string | null>(null);
  const [switchingUser, setSwitchingUser] = useState<boolean>(false);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : false
  );

  const isStandalonePortal = isStandalonePortalPath(currentPath);
  const hostedRoute = parseHostedRoute(currentPath);

  useEffect(() => {
    const onPopState = () => {
      setCurrentPath(normalizePath(`${window.location.pathname}${window.location.search}`));
      setSidebarOpen(false);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (!sidebarOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSidebarOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sidebarOpen]);

  // Automatically restore active HttpOnly session across page reloads until user logs out
  useEffect(() => {
    if (isStandalonePortal) {
      setSessionRestoring(false);
      return;
    }
    let cancelled = false;
    async function restoreSession() {
      try {
        const res = await apiFetch('/v1/auth/session');
        if (!res.ok) {
          setAuthToken(null);
          return;
        }
        const data = await res.json();
        if (cancelled) return;
        if (data?.authenticated && data?.token && data?.snapshot) {
          setAuthToken(data.token);
          setSnapshot(data.snapshot);
          setIsAuthenticated(true);
        } else {
          setAuthToken(null);
        }
      } catch {
        // Stay on auth page if session check fails
      } finally {
        if (!cancelled) setSessionRestoring(false);
      }
    }
    restoreSession();
    return () => {
      cancelled = true;
    };
  }, [isStandalonePortal]);

  // Load standalone Developer/Admin portal snapshot when accessed directly by URL
  useEffect(() => {
    if (!isStandalonePortal) return;
    let cancelled = false;
    async function loadPortalSnapshot() {
      try {
        setLoading(true);
        const res = await apiFetch('/v1/auth/session');
        if (!res.ok) {
          setAuthToken(null);
          throw new Error('Unable to load portal right now.');
        }
        const data = await res.json();
        if (cancelled) return;
        if (data?.authenticated && data?.token && data?.snapshot) {
          setAuthToken(data.token);
          setSnapshot(data.snapshot);
          setIsAuthenticated(true);
        } else {
          setAuthToken(null);
          setIsAuthenticated(false);
          setSnapshot(null);
        }
      } catch (err: any) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    loadPortalSnapshot();
    return () => {
      cancelled = true;
    };
  }, [isStandalonePortal]);

  // Enforce strict Personal vs Business dashboard isolation whenever authenticated
  // (allow public hosted /pay/:slug and /checkout/:id pages to open directly on the app domain)
  useEffect(() => {
    if (isStandalonePortal || hostedRoute || !isAuthenticated || !snapshot) return;
    const expectedPrefix = snapshot.user.accountType === 'BUSINESS' ? '/business' : '/personal';
    if (!currentPath.startsWith(expectedPrefix)) {
      window.history.replaceState({}, '', expectedPrefix);
      setCurrentPath(expectedPrefix);
    }
  }, [isStandalonePortal, hostedRoute, isAuthenticated, snapshot, currentPath]);

  // Track last visited workspace route so "Back to Business" always returns cleanly
  useEffect(() => {
    if (!hostedRoute && (currentPath.startsWith('/business') || currentPath.startsWith('/personal'))) {
      try {
        window.sessionStorage?.setItem('looma_last_workspace_path', currentPath);
      } catch {
        // Ignore storage errors
      }
    }
  }, [currentPath, hostedRoute]);

  async function refreshAuthenticatedSnapshot() {
    try {
      const res = await apiFetch('/v1/platform/snapshot');
      if (res.ok) {
        const data = await res.json();
        setSnapshot(data);
      }
    } catch {
      // Non-blocking background sync
    }
  }

  function navigateTo(path: string) {
    const target = normalizePath(path);
    if (!isPublicHostedPath(target) && !isStandalonePortal && isAuthenticated && snapshot) {
      const expectedPrefix = snapshot.user.accountType === 'BUSINESS' ? '/business' : '/personal';
      if (!target.startsWith(expectedPrefix)) {
        window.history.pushState({}, '', expectedPrefix);
        setCurrentPath(expectedPrefix);
        setSidebarOpen(false);
        return;
      }
    }
    window.history.pushState({}, '', target);
    setCurrentPath(target);
    setSidebarOpen(false);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function handleAuthenticated(params: { token: string; snapshot: PlatformSnapshot }) {
    setAuthToken(params.token);
    setSnapshot(params.snapshot);
    setIsAuthenticated(true);
    setError(null);
    const homePath = params.snapshot.user.accountType === 'BUSINESS' ? '/business' : '/personal';
    window.history.pushState({}, '', homePath);
    setCurrentPath(homePath);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  async function handleSignOut() {
    try {
      await apiFetch('/v1/auth/logout', { method: 'POST' });
    } catch {
      // Best-effort server revocation
    }
    setAuthToken(null);
    setSnapshot(null);
    setIsAuthenticated(false);
    setSidebarOpen(false);
    try {
      window.sessionStorage?.removeItem('looma_last_workspace_path');
    } catch {
      // Ignore storage errors
    }
    window.history.pushState({}, '', '/auth');
    setCurrentPath('/auth');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  async function handleSwitchAuthUser(userId: string) {
    setSwitchingUser(true);
    try {
      const res = await fetch('/v1/auth/switch-user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId }),
      });
      const data = await res.json();
      if (res.ok && data.snapshot) {
        setSnapshot(data.snapshot);
      }
    } finally {
      setSwitchingUser(false);
    }
  }

  // Public Hosted Checkout (/checkout/:id) & Reusable Payment Link (/pay/:slug)
  if (hostedRoute) {
    const savedLastPath = (() => {
      try {
        return window.sessionStorage?.getItem('looma_last_workspace_path') || null;
      } catch {
        return null;
      }
    })();

    const returnPath =
      isAuthenticated && snapshot
        ? snapshot.user.accountType === 'BUSINESS'
          ? hostedRoute.mode === 'oauth-authorize'
            ? '/business/api-keys'
            : hostedRoute.mode === 'checkout'
            ? '/business/checkout'
            : '/business/payment-links'
          : hostedRoute.mode === 'checkout'
          ? '/personal/accounts'
          : '/personal/receive'
        : savedLastPath || (hostedRoute.mode === 'checkout' ? '/business/checkout' : '/auth');

    const handleHostedBack = () => {
      if (isAuthenticated) {
        refreshAuthenticatedSnapshot();
      }
      window.history.pushState({}, '', returnPath);
      setCurrentPath(returnPath);
      window.scrollTo({ top: 0, behavior: 'auto' });
    };

    if (hostedRoute.mode === 'oauth-authorize') {
      return (
        <OAuthAuthorizePage
          snapshot={snapshot}
          isAuthenticated={isAuthenticated}
          sessionRestoring={sessionRestoring}
          onAuthenticatedPreserveRoute={(params) => {
            setAuthToken(params.token);
            setSnapshot(params.snapshot);
            setIsAuthenticated(true);
            setError(null);
          }}
          onSnapshotUpdated={setSnapshot}
          onSignOutPreserveRoute={async () => {
            try {
              await apiFetch('/v1/auth/logout', { method: 'POST' });
            } catch {
              // Best-effort revocation
            }
            setAuthToken(null);
            setSnapshot(null);
            setIsAuthenticated(false);
          }}
          onBack={handleHostedBack}
        />
      );
    }

    if (hostedRoute.mode === 'payment-link') {
      return (
        <PaymentLinkPage
          slug={hostedRoute.identifier}
          isAuthenticated={isAuthenticated}
          userAccountType={snapshot?.user.accountType}
          onPaymentCompleted={refreshAuthenticatedSnapshot}
          onBack={handleHostedBack}
        />
      );
    }

    return (
      <HostedCheckoutPage
        checkoutId={hostedRoute.identifier}
        isAuthenticated={isAuthenticated}
        userAccountType={snapshot?.user.accountType}
        onPaymentCompleted={refreshAuthenticatedSnapshot}
        onBack={handleHostedBack}
      />
    );
  }

  if (!isStandalonePortal && sessionRestoring) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-sm font-medium text-slate-500">Restoring your session...</div>
      </div>
    );
  }

  // Shared Authentication Page for all unauthenticated users
  if (!isAuthenticated || !snapshot) {
    return (
      <AuthPage
        initialMode={currentPath === '/signup' ? 'signup' : 'signin'}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  // Strictly lock workspace to user's accountType inside core-pay
  const activeWorkspace: WorkspaceId = isStandalonePortal
    ? resolveWorkspaceFromPath(currentPath)
    : snapshot?.user.accountType === 'BUSINESS'
    ? 'business'
    : 'personal';

  const workspaceConfig = WORKSPACE_ROUTES[activeWorkspace];
  const activeProject: ProjectAppId = workspaceConfig.project;

  const brandWordmark =
    activeProject === 'core-pay'
      ? activeWorkspace === 'business'
        ? 'Looma Pay Business'
        : 'Looma Pay'
      : activeProject === 'developer-portal'
      ? 'Looma Developers'
      : 'Looma Admin';

  const mobileTabs =
    activeWorkspace === 'personal'
      ? [
          { label: 'Home', path: '/personal', icon: Home },
          { label: 'Send', path: '/personal/send', icon: Send },
          { label: 'Activity', path: '/personal/transactions', icon: ReceiptText },
        ]
      : activeWorkspace === 'business'
      ? [
          { label: 'Overview', path: '/business', icon: LayoutGrid },
          { label: 'Checkout', path: '/business/checkout', icon: ShoppingBag },
          { label: 'Payouts', path: '/business/payouts', icon: ArrowUpRight },
        ]
      : activeWorkspace === 'developers'
      ? [
          { label: 'Overview', path: '/developers', icon: LayoutGrid },
          { label: 'API Keys', path: '/developers/api-keys', icon: KeyRound },
          { label: 'Webhooks', path: '/developers/webhooks', icon: Webhook },
        ]
      : [
          { label: 'Ledger', path: '/admin/ledger', icon: Scale },
          { label: 'Verify', path: '/admin/kyc', icon: ShieldCheck },
          { label: 'Risk', path: '/admin/risk', icon: AlertTriangle },
        ];

  const renderSidebarNavigationContent = (idSuffix: string) => (
    <div className="flex flex-col justify-between h-full">
      <div className="space-y-4">
        {/* Account Type Context Label */}
        {activeProject === 'core-pay' && (
          <div className="px-3 py-2 text-xs font-semibold text-slate-500 border-b border-slate-100">
            {activeWorkspace === 'business' ? 'Business Account' : 'Personal Account'}
          </div>
        )}

        {/* Navigation Links */}
        <nav aria-label={`${workspaceConfig.title} pages`} className="flex flex-col gap-1">
          {workspaceConfig.items.map((item) => {
            const Icon = item.icon;
            const active = currentPath === item.path;
            return (
              <a
                key={item.path}
                href={item.path}
                onClick={(e) => {
                  e.preventDefault();
                  navigateTo(item.path);
                }}
                className={`px-3 py-2.5 min-h-[42px] flex items-center gap-3 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-50 text-blue-700 font-semibold'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-blue-600' : 'text-slate-400'}`} />
                <span className="truncate">{item.label}</span>
              </a>
            );
          })}
        </nav>
      </div>

      {/* Signed-In User Card */}
      {snapshot && (
        <div className="pt-4 mt-6 border-t border-slate-200 space-y-3">
          {isStandalonePortal ? (
            <>
              <div>
                <label
                  htmlFor={`account-profile-select-${idSuffix}`}
                  className="block text-xs font-medium text-slate-500 mb-1.5"
                >
                  Signed in as
                </label>
                <select
                  id={`account-profile-select-${idSuffix}`}
                  disabled={switchingUser}
                  value={snapshot.user.id}
                  onChange={(e) => handleSwitchAuthUser(e.target.value)}
                  className="w-full px-3 py-2 min-h-[42px] text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {snapshot.users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.fullName}
                    </option>
                  ))}
                </select>
              </div>
              <div className="text-xs text-slate-500 space-y-0.5 px-0.5">
                <div className="font-medium text-slate-700 truncate">{snapshot.user.email}</div>
                <div>
                  {activeProject === 'admin-console'
                    ? `Role: ${formatAdminRoleLabel(snapshot.user.adminRole)}`
                    : formatRoleLabel(snapshot.activeBusinessRole)}
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="px-1 space-y-0.5">
                <div className="text-sm font-semibold text-slate-900 truncate">
                  {snapshot.user.fullName}
                </div>
                <div className="text-xs text-slate-500 truncate">{snapshot.user.email}</div>
                <div className="text-xs text-slate-500 pt-0.5">
                  {activeWorkspace === 'business'
                    ? `${snapshot.businesses[0]?.displayName || 'Business'} · ${formatRoleLabel(snapshot.activeBusinessRole)}`
                    : 'Personal Account'}
                </div>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full px-3 py-2 min-h-[40px] flex items-center justify-center gap-2 text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors"
              >
                <LogOut className="w-3.5 h-3.5 text-slate-500" />
                <span>Sign Out</span>
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 overflow-x-hidden">
      {/* Clean Minimal Top Bar */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
        {/* Mobile Top Bar (< md): 56px */}
        <div className="flex md:hidden items-center justify-between gap-3 px-3 h-14">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              aria-expanded={sidebarOpen}
              onClick={() => setSidebarOpen(true)}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <a
              href={workspaceConfig.defaultPath}
              onClick={(e) => {
                e.preventDefault();
                navigateTo(workspaceConfig.defaultPath);
              }}
              className="min-w-0 inline-flex items-center"
            >
              <LoomaBrandMark label={brandWordmark} size="sm" />
            </a>
          </div>
        </div>

        {/* Desktop Top Bar (md+) */}
        <div className="hidden md:flex items-center gap-3 px-6 h-16">
          <button
            type="button"
            aria-label={sidebarOpen ? 'Close navigation sidebar' : 'Open navigation sidebar'}
            aria-expanded={sidebarOpen}
            onClick={() => setSidebarOpen((prev) => !prev)}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 shrink-0 transition-colors"
          >
            <Menu className="w-5 h-5" />
          </button>
          <a
            href={workspaceConfig.defaultPath}
            onClick={(e) => {
              e.preventDefault();
              navigateTo(workspaceConfig.defaultPath);
            }}
            className="shrink-0 inline-flex items-center"
          >
            <LoomaBrandMark label={brandWordmark} size="md" />
          </a>
        </div>
      </header>

      {/* Mobile Navigation Drawer */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-50 md:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
            onClick={() => setSidebarOpen(false)}
          />
          <div className="relative z-10 w-[84vw] max-w-xs bg-white h-full overflow-y-auto p-4 shadow-xl flex flex-col">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-200">
              <span className="text-base font-bold text-slate-900 tracking-tight">
                {brandWordmark}
              </span>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setSidebarOpen(false)}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {renderSidebarNavigationContent('mobile')}
          </div>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col md:flex-row min-w-0">
        {sidebarOpen && (
          <aside
            aria-label={`${workspaceConfig.title} sidebar`}
            className="hidden md:flex md:w-64 bg-white border-r border-slate-200 shrink-0 flex-col p-4"
          >
            {renderSidebarNavigationContent('desktop')}
          </aside>
        )}

        <main className="flex-1 min-w-0 px-4 py-6 sm:px-6 lg:px-8 lg:py-8 pb-24 md:pb-10 max-w-6xl w-full mx-auto">
          {loading && (
            <div className="p-12 text-center text-sm text-slate-500">
              Loading your accounts...
            </div>
          )}

          {error && (
            <div className="p-5 bg-red-50 border border-red-200 rounded-xl text-sm text-red-800">
              {error}
            </div>
          )}

          {!loading && snapshot && (
            <>
              {activeWorkspace === 'personal' && (
                <PersonalWorkspace
                  snapshot={snapshot}
                  subRoute={currentPath}
                  onNavigate={navigateTo}
                  onRefreshSnapshot={setSnapshot}
                />
              )}
              {activeWorkspace === 'business' && (
                <BusinessWorkspace
                  snapshot={snapshot}
                  subRoute={currentPath}
                  onNavigate={navigateTo}
                  onRefreshSnapshot={setSnapshot}
                />
              )}
              {activeWorkspace === 'developers' && (
                <DeveloperWorkspace
                  snapshot={snapshot}
                  subRoute={currentPath}
                  onNavigate={navigateTo}
                  onRefreshSnapshot={setSnapshot}
                />
              )}
              {activeWorkspace === 'admin' && (
                <AdminWorkspace
                  snapshot={snapshot}
                  subRoute={currentPath}
                  onRefreshSnapshot={setSnapshot}
                  onSwitchUser={handleSwitchAuthUser}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Mobile Fixed Bottom Tab Bar (< md): 64px height */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-4 items-center px-1"
      >
        {mobileTabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = currentPath === tab.path;
          return (
            <button
              key={tab.path}
              type="button"
              onClick={() => navigateTo(tab.path)}
              className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-lg transition-colors ${
                isActive ? 'text-blue-600 font-semibold' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[11px] leading-tight whitespace-nowrap">{tab.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setSidebarOpen(true)}
          className="min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-lg text-slate-500 hover:text-slate-900"
        >
          <Menu className="w-5 h-5" />
          <span className="text-[11px] leading-tight whitespace-nowrap">Menu</span>
        </button>
      </nav>

      {/* Clean Minimal Footer */}
      <footer className="hidden md:flex px-6 py-4 bg-white border-t border-slate-200 text-xs text-slate-500 items-center justify-between gap-4">
        <div>© 2026 Looma Pay · Personal &amp; Business Payments</div>
        <div>Protected with bank-grade encryption and multi-factor authentication</div>
      </footer>
    </div>
  );
}

export default App;
