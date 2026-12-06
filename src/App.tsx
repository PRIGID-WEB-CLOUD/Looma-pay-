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
  CreditCard,
  LogOut,
  ChevronDown,
  ChevronRight,
  Layers,
  ShieldAlert,
  CheckCircle2,
  UserPlus,
  GitFork,
  ArrowLeftRight,
  FileCheck2,
} from 'lucide-react';
import { PlatformSnapshot, ProjectAppId, WorkspaceId } from './types';
import { formatAdminRoleLabel } from './core/compliance';
import { apiFetch, setAuthToken } from './utils/api';
import { AuthPage } from './components/AuthPage';
import { AdminAuthPage } from './components/AdminAuthPage';
import { PersonalWorkspace } from './components/PersonalWorkspace';
import { BusinessWorkspace } from './components/BusinessWorkspace';
import { DeveloperWorkspace } from './components/CreatorAndDeveloperWorkspaces';
import { AdminWorkspace } from './components/AdminWorkspace';
import { HostedCheckoutPage } from './components/HostedCheckoutPage';
import { PaymentLinkPage } from './components/PaymentLinkPage';
import { OAuthAuthorizePage } from './components/OAuthAuthorizePage';
import { PublicInvoicePage } from './components/PublicInvoicePage';
import { PlatformSuiteView, SuiteSection } from './components/PlatformSuiteView';
import {
  SessionRestoreOrbitLoader,
  SESSION_RESTORE_MIN_DURATION_MS,
} from './components/SessionRestoreOrbitLoader';
import { VerificationKycKybView } from './components/VerificationKycKybView';

import {
  SidebarIconKey,
  SidebarNavSpec,
  WORKSPACE_SIDEBAR_CONFIG,
  getAllWorkspaceSidebarPaths,
  groupSidebarItemsBySection,
} from './utils/sidebarNavigation';

const SIDEBAR_ICONS: Record<SidebarIconKey, React.ComponentType<{ className?: string }>> = {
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
  CreditCard,
  Layers,
  ShieldAlert,
  CheckCircle2,
  UserPlus,
  GitFork,
  ArrowLeftRight,
  FileCheck2,
};

function resolvePlatformSuiteSection(workspace: WorkspaceId, pathname: string): SuiteSection | null {
  const cleaned = stripQuery(pathname);
  if (workspace === 'personal') {
    if (cleaned === '/personal/platform/fx' || cleaned === '/personal/platform' || cleaned === '/personal/fx-cards') {
      return 'fx';
    }
    if (cleaned === '/personal/platform/beneficiaries') return 'beneficiaries';
    if (cleaned === '/personal/platform/virtual-accounts') return 'virtual_accounts';
    if (cleaned === '/personal/platform/cards') return 'cards';
    return null;
  }
  if (workspace === 'business') {
    if (cleaned === '/business/platform/invoices' || cleaned === '/business/platform') return 'invoices';
    if (cleaned === '/business/platform/marketplace') return 'marketplace';
    if (cleaned === '/business/platform/splits') return 'splits';
    if (cleaned === '/business/platform/fx') return 'fx';
    if (cleaned === '/business/platform/beneficiaries') return 'beneficiaries';
    if (cleaned === '/business/platform/disputes') return 'disputes';
    if (cleaned === '/business/platform/settlements') return 'settlements';
    if (cleaned === '/business/platform/tax') return 'tax';
    if (cleaned === '/business/platform/virtual-accounts') return 'virtual_accounts';
    if (cleaned === '/business/platform/cards') return 'cards';
    return null;
  }
  if (workspace === 'admin') {
    if (cleaned === '/admin/platform/connect' || cleaned === '/admin/platform') return 'connect_truth';
    if (cleaned === '/admin/platform/treasury') return 'treasury';
    if (cleaned === '/admin/platform/settlement-accounts') return 'settlement_accounts';
    if (cleaned === '/admin/platform/tax') return 'tax';
    if (cleaned === '/admin/platform/risk-disputes') return 'risk_disputes';
    if (cleaned === '/admin/platform/merchants') return 'marketplace';
    if (cleaned === '/admin/platform/splits') return 'splits';
    if (cleaned === '/admin/platform/invoices') return 'invoices';
    return null;
  }
  return null;
}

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
): { mode: 'payment-link' | 'checkout' | 'oauth-authorize' | 'invoice'; identifier: string } | null {
  const cleaned = stripQuery(pathname);
  if (cleaned === '/oauth/authorize' || cleaned === '/connect/oauth/authorize') {
    return { mode: 'oauth-authorize', identifier: 'authorize' };
  }
  const invoiceMatch = cleaned.match(/^\/invoice\/([^/]+)$/);
  if (invoiceMatch) {
    return { mode: 'invoice', identifier: decodeURIComponent(invoiceMatch[1]) };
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
  if (
    cleaned === '/' ||
    cleaned === '/auth' ||
    cleaned === '/login' ||
    cleaned === '/signup' ||
    cleaned === '/admin/login'
  ) {
    return cleaned;
  }
  if (isPublicHostedPath(cleaned)) {
    return `${cleaned}${query}`;
  }
  if (cleaned.startsWith('/creator')) return '/personal';
  if (cleaned === '/personal/fx-cards' || cleaned === '/personal/platform') return '/personal/platform/fx';
  if (cleaned === '/business/platform') return '/business/platform/invoices';
  if (cleaned === '/admin/platform') return '/admin/platform/connect';
  const allValidPaths = getAllWorkspaceSidebarPaths();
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
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(false);
  const [platformSuiteOpen, setPlatformSuiteOpen] = useState<boolean>(true);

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
    const minVisibleMs = isPublicHostedPath(window.location.pathname)
      ? 0
      : SESSION_RESTORE_MIN_DURATION_MS;
    const minDelay =
      minVisibleMs > 0
        ? new Promise<void>((resolve) => {
            window.setTimeout(resolve, minVisibleMs);
          })
        : Promise.resolve();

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
        await minDelay;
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
        const isAdminPortal = stripQuery(window.location.pathname).startsWith('/admin');
        const res = await apiFetch(isAdminPortal ? '/v1/auth/session?scope=admin' : '/v1/auth/session');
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

  // Redirect already-authenticated Admin officers from /admin/login into /admin
  useEffect(() => {
    if (
      stripQuery(currentPath) === '/admin/login' &&
      isAuthenticated &&
      snapshot &&
      snapshot.activePermissions.canAccessAdmin &&
      snapshot.user.adminRole !== 'NONE'
    ) {
      window.history.replaceState({}, '', '/admin');
      setCurrentPath('/admin');
    }
  }, [currentPath, isAuthenticated, snapshot]);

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
      const isAdminPortal = stripQuery(window.location.pathname).startsWith('/admin');
      const res = await apiFetch(isAdminPortal ? '/v1/platform/snapshot?scope=admin' : '/v1/platform/snapshot');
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
    const shouldCloseDrawer = typeof window !== 'undefined' && window.innerWidth < 768;
    if (!isPublicHostedPath(target) && !isStandalonePortal && isAuthenticated && snapshot) {
      const expectedPrefix = snapshot.user.accountType === 'BUSINESS' ? '/business' : '/personal';
      if (!target.startsWith(expectedPrefix)) {
        window.history.pushState({}, '', expectedPrefix);
        setCurrentPath(expectedPrefix);
        if (shouldCloseDrawer) setSidebarOpen(false);
        return;
      }
    }
    window.history.pushState({}, '', target);
    setCurrentPath(target);
    if (shouldCloseDrawer) setSidebarOpen(false);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function handleAuthenticated(params: { token: string; snapshot: PlatformSnapshot }) {
    setAuthToken(params.token);
    setSnapshot(params.snapshot);
    setIsAuthenticated(true);
    setError(null);
    setSidebarOpen(false);
    const homePath = params.snapshot.user.accountType === 'BUSINESS' ? '/business' : '/personal';
    window.history.pushState({}, '', homePath);
    setCurrentPath(homePath);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function handleAdminAuthenticated(params: { token: string; snapshot: PlatformSnapshot }) {
    setAuthToken(params.token);
    setSnapshot(params.snapshot);
    setIsAuthenticated(true);
    setError(null);
    setSidebarOpen(false);
    const cleaned = stripQuery(currentPath);
    const targetAdminPath =
      cleaned.startsWith('/admin') && cleaned !== '/admin/login' ? currentPath : '/admin';
    window.history.pushState({}, '', targetAdminPath);
    setCurrentPath(targetAdminPath);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  async function handleSignOut() {
    const wasAdminRoute = stripQuery(currentPath).startsWith('/admin');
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
    const nextAuthPath = wasAdminRoute ? '/admin/login' : '/auth';
    window.history.pushState({}, '', nextAuthPath);
    setCurrentPath(nextAuthPath);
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
            : hostedRoute.mode === 'invoice'
            ? '/business/platform/invoices'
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

    if (hostedRoute.mode === 'invoice') {
      return (
        <PublicInvoicePage
          token={hostedRoute.identifier}
          onPaymentCompleted={refreshAuthenticatedSnapshot}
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

  const isAdminRoute = stripQuery(currentPath).startsWith('/admin');

  if (isAdminRoute) {
    if (loading && !snapshot) {
      return <SessionRestoreOrbitLoader />;
    }
    if (
      !isAuthenticated ||
      !snapshot ||
      !snapshot.activePermissions.canAccessAdmin ||
      snapshot.user.adminRole === 'NONE'
    ) {
      return (
        <AdminAuthPage
          currentUser={isAuthenticated && snapshot ? snapshot.user : null}
          onAuthenticated={handleAdminAuthenticated}
          onNavigateToStandardAuth={() => {
            window.history.pushState({}, '', '/auth');
            setCurrentPath('/auth');
            window.scrollTo({ top: 0, behavior: 'auto' });
          }}
          onReturnToUserWorkspace={
            isAuthenticated && snapshot
              ? () => {
                  const home = snapshot.user.accountType === 'BUSINESS' ? '/business' : '/personal';
                  window.history.pushState({}, '', home);
                  setCurrentPath(home);
                  window.scrollTo({ top: 0, behavior: 'auto' });
                }
              : undefined
          }
          onSignOutCurrentSession={async () => {
            try {
              await apiFetch('/v1/auth/logout', { method: 'POST' });
            } catch {
              // Best-effort revocation
            }
            setAuthToken(null);
            setSnapshot(null);
            setIsAuthenticated(false);
          }}
        />
      );
    }
  }

  if (!isStandalonePortal && sessionRestoring) {
    return <SessionRestoreOrbitLoader />;
  }

  // Shared Authentication Page for all unauthenticated Personal & Business users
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

  const workspaceConfig = WORKSPACE_SIDEBAR_CONFIG[activeWorkspace];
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

  const sidebarSections = groupSidebarItemsBySection(workspaceConfig.items);

  const renderSidebarNavItem = (item: SidebarNavSpec) => {
    const Icon = SIDEBAR_ICONS[item.iconKey];
    if (item.children && item.children.length > 0) {
      const groupHasActive = item.children.some((c) => currentPath === c.path);
      return (
        <div key={item.path} className="space-y-0.5 py-0.5">
          <button
            type="button"
            aria-expanded={platformSuiteOpen}
            onClick={() => setPlatformSuiteOpen((prev) => !prev)}
            className={`w-full px-3 py-2.5 min-h-[42px] flex items-center justify-between gap-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
              groupHasActive
                ? 'text-blue-700 font-semibold'
                : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            <span className="flex items-center gap-3 min-w-0">
              <Icon
                className={`w-4 h-4 shrink-0 ${groupHasActive ? 'text-blue-600' : 'text-slate-400'}`}
              />
              <span className="truncate">{item.label}</span>
            </span>
            {platformSuiteOpen ? (
              <ChevronDown className="w-4 h-4 shrink-0 text-slate-400" />
            ) : (
              <ChevronRight className="w-4 h-4 shrink-0 text-slate-400" />
            )}
          </button>
          {platformSuiteOpen && (
            <div className="pl-4 flex flex-col gap-0.5">
              {item.children.map((child) => {
                const ChildIcon = SIDEBAR_ICONS[child.iconKey];
                const childActive = currentPath === child.path;
                return (
                  <a
                    key={child.path}
                    href={child.path}
                    onClick={(e) => {
                      e.preventDefault();
                      navigateTo(child.path);
                    }}
                    className={`px-3 py-2 min-h-[38px] flex items-center gap-2.5 rounded-lg text-[13px] font-medium transition-colors whitespace-nowrap ${
                      childActive
                        ? 'bg-blue-50 text-blue-700 font-semibold'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    <ChildIcon
                      className={`w-3.5 h-3.5 shrink-0 ${childActive ? 'text-blue-600' : 'text-slate-400'}`}
                    />
                    <span className="truncate">{child.label}</span>
                  </a>
                );
              })}
            </div>
          )}
        </div>
      );
    }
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
  };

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
        <nav aria-label={`${workspaceConfig.title} pages`} className="flex flex-col gap-3">
          {sidebarSections.map((group, idx) => (
            <div
              key={group.title}
              className={idx > 0 ? 'pt-3 border-t border-slate-100 flex flex-col gap-1' : 'flex flex-col gap-1'}
            >
              <div className="px-3 pb-0.5 text-[11px] font-medium text-slate-400">
                {group.title}
              </div>
              {group.items.map(renderSidebarNavItem)}
            </div>
          ))}
        </nav>
      </div>

      {/* Signed-In User Card */}
      {snapshot && (
        <div className="pt-4 mt-6 border-t border-slate-200 space-y-3">
          {activeProject === 'developer-portal' ? (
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
                <div>{formatRoleLabel(snapshot.activeBusinessRole)}</div>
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
                  {activeProject === 'admin-console'
                    ? `Role: ${formatAdminRoleLabel(snapshot.user.adminRole)}`
                    : activeWorkspace === 'business'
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

          {!loading && snapshot && (() => {
            const platformSuiteSection = resolvePlatformSuiteSection(activeWorkspace, currentPath);
            return (
              <>
                {activeWorkspace === 'personal' &&
                  (currentPath === '/personal/kyc' ? (
                    <VerificationKycKybView
                      mode="kyc"
                      snapshot={snapshot}
                      onRefreshSnapshot={setSnapshot}
                    />
                  ) : platformSuiteSection ? (
                    <PlatformSuiteView
                      mode="personal"
                      section={platformSuiteSection}
                      snapshot={snapshot}
                      onRefreshSnapshot={setSnapshot}
                    />
                  ) : (
                    <PersonalWorkspace
                      snapshot={snapshot}
                      subRoute={currentPath}
                      onNavigate={navigateTo}
                      onRefreshSnapshot={setSnapshot}
                    />
                  ))}
                {activeWorkspace === 'business' &&
                  (currentPath === '/business/kyb' ? (
                    <VerificationKycKybView
                      mode="kyb"
                      snapshot={snapshot}
                      onRefreshSnapshot={setSnapshot}
                    />
                  ) : platformSuiteSection ? (
                    <PlatformSuiteView
                      mode="business"
                      section={platformSuiteSection}
                      snapshot={snapshot}
                      onRefreshSnapshot={setSnapshot}
                    />
                  ) : (
                    <BusinessWorkspace
                      snapshot={snapshot}
                      subRoute={currentPath}
                      onNavigate={navigateTo}
                      onRefreshSnapshot={setSnapshot}
                    />
                  ))}
                {activeWorkspace === 'developers' && (
                  <DeveloperWorkspace
                    snapshot={snapshot}
                    subRoute={currentPath}
                    onNavigate={navigateTo}
                    onRefreshSnapshot={setSnapshot}
                  />
                )}
                {activeWorkspace === 'admin' &&
                  (platformSuiteSection ? (
                    <PlatformSuiteView
                      mode="admin"
                      section={platformSuiteSection}
                      snapshot={snapshot}
                      onRefreshSnapshot={setSnapshot}
                    />
                  ) : (
                    <AdminWorkspace
                      snapshot={snapshot}
                      subRoute={currentPath}
                      onNavigate={navigateTo}
                      onRefreshSnapshot={setSnapshot}
                      onSwitchUser={handleSwitchAuthUser}
                    />
                  ))}
              </>
            );
          })()}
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
