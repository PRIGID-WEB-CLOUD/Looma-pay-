import React, { useMemo, useState } from 'react';
import { OAuthConnectClient, OAuthConnectScope, PlatformSnapshot } from '../types';
import { apiFetch } from '../utils/api';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Link2,
  Lock,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Unlink,
  X,
} from 'lucide-react';

interface BusinessApiKeysViewProps {
  businessId: string;
  snapshot: PlatformSnapshot;
  apiKeys: PlatformSnapshot['apiKeys'];
  canManageKeys: boolean;
  submitting: boolean;
  onRefreshSnapshot: (snap: PlatformSnapshot) => void;
  onFeedback: (fb: { type: 'success' | 'error'; message: string } | null) => void;
  onNavigate: (path: string) => void;
}

interface RevealedKeySet {
  id: string;
  label: string;
  publishableKey: string;
  secretKeyOnce: string;
  encryptedKeyOnce: string;
}

type MainSection = 'api-keys' | 'oauth-connect';
type ConnectSubTab = 'connections' | 'clients' | 'docs';
type DocTab = 'authorize' | 'token' | 'account-charge' | 'refresh-revoke';

const AVAILABLE_SCOPES = [
  { id: 'checkout:write', label: 'Create checkout forms' },
  { id: 'products:read', label: 'Read products & subscription plans' },
  { id: 'payments:read', label: 'Read payment statuses' },
  { id: 'webhooks:read', label: 'Inspect webhook events' },
];

const CONNECT_SCOPE_OPTIONS: {
  id: OAuthConnectScope;
  label: string;
  description: string;
}[] = [
  {
    id: 'account:read',
    label: 'Read Merchant Profile',
    description: 'View connected merchant ID, KYB status, currencies, and payout readiness.',
  },
  {
    id: 'payments:write',
    label: 'Initialize Hosted Payments',
    description: 'Create hosted checkout sessions and collect payments on your behalf.',
  },
  {
    id: 'payments:read',
    label: 'Verify Payments',
    description: 'Check authoritative payment statuses and settled transaction IDs.',
  },
  {
    id: 'refunds:write',
    label: 'Issue Refunds',
    description: 'Trigger double-entry refunds for settled merchant payments.',
  },
  {
    id: 'payouts:read',
    label: 'Read Payout Status',
    description: 'Inspect settlement payout status and bank destination readiness.',
  },
  {
    id: 'webhooks:write',
    label: 'Manage Webhooks',
    description: 'Register and inspect signed payment webhook endpoints.',
  },
];

function generateRandomState(): string {
  const bytes = new Uint8Array(12);
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return `st_${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

export const BusinessApiKeysView: React.FC<BusinessApiKeysViewProps> = ({
  businessId,
  snapshot,
  apiKeys,
  canManageKeys,
  submitting: parentSubmitting,
  onRefreshSnapshot,
  onFeedback,
  onNavigate,
}) => {
  const business = snapshot.businesses[0];
  const clients = snapshot.oauthClients || [];
  const connections = snapshot.oauthConnections || [];
  const activeConnections = connections.filter((c) => c.status === 'ACTIVE');

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://pay.looma.com';
  const testCallbackUri = `${origin}/business/api-keys?oauth_test=1`;

  const initialOAuthCallback = useMemo(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    if (params.get('oauth_test') !== '1') return null;
    const code = params.get('code');
    const state = params.get('state');
    const error = params.get('error');
    const errorDescription = params.get('error_description');
    if (!code && !error) return null;
    return { code, state, error, errorDescription };
  }, []);

  const [mainSection, setMainSection] = useState<MainSection>(() =>
    initialOAuthCallback ? 'oauth-connect' : 'api-keys'
  );
  const [connectSubTab, setConnectSubTab] = useState<ConnectSubTab>('connections');
  const [docTab, setDocTab] = useState<DocTab>('authorize');
  const [oauthCallbackBanner, setOauthCallbackBanner] = useState(initialOAuthCallback);

  // API Keys state
  const [label, setLabel] = useState('');
  const [selectedScopes, setSelectedScopes] = useState<string[]>([
    'checkout:write',
    'products:read',
    'payments:read',
  ]);
  const [busy, setBusy] = useState(false);
  const [revealedKeys, setRevealedKeys] = useState<RevealedKeySet | null>(null);
  const [showSecrets, setShowSecrets] = useState(true);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);

  // OAuth 2.0 Connect client state (authenticates using default Business API Secret Key + Connect ID)
  const [clientName, setClientName] = useState('');
  const [clientWebsite, setClientWebsite] = useState('');
  const [clientDescription, setClientDescription] = useState('');
  const [redirectUrisInput, setRedirectUrisInput] = useState('');
  const [oauthScopes, setOauthScopes] = useState<OAuthConnectScope[]>([
    'account:read',
    'payments:write',
    'payments:read',
    'refunds:write',
  ]);
  const [confirmRevokeConnId, setConfirmRevokeConnId] = useState<string | null>(null);
  const [confirmDeleteClientId, setConfirmDeleteClientId] = useState<string | null>(null);
  const [clientActionNotice, setClientActionNotice] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [clientSearch, setClientSearch] = useState('');
  const [clientStatusFilter, setClientStatusFilter] = useState<'ALL' | 'ACTIVE' | 'DISABLED'>('ALL');
  const [editingClientId, setEditingClientId] = useState<string | null>(null);
  const [editClientName, setEditClientName] = useState('');
  const [editClientWebsite, setEditClientWebsite] = useState('');
  const [editClientDescription, setEditClientDescription] = useState('');
  const [editRedirectUris, setEditRedirectUris] = useState('');
  const [editOauthScopes, setEditOauthScopes] = useState<OAuthConnectScope[]>([]);

  const filteredClients = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    return clients.filter((client) => {
      if (clientStatusFilter !== 'ALL' && client.status !== clientStatusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        client.name.toLowerCase().includes(q) ||
        client.clientId.toLowerCase().includes(q) ||
        client.description.toLowerCase().includes(q) ||
        client.redirectUris.some((uri) => uri.toLowerCase().includes(q))
      );
    });
  }, [clients, clientSearch, clientStatusFilter]);

  const activeOAuthClientsCount = clients.filter((c) => c.status === 'ACTIVE').length;
  const disabledOAuthClientsCount = clients.filter((c) => c.status === 'DISABLED').length;

  const isDisabled = busy || parentSubmitting;
  const activeKeysCount = apiKeys.filter((k) => k.status === 'ACTIVE').length;
  const merchantConnectId = business?.connectMerchantId || 'lp_acct_merchant';
  const sampleClient = clients[0];
  const sampleClientId = sampleClient?.clientId || 'ca_looma_commerce_live';
  const sampleRedirectUri = sampleClient?.redirectUris?.[0] || testCallbackUri;

  function copyValue(key: string, value: string) {
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedToken(key);
    setTimeout(() => {
      setCopiedToken((prev) => (prev === key ? null : prev));
    }, 1800);
  }

  function dismissCallbackBanner() {
    setOauthCallbackBanner(null);
    if (typeof window !== 'undefined' && window.location.search) {
      window.history.replaceState({}, '', '/business/api-keys');
    }
  }

  function toggleScope(scopeId: string) {
    setSelectedScopes((prev) =>
      prev.includes(scopeId) ? prev.filter((s) => s !== scopeId) : [...prev, scopeId]
    );
  }

  function toggleOAuthScope(scope: OAuthConnectScope) {
    setOauthScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]
    );
  }

  function toggleEditOAuthScope(scope: OAuthConnectScope) {
    setEditOauthScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]
    );
  }

  function startEditOAuthClient(client: OAuthConnectClient) {
    setConfirmDeleteClientId(null);
    setEditingClientId(client.clientId);
    setEditClientName(client.name);
    setEditClientWebsite(client.websiteUrl || '');
    setEditClientDescription(client.description || '');
    setEditRedirectUris(client.redirectUris.join('\n'));
    setEditOauthScopes([...client.allowedScopes]);
  }

  function cancelEditOAuthClient() {
    setEditingClientId(null);
  }

  async function handleGenerateKeys(e: React.FormEvent) {
    e.preventDefault();
    onFeedback(null);
    if (!label.trim()) {
      onFeedback({ type: 'error', message: 'Enter a descriptive label for this API key set.' });
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch(`/v1/businesses/${encodeURIComponent(businessId)}/api-keys`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          label: label.trim(),
          scopes: selectedScopes.length > 0 ? selectedScopes : ['checkout:write', 'products:read'],
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not generate API keys.');
      if (data.snapshot) onRefreshSnapshot(data.snapshot);
      const keyRecord = data.record || data.key;
      setRevealedKeys({
        id: keyRecord?.id || `key_${Date.now()}`,
        label: keyRecord?.label || label.trim(),
        publishableKey: data.publishableKey,
        secretKeyOnce: data.secretKeyOnce,
        encryptedKeyOnce: data.encryptedKeyOnce,
      });
      setShowSecrets(true);
      onFeedback({
        type: 'success',
        message:
          'Generated a new Publishable, Secret, and Encrypted key set. Save the Secret and Encrypted keys now.',
      });
    } catch (err: any) {
      onFeedback({ type: 'error', message: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function handleRotateKey(keyId: string) {
    onFeedback(null);
    setBusy(true);
    try {
      const res = await apiFetch(
        `/v1/businesses/${encodeURIComponent(businessId)}/api-keys/${encodeURIComponent(keyId)}/rotate`,
        { method: 'POST' }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not rotate API key.');
      if (data.snapshot) onRefreshSnapshot(data.snapshot);
      const keyRecord = data.record || data.key;
      setRevealedKeys({
        id: keyRecord?.id || keyId,
        label: keyRecord?.label || 'Rotated API Key Set',
        publishableKey: data.publishableKey,
        secretKeyOnce: data.secretKeyOnce,
        encryptedKeyOnce: data.encryptedKeyOnce,
      });
      setShowSecrets(true);
      onFeedback({
        type: 'success',
        message: 'API key set rotated. Previous credentials have been invalidated.',
      });
    } catch (err: any) {
      onFeedback({ type: 'error', message: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function handleRevokeKey(keyId: string) {
    onFeedback(null);
    setBusy(true);
    try {
      const res = await apiFetch(
        `/v1/businesses/${encodeURIComponent(businessId)}/api-keys/${encodeURIComponent(keyId)}/revoke`,
        { method: 'POST' }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not revoke API key.');
      if (data.snapshot) onRefreshSnapshot(data.snapshot);
      setConfirmRevokeId(null);
      if (revealedKeys?.id === keyId) {
        setRevealedKeys(null);
      }
      onFeedback({ type: 'success', message: 'API key set revoked immediately.' });
    } catch (err: any) {
      onFeedback({ type: 'error', message: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateOAuthClient(e: React.FormEvent) {
    e.preventDefault();
    onFeedback(null);
    const parsedRedirects = redirectUrisInput
      .split(/[\n,]/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (clientName.trim().length < 2) {
      onFeedback({ type: 'error', message: 'Enter a platform or application name.' });
      return;
    }
    if (parsedRedirects.length === 0) {
      onFeedback({
        type: 'error',
        message: 'Enter at least one valid HTTPS or localhost redirect URI.',
      });
      return;
    }
    if (oauthScopes.length === 0) {
      onFeedback({ type: 'error', message: 'Select at least one allowed OAuth scope.' });
      return;
    }

    setBusy(true);
    try {
      const res = await apiFetch(
        `/v1/businesses/${encodeURIComponent(businessId)}/oauth-clients`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: clientName.trim(),
            websiteUrl: clientWebsite.trim() || undefined,
            description: clientDescription.trim() || undefined,
            redirectUris: parsedRedirects,
            allowedScopes: oauthScopes,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not create OAuth Connect client.');
      if (data.snapshot) onRefreshSnapshot(data.snapshot);
      setClientName('');
      setClientWebsite('');
      setClientDescription('');
      onFeedback({
        type: 'success',
        message: `OAuth 2.0 Connect client "${data.client.name}" created (${data.client.clientId}). Authenticate server calls with your default Business Secret API Key + the merchant's Connect ID.`,
      });
    } catch (err: any) {
      onFeedback({ type: 'error', message: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdateOAuthClient(e: React.FormEvent, clientId: string) {
    e.preventDefault();
    onFeedback(null);
    setClientActionNotice(null);
    const parsedRedirects = editRedirectUris
      .split(/[\n,]/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (editClientName.trim().length < 2) {
      const msg = 'Enter a platform or application name (at least 2 characters).';
      setClientActionNotice({ type: 'error', message: msg });
      onFeedback({ type: 'error', message: msg });
      return;
    }
    if (parsedRedirects.length === 0) {
      const msg = 'Enter at least one valid HTTPS or localhost redirect URI.';
      setClientActionNotice({ type: 'error', message: msg });
      onFeedback({ type: 'error', message: msg });
      return;
    }
    if (editOauthScopes.length === 0) {
      const msg = 'Select at least one allowed OAuth scope.';
      setClientActionNotice({ type: 'error', message: msg });
      onFeedback({ type: 'error', message: msg });
      return;
    }

    setBusy(true);
    try {
      const res = await apiFetch(
        `/v1/businesses/${encodeURIComponent(businessId)}/oauth-clients/${encodeURIComponent(
          clientId
        )}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: editClientName.trim(),
            websiteUrl: editClientWebsite.trim(),
            description: editClientDescription.trim(),
            redirectUris: parsedRedirects,
            allowedScopes: editOauthScopes,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not update OAuth client.');
      if (data.snapshot) onRefreshSnapshot(data.snapshot);
      setEditingClientId(null);
      const msg = `Updated OAuth 2.0 client "${data.client.name}".`;
      setClientActionNotice({ type: 'success', message: msg });
      onFeedback({ type: 'success', message: msg });
    } catch (err: any) {
      setClientActionNotice({ type: 'error', message: err.message });
      onFeedback({ type: 'error', message: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleOAuthClientStatus(client: OAuthConnectClient) {
    onFeedback(null);
    setClientActionNotice(null);
    const nextStatus = client.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE';
    setBusy(true);
    try {
      const res = await apiFetch(
        `/v1/businesses/${encodeURIComponent(businessId)}/oauth-clients/${encodeURIComponent(
          client.clientId
        )}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: nextStatus }),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not update OAuth client status.');
      if (data.snapshot) onRefreshSnapshot(data.snapshot);
      const msg =
        nextStatus === 'DISABLED'
          ? `Paused "${client.name}". New authorizations and token exchanges are blocked until reactivated.`
          : `Activated "${client.name}". OAuth authorizations are enabled.`;
      setClientActionNotice({ type: 'success', message: msg });
      onFeedback({ type: 'success', message: msg });
    } catch (err: any) {
      setClientActionNotice({ type: 'error', message: err.message });
      onFeedback({ type: 'error', message: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteOAuthClient(clientId: string) {
    onFeedback(null);
    setClientActionNotice(null);
    setBusy(true);
    try {
      const res = await apiFetch(
        `/v1/businesses/${encodeURIComponent(businessId)}/oauth-clients/${encodeURIComponent(
          clientId
        )}`,
        { method: 'DELETE' }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not delete OAuth client.');
      if (data.snapshot) onRefreshSnapshot(data.snapshot);
      setConfirmDeleteClientId(null);
      if (editingClientId === clientId) {
        setEditingClientId(null);
      }
      const msg = 'OAuth 2.0 client deleted and associated Connect authorizations were revoked.';
      setClientActionNotice({ type: 'success', message: msg });
      onFeedback({ type: 'success', message: msg });
    } catch (err: any) {
      setClientActionNotice({ type: 'error', message: err.message });
      onFeedback({ type: 'error', message: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function handleRevokeConnection(connectionId: string) {
    onFeedback(null);
    setBusy(true);
    try {
      const res = await apiFetch(
        `/v1/businesses/${encodeURIComponent(businessId)}/connect/connections/${encodeURIComponent(
          connectionId
        )}/revoke`,
        { method: 'POST' }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not disconnect platform.');
      if (data.snapshot) onRefreshSnapshot(data.snapshot);
      setConfirmRevokeConnId(null);
      onFeedback({
        type: 'success',
        message: 'Platform disconnected and all OAuth tokens were revoked immediately.',
      });
    } catch (err: any) {
      onFeedback({ type: 'error', message: err.message });
    } finally {
      setBusy(false);
    }
  }

  function launchTestConsent(client: OAuthConnectClient) {
    const preferredUri =
      client.redirectUris.find((u) => u === testCallbackUri) || client.redirectUris[0];
    if (!preferredUri) return;
    const params = new URLSearchParams({
      response_type: 'code',
      client_id: client.clientId,
      redirect_uri: preferredUri,
      scope: client.allowedScopes.join(' '),
      state: generateRandomState(),
    });
    if (preferredUri !== testCallbackUri) {
      params.set('noredirect', '1');
    }
    onNavigate(`/oauth/authorize?${params.toString()}`);
  }

  const connectCodeSnippets: Record<DocTab, { title: string; subtitle: string; code: string }> = {
    authorize: {
      title: '1. Redirect Merchant to OAuth 2.0 Consent',
      subtitle:
        'Send merchants from your platform to Looma Pay Connect with state and PKCE S256.',
      code: `const authorizeUrl = new URL('${origin}/oauth/authorize');
authorizeUrl.searchParams.set('response_type', 'code');
authorizeUrl.searchParams.set('client_id', '${sampleClientId}');
authorizeUrl.searchParams.set('redirect_uri', '${sampleRedirectUri}');
authorizeUrl.searchParams.set('scope', 'account:read payments:write payments:read refunds:write');
authorizeUrl.searchParams.set('state', crypto.randomUUID());
authorizeUrl.searchParams.set('code_challenge', pkceS256Challenge);
authorizeUrl.searchParams.set('code_challenge_method', 'S256');`,
    },
    token: {
      title: '2. Exchange Authorization Code for Merchant Connect ID',
      subtitle:
        'Authenticate with your default Business Secret API Key — no separate OAuth secret or extra token required.',
      code: `curl -X POST '${origin}/oauth/token' \\
  -H 'Authorization: Bearer <YOUR_DEFAULT_SECRET_KEY>' \\
  -H 'Content-Type: application/json' \\
  -d '{
    "grant_type": "authorization_code",
    "client_id": "${sampleClientId}",
    "code": "lp_ac_...",
    "redirect_uri": "${sampleRedirectUri}",
    "code_verifier": "<PKCE_VERIFIER>"
  }'

# Returns the connected merchant Connect ID:
# { "connected": true, "looma_merchant_id": "${merchantConnectId}", ... }`,
    },
    'account-charge': {
      title: '3. Call Gateway Endpoints with Default Secret Key + Connect ID',
      subtitle:
        'Pass your default Secret Key in Authorization and the merchant Connect ID in the Looma-Account header.',
      code: `# 3a. Inspect connected merchant profile & KYB readiness
curl -X GET '${origin}/api/connect/account' \\
  -H 'Authorization: Bearer <YOUR_DEFAULT_SECRET_KEY>' \\
  -H 'Looma-Account: ${merchantConnectId}'

# 3b. Initialize a hosted checkout on behalf of the connected merchant
curl -X POST '${origin}/api/payments/initialize' \\
  -H 'Authorization: Bearer <YOUR_DEFAULT_SECRET_KEY>' \\
  -H 'Looma-Account: ${merchantConnectId}' \\
  -H 'Content-Type: application/json' \\
  -d '{
    "amount": 15000,
    "currency": "${business?.defaultCurrency || 'GHS'}",
    "email": "buyer@example.com",
    "reference": "ord_connect_1001",
    "callbackUrl": "https://your-platform.com/checkout/complete",
    "applicationFeeAmount": 300
  }'`,
    },
    'refresh-revoke': {
      title: '4. Disconnect a Connected Merchant',
      subtitle:
        'Revoke a merchant Connect ID authorization cleanly using your default Business Secret API Key.',
      code: `# Platform-initiated merchant disconnect
curl -X POST '${origin}/oauth/deauthorize' \\
  -H 'Authorization: Bearer <YOUR_DEFAULT_SECRET_KEY>' \\
  -H 'Content-Type: application/json' \\
  -d '{
    "client_id": "${sampleClientId}",
    "looma_merchant_id": "${merchantConnectId}"
  }'`,
    },
  };

  return (
    <div className="space-y-6 min-w-0">
      {/* Live OAuth Callback Verification Banner */}
      {oauthCallbackBanner && (
        <div
          role="status"
          className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            oauthCallbackBanner.code
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : 'bg-amber-50 border-amber-200 text-amber-950'
          }`}
        >
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 text-sm font-bold">
              {oauthCallbackBanner.code ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
              )}
              <span>
                {oauthCallbackBanner.code
                  ? 'OAuth 2.0 Connect Authorization Code Received'
                  : `OAuth Connect Returned: ${oauthCallbackBanner.error}`}
              </span>
            </div>
            {oauthCallbackBanner.code ? (
              <div className="text-xs text-emerald-800 space-y-1">
                <div className="font-mono break-all">
                  code: <span className="font-semibold">{oauthCallbackBanner.code}</span>
                </div>
                {oauthCallbackBanner.state && (
                  <div className="font-mono break-all">state: {oauthCallbackBanner.state}</div>
                )}
              </div>
            ) : (
              <p className="text-xs text-amber-800">
                {oauthCallbackBanner.errorDescription || 'The merchant declined authorization.'}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {oauthCallbackBanner.code && (
              <button
                type="button"
                onClick={() => copyValue('oauth-callback-code', oauthCallbackBanner.code!)}
                className="px-3 py-1.5 text-xs font-semibold bg-white border border-emerald-300 text-emerald-800 rounded-lg hover:bg-emerald-100 inline-flex items-center gap-1.5"
              >
                {copiedToken === 'oauth-callback-code' ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedToken === 'oauth-callback-code' ? 'Copied' : 'Copy Code'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={dismissCallbackBanner}
              className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 bg-white border border-slate-200 rounded-lg"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Unified Section Switcher inside API Keys Page */}
      <div className="p-2 bg-white rounded-2xl border border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="API credentials and OAuth Connect sections"
          className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200/70"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mainSection === 'api-keys'}
            onClick={() => setMainSection('api-keys')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap inline-flex items-center gap-1.5 ${
              mainSection === 'api-keys'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>API Keys ({activeKeysCount})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mainSection === 'oauth-connect'}
            onClick={() => setMainSection('oauth-connect')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap inline-flex items-center gap-1.5 ${
              mainSection === 'oauth-connect'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>OAuth 2.0 &amp; Connect ({activeConnections.length})</span>
          </button>
        </div>

        <div className="flex items-center gap-2 px-2 text-xs text-slate-600">
          <span className="text-slate-500">Connect ID:</span>
          <code className="font-mono font-semibold text-slate-900">{merchantConnectId}</code>
          <button
            type="button"
            onClick={() => copyValue('merchant-connect-id', merchantConnectId)}
            aria-label="Copy Merchant Connect ID"
            className="p-1 text-slate-400 hover:text-slate-800 rounded"
          >
            {copiedToken === 'merchant-connect-id' ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* SECTION 1: STANDARD API KEYS */}
      {mainSection === 'api-keys' && (
        <>
          {/* One-Time Key Reveal Card */}
          {revealedKeys && (
            <div
              role="region"
              aria-label="New API Key Credentials"
              className="p-5 bg-amber-50/80 border border-amber-200 rounded-2xl space-y-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <ShieldAlert className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <h2 className="text-sm font-semibold text-amber-950">
                      Save your credentials for &ldquo;{revealedKeys.label}&rdquo;
                    </h2>
                    <p className="text-xs text-amber-900/90 mt-0.5">
                      The Secret Key and Encrypted Key are displayed once now and stored only as
                      salted hashes / AES-256-GCM ciphertext.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowSecrets((v) => !v)}
                    className="px-2.5 py-1.5 text-xs font-medium text-amber-900 bg-white border border-amber-300 rounded-lg inline-flex items-center gap-1.5 hover:bg-amber-100/50 whitespace-nowrap shrink-0"
                  >
                    {showSecrets ? (
                      <EyeOff className="w-3.5 h-3.5" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" />
                    )}
                    <span>{showSecrets ? 'Hide Secrets' : 'Reveal Secrets'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRevealedKeys(null)}
                    aria-label="Dismiss new key credentials"
                    className="p-1.5 text-amber-800 hover:text-amber-950 rounded-lg"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                {[
                  {
                    id: 'pub',
                    title: 'Publishable Key',
                    subtitle: 'Safe for browser & client SDKs',
                    value: revealedKeys.publishableKey,
                    secret: false,
                  },
                  {
                    id: 'sec',
                    title: 'Secret Key',
                    subtitle: 'Server-side API authentication only',
                    value: revealedKeys.secretKeyOnce,
                    secret: true,
                  },
                  {
                    id: 'enc',
                    title: 'Encrypted Key',
                    subtitle: 'AES-256-GCM encrypted payload key',
                    value: revealedKeys.encryptedKeyOnce,
                    secret: true,
                  },
                ].map((item) => (
                  <div
                    key={item.id}
                    className="p-3.5 bg-white border border-amber-200 rounded-xl space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-slate-900">{item.title}</div>
                        <div className="text-[11px] text-slate-500">{item.subtitle}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyValue(`once-${item.id}`, item.value)}
                        className="px-2.5 py-1 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg inline-flex items-center gap-1 shrink-0"
                      >
                        {copiedToken === `once-${item.id}` ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-600" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    </div>
                    <div className="px-2.5 py-2 rounded-lg bg-slate-50 border border-slate-200 font-mono text-[11px] text-slate-800 break-all">
                      {item.secret && !showSecrets
                        ? '••••••••••••••••••••••••••••••••'
                        : item.value}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left: Create API Key Set */}
            <div className="lg:col-span-4 p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
                  <KeyRound className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-slate-900">Generate Key Set</h2>
                  <p className="text-xs text-slate-500">
                    Issues Publishable, Secret, and Encrypted keys.
                  </p>
                </div>
              </div>

              <form onSubmit={handleGenerateKeys} className="space-y-4">
                <div>
                  <label
                    htmlFor="biz-apikey-label"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    Key Label
                  </label>
                  <input
                    id="biz-apikey-label"
                    type="text"
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    disabled={!canManageKeys || isDisabled}
                    placeholder="e.g. Storefront Backend"
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-50"
                  />
                </div>

                <div className="space-y-2">
                  <span className="block text-xs font-medium text-slate-700">API Permissions</span>
                  <div className="space-y-2">
                    {AVAILABLE_SCOPES.map((scope) => (
                      <label
                        key={scope.id}
                        className="flex items-center gap-2.5 p-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer text-xs"
                      >
                        <input
                          type="checkbox"
                          checked={selectedScopes.includes(scope.id)}
                          disabled={!canManageKeys || isDisabled}
                          onChange={() => toggleScope(scope.id)}
                          className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                        />
                        <div className="min-w-0">
                          <div className="font-mono font-medium text-slate-900">{scope.id}</div>
                          <div className="text-[11px] text-slate-500">{scope.label}</div>
                        </div>
                      </label>
                    ))}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={!canManageKeys || isDisabled}
                  className="w-full py-2.5 px-4 min-h-[44px] text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 rounded-xl inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>{canManageKeys ? 'Generate API Keys' : 'Owner or Admin Required'}</span>
                </button>
              </form>
            </div>

            {/* Right: Active & Revoked Key Sets + Developer Integration */}
            <div className="lg:col-span-8 space-y-6">
              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">
                      Business API Key Sets
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {activeKeysCount} active {activeKeysCount === 1 ? 'key set' : 'key sets'} ·
                      Secret and Encrypted keys are masked after creation
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-600">
                    <Lock className="w-3.5 h-3.5 text-slate-400" />
                    <span>SHA-256 + AES-256-GCM</span>
                  </span>
                </div>

                {apiKeys.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-500">
                    No API keys generated yet for this business. Create a key set on the left to
                    integrate third-party apps.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200">
                    {apiKeys.map((keyItem) => {
                      const isActive = keyItem.status === 'ACTIVE';
                      const pubValue = keyItem.publishableKey || keyItem.maskedKey;
                      const secretMasked = keyItem.secretKeyMasked || keyItem.maskedKey;
                      const encryptedMasked = keyItem.encryptedKeyMasked || 'lp_enc_••••';
                      const isConfirmingRevoke = confirmRevokeId === keyItem.id;

                      return (
                        <div key={keyItem.id} className="p-5 space-y-3.5">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="text-sm font-semibold text-slate-900">
                                  {keyItem.label || keyItem.appName}
                                </span>
                                <span
                                  className={`px-2 py-0.5 text-[11px] font-medium rounded-md ${
                                    isActive
                                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                      : 'bg-slate-100 text-slate-600 border border-slate-200'
                                  }`}
                                >
                                  {isActive ? 'Active' : 'Revoked'}
                                </span>
                              </div>
                              <div className="text-xs text-slate-500 mt-0.5">
                                Created {new Date(keyItem.createdAt).toLocaleDateString()}
                                {keyItem.rotatedAt
                                  ? ` · Rotated ${new Date(keyItem.rotatedAt).toLocaleDateString()}`
                                  : ''}{' '}
                                · Scopes: {keyItem.scopes.join(', ')}
                              </div>
                            </div>

                            {canManageKeys && isActive && (
                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  disabled={isDisabled}
                                  onClick={() => handleRotateKey(keyItem.id)}
                                  className="px-3 py-1.5 min-h-[36px] text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                                >
                                  <RefreshCw className="w-3.5 h-3.5" />
                                  <span>Rotate</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isDisabled}
                                  onClick={() =>
                                    setConfirmRevokeId(isConfirmingRevoke ? null : keyItem.id)
                                  }
                                  className="px-3 py-1.5 min-h-[36px] text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg whitespace-nowrap shrink-0"
                                >
                                  Revoke
                                </button>
                              </div>
                            )}
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                              <div className="flex items-center justify-between gap-1">
                                <span className="text-[11px] font-medium text-slate-500">
                                  Publishable Key
                                </span>
                                <button
                                  type="button"
                                  onClick={() => copyValue(`pub-${keyItem.id}`, pubValue)}
                                  className="text-[11px] font-medium text-blue-600 hover:text-blue-700 inline-flex items-center gap-1"
                                >
                                  {copiedToken === `pub-${keyItem.id}` ? (
                                    <>
                                      <Check className="w-3 h-3 text-emerald-600" />
                                      <span>Copied</span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="w-3 h-3" />
                                      <span>Copy</span>
                                    </>
                                  )}
                                </button>
                              </div>
                              <div
                                className="font-mono text-xs text-slate-900 truncate"
                                title={pubValue}
                              >
                                {pubValue}
                              </div>
                            </div>

                            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                              <div className="text-[11px] font-medium text-slate-500">
                                Secret Key
                              </div>
                              <div className="font-mono text-xs text-slate-700 truncate">
                                {secretMasked}
                              </div>
                            </div>

                            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                              <div className="text-[11px] font-medium text-slate-500">
                                Encrypted Key
                              </div>
                              <div className="font-mono text-xs text-slate-700 truncate">
                                {encryptedMasked}
                              </div>
                            </div>
                          </div>

                          {isConfirmingRevoke && (
                            <div className="p-3 rounded-xl bg-red-50 border border-red-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                              <span className="font-medium text-red-900">
                                Revoke &ldquo;{keyItem.label || keyItem.appName}&rdquo;? Requests
                                using this key will fail immediately.
                              </span>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={isDisabled}
                                  onClick={() => handleRevokeKey(keyItem.id)}
                                  className="px-3 py-1.5 font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg"
                                >
                                  Confirm Revoke
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmRevokeId(null)}
                                  className="px-3 py-1.5 font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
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

              {/* Third-Party Developer Usage Guide */}
              <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-3">
                <h3 className="text-sm font-semibold text-slate-900">
                  Payment Gateway &amp; Checkout API Integration
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Use your single default{' '}
                  <span className="font-mono text-slate-900">Secret Key</span> for both direct
                  merchant calls and OAuth 2.0 Connect calls (add{' '}
                  <span className="font-mono text-slate-900">Looma-Account: {merchantConnectId}</span>{' '}
                  for connected merchants).
                </p>
                <pre className="p-4 rounded-xl bg-slate-900 text-slate-100 text-xs font-mono overflow-x-auto leading-relaxed">
{`# 1. Initialize a hosted payment (add Looma-Account header for OAuth Connect)
curl -X POST ${origin}/api/payments/initialize \\
  -H "Authorization: Bearer <YOUR_DEFAULT_SECRET_KEY>" \\
  -H "Looma-Account: ${merchantConnectId}" \\
  -H "Content-Type: application/json" \\
  -d '{
    "amount": 15000,
    "currency": "${business?.defaultCurrency || 'GHS'}",
    "email": "buyer@example.com",
    "reference": "ord_1001",
    "callbackUrl": "https://yourstore.com/thank-you"
  }'

# 2. Verify authoritative payment status
curl -H "Authorization: Bearer <YOUR_DEFAULT_SECRET_KEY>" \\
  -H "Looma-Account: ${merchantConnectId}" \\
  ${origin}/api/payments/verify/ord_1001`}
                </pre>
              </div>
            </div>
          </div>
        </>
      )}

      {/* SECTION 2: OAUTH 2.0 & CONNECT (UNIFIED INSIDE API KEYS PAGE) */}
      {mainSection === 'oauth-connect' && (
        <div className="space-y-6 min-w-0">
          {/* Sub-tabs inside OAuth 2.0 & Connect */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                {
                  id: 'connections' as ConnectSubTab,
                  label: `Connected Platforms (${activeConnections.length})`,
                },
                {
                  id: 'clients' as ConnectSubTab,
                  label: `OAuth 2.0 Clients (${clients.length})`,
                },
                { id: 'docs' as ConnectSubTab, label: 'Connect API Docs' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setConnectSubTab(t.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                    connectSubTab === t.id
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200 hover:text-slate-900'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div className="text-xs text-slate-500 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>
                {business?.kybStatus === 'APPROVED' ? 'Verified Merchant' : business?.kybStatus} ·
                Charges &amp; Payouts Ready
              </span>
            </div>
          </div>

          {/* SUB-TAB A: CONNECTED PLATFORMS */}
          {connectSubTab === 'connections' && (
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Authorized Connected Platforms
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Platforms authorized via OAuth 2.0 to act on {business?.displayName}&apos;s
                    merchant account.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setConnectSubTab('clients')}
                  className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl inline-flex items-center gap-1.5"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Manage OAuth Clients</span>
                </button>
              </div>

              {connections.length === 0 ? (
                <div className="p-10 text-center space-y-2">
                  <p className="text-sm font-semibold text-slate-800">No platforms connected yet</p>
                  <p className="text-xs text-slate-500">
                    Register an OAuth client or launch a Connect consent flow from the OAuth 2.0
                    Clients tab.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-200">
                  {connections.map((conn) => {
                    const isActive = conn.status === 'ACTIVE';
                    return (
                      <div
                        key={conn.id}
                        className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                      >
                        <div className="space-y-2 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-slate-900">
                              {conn.clientName}
                            </span>
                            <span
                              className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border ${
                                isActive
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : 'bg-slate-100 text-slate-600 border-slate-200'
                              }`}
                            >
                              {isActive ? 'Connected' : 'Revoked'}
                            </span>
                            <span className="font-mono text-[11px] text-slate-500">
                              {conn.clientId}
                            </span>
                          </div>
                          <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span className="text-slate-500">Connect ID:</span>
                            <code className="font-mono font-semibold text-slate-900 tabular-nums">
                              {conn.loomaMerchantId}
                            </code>
                            <button
                              type="button"
                              onClick={() => copyValue(`conn-mid-${conn.id}`, conn.loomaMerchantId)}
                              className="text-blue-600 hover:text-blue-700 inline-flex items-center gap-1"
                              aria-label={`Copy Connect ID for ${conn.clientName}`}
                            >
                              {copiedToken === `conn-mid-${conn.id}` ? (
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <span className="text-slate-300">·</span>
                            <span className="text-slate-500">
                              Auth via Default Secret Key +{' '}
                              <span className="font-mono text-slate-700">Looma-Account</span> header
                            </span>
                          </div>
                          <div className="font-mono text-[11px] text-slate-600 leading-relaxed">
                            Scopes: {conn.grantedScopes.join(' · ')}
                          </div>
                          <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-3 gap-y-1">
                            <span>Authorized by {conn.authorizedByName}</span>
                            <span>·</span>
                            <span>Connected {new Date(conn.connectedAt).toLocaleDateString()}</span>
                            {conn.lastUsedAt && (
                              <>
                                <span>·</span>
                                <span>
                                  Last used {new Date(conn.lastUsedAt).toLocaleDateString()}
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        {isActive && canManageKeys && (
                          <div className="flex items-center gap-2 shrink-0">
                            {confirmRevokeConnId === conn.id ? (
                              <>
                                <button
                                  type="button"
                                  disabled={isDisabled}
                                  onClick={() => handleRevokeConnection(conn.id)}
                                  className="px-3 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg"
                                >
                                  Confirm Disconnect
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmRevokeConnId(null)}
                                  className="px-3 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg"
                                >
                                  Cancel
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmRevokeConnId(conn.id)}
                                className="px-3.5 py-2 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-xl inline-flex items-center gap-1.5"
                              >
                                <Unlink className="w-3.5 h-3.5" />
                                <span>Disconnect</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* SUB-TAB B: OAUTH 2.0 CLIENTS */}
          {connectSubTab === 'clients' && (
            <div className="space-y-6">
              {canManageKeys && (
                <form
                  onSubmit={handleCreateOAuthClient}
                  className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5"
                >
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      Register OAuth 2.0 Connect Client
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Register a Client ID and redirect URIs. Server calls authenticate with your
                      existing default Business Secret API Key + the merchant&apos;s Connect ID (
                      <code className="font-mono text-slate-700">{merchantConnectId}</code>) — no
                      separate OAuth keys needed.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="oauth-client-name"
                        className="block text-xs font-semibold text-slate-700 mb-1.5"
                      >
                        Platform / Application Name
                      </label>
                      <input
                        id="oauth-client-name"
                        type="text"
                        required
                        value={clientName}
                        onChange={(e) => setClientName(e.target.value)}
                        placeholder="e.g. Kente Marketplaces"
                        className="w-full px-3.5 py-2.5 min-h-[42px] text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="oauth-client-website"
                        className="block text-xs font-semibold text-slate-700 mb-1.5"
                      >
                        Platform Website URL (Optional)
                      </label>
                      <input
                        id="oauth-client-website"
                        type="url"
                        value={clientWebsite}
                        onChange={(e) => setClientWebsite(e.target.value)}
                        placeholder="https://platform.example.com"
                        className="w-full px-3.5 py-2.5 min-h-[42px] text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="oauth-client-desc"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      Description shown on Merchant Consent Screen
                    </label>
                    <input
                      id="oauth-client-desc"
                      type="text"
                      value={clientDescription}
                      onChange={(e) => setClientDescription(e.target.value)}
                      placeholder="Collect storefront orders and settle directly to your Looma Pay merchant account."
                      className="w-full px-3.5 py-2.5 min-h-[42px] text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>

                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                      <label
                        htmlFor="oauth-client-redirects"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        Authorized Redirect URIs (one per line · HTTPS or localhost)
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setRedirectUrisInput((prev) =>
                            prev.includes(testCallbackUri)
                              ? prev
                              : prev.trim()
                              ? `${prev.trim()}\n${testCallbackUri}`
                              : testCallbackUri
                          )
                        }
                        className="text-[11px] font-semibold text-blue-600 hover:text-blue-700"
                      >
                        + Add in-app test callback URI
                      </button>
                    </div>
                    <textarea
                      id="oauth-client-redirects"
                      rows={2}
                      required
                      value={redirectUrisInput}
                      onChange={(e) => setRedirectUrisInput(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-xs font-mono bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>

                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-slate-700">
                      Allowed Connect Scopes
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {CONNECT_SCOPE_OPTIONS.map((opt) => {
                        const checked = oauthScopes.includes(opt.id);
                        return (
                          <label
                            key={opt.id}
                            className={`p-3 rounded-xl border cursor-pointer transition-colors flex items-start gap-2.5 ${
                              checked
                                ? 'bg-blue-50/60 border-blue-300'
                                : 'bg-white border-slate-200 hover:border-slate-300'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleOAuthScope(opt.id)}
                              className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-900">
                                {opt.label}
                              </div>
                              <div className="font-mono text-[10px] text-slate-500">{opt.id}</div>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={isDisabled}
                      className="px-4 py-2.5 min-h-[42px] text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-xl inline-flex items-center gap-2"
                    >
                      <Plus className="w-4 h-4" />
                      <span>{busy ? 'Creating...' : 'Create OAuth Connect Client'}</span>
                    </button>
                  </div>
                </form>
              )}

              <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                <div className="p-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      Registered OAuth 2.0 Clients
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {activeOAuthClientsCount} active · {disabledOAuthClientsCount} paused · Manage
                      credentials, redirect URIs, scopes, and live consent testing.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <div className="relative min-w-[200px] flex-1 sm:flex-initial">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="search"
                        value={clientSearch}
                        onChange={(e) => setClientSearch(e.target.value)}
                        placeholder="Search name, ID, or URI..."
                        aria-label="Search OAuth clients"
                        className="w-full pl-8 pr-3 py-1.5 min-h-[36px] text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                    <div
                      role="group"
                      aria-label="Filter OAuth clients by status"
                      className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg border border-slate-200/80"
                    >
                      {(
                        [
                          { id: 'ALL', label: `All (${clients.length})` },
                          { id: 'ACTIVE', label: `Active (${activeOAuthClientsCount})` },
                          { id: 'DISABLED', label: `Paused (${disabledOAuthClientsCount})` },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setClientStatusFilter(opt.id)}
                          className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                            clientStatusFilter === opt.id
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {clientActionNotice && (
                  <div
                    role="status"
                    className={`mx-5 mt-4 px-3.5 py-2.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                      clientActionNotice.type === 'error'
                        ? 'bg-red-50 border-red-200 text-red-800'
                        : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    }`}
                  >
                    <span>{clientActionNotice.message}</span>
                    <button
                      type="button"
                      onClick={() => setClientActionNotice(null)}
                      className="text-current opacity-70 hover:opacity-100"
                      aria-label="Dismiss notice"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {filteredClients.length === 0 ? (
                  <div className="p-8 text-center space-y-1.5">
                    <p className="text-sm font-semibold text-slate-800">
                      No OAuth clients match your filter
                    </p>
                    <p className="text-xs text-slate-500">
                      Try clearing the search query or switching the status filter above.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200">
                    {filteredClients.map((client) => {
                      const isOwnerClient = client.ownerBusinessId === businessId;
                      const isActive = client.status === 'ACTIVE';
                      const isEditing = editingClientId === client.clientId;

                      return (
                        <div key={client.clientId} className="p-5 space-y-4">
                          {isEditing ? (
                            <form
                              onSubmit={(e) => handleUpdateOAuthClient(e, client.clientId)}
                              className="space-y-4"
                            >
                              <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100">
                                <div>
                                  <div className="text-sm font-bold text-slate-900">
                                    Edit OAuth 2.0 Client
                                  </div>
                                  <div className="text-xs text-slate-500 font-mono">
                                    {client.clientId}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={cancelEditOAuthClient}
                                  className="px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 rounded-lg inline-flex items-center gap-1"
                                >
                                  <X className="w-3.5 h-3.5" />
                                  <span>Cancel</span>
                                </button>
                              </div>

                              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div>
                                  <label
                                    htmlFor={`edit-name-${client.clientId}`}
                                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                                  >
                                    Platform / Application Name
                                  </label>
                                  <input
                                    id={`edit-name-${client.clientId}`}
                                    type="text"
                                    required
                                    value={editClientName}
                                    onChange={(e) => setEditClientName(e.target.value)}
                                    className="w-full px-3.5 py-2 min-h-[40px] text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600"
                                  />
                                </div>
                                <div>
                                  <label
                                    htmlFor={`edit-website-${client.clientId}`}
                                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                                  >
                                    Platform Website URL (Optional)
                                  </label>
                                  <input
                                    id={`edit-website-${client.clientId}`}
                                    type="url"
                                    value={editClientWebsite}
                                    onChange={(e) => setEditClientWebsite(e.target.value)}
                                    placeholder="https://platform.example.com"
                                    className="w-full px-3.5 py-2 min-h-[40px] text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600"
                                  />
                                </div>
                              </div>

                              <div>
                                <label
                                  htmlFor={`edit-desc-${client.clientId}`}
                                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                                >
                                  Description shown on Merchant Consent Screen
                                </label>
                                <input
                                  id={`edit-desc-${client.clientId}`}
                                  type="text"
                                  value={editClientDescription}
                                  onChange={(e) => setEditClientDescription(e.target.value)}
                                  className="w-full px-3.5 py-2 min-h-[40px] text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600"
                                />
                              </div>

                              <div>
                                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                                  <label
                                    htmlFor={`edit-redirects-${client.clientId}`}
                                    className="block text-xs font-semibold text-slate-700"
                                  >
                                    Authorized Redirect URIs (one per line · HTTPS or localhost)
                                  </label>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setEditRedirectUris((prev) =>
                                        prev.includes(testCallbackUri)
                                          ? prev
                                          : prev.trim()
                                          ? `${prev.trim()}\n${testCallbackUri}`
                                          : testCallbackUri
                                      )
                                    }
                                    className="text-[11px] font-semibold text-blue-600 hover:text-blue-700"
                                  >
                                    + Add in-app test callback URI
                                  </button>
                                </div>
                                <textarea
                                  id={`edit-redirects-${client.clientId}`}
                                  rows={2}
                                  required
                                  value={editRedirectUris}
                                  onChange={(e) => setEditRedirectUris(e.target.value)}
                                  className="w-full px-3.5 py-2 text-xs font-mono bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600"
                                />
                              </div>

                              <div className="space-y-2">
                                <div className="text-xs font-semibold text-slate-700">
                                  Allowed Connect Scopes
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                                  {CONNECT_SCOPE_OPTIONS.map((opt) => {
                                    const checked = editOauthScopes.includes(opt.id);
                                    return (
                                      <label
                                        key={opt.id}
                                        className={`p-2.5 rounded-xl border cursor-pointer transition-colors flex items-start gap-2.5 ${
                                          checked
                                            ? 'bg-blue-50/60 border-blue-300'
                                            : 'bg-white border-slate-200 hover:border-slate-300'
                                        }`}
                                      >
                                        <input
                                          type="checkbox"
                                          checked={checked}
                                          onChange={() => toggleEditOAuthScope(opt.id)}
                                          className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                                        />
                                        <div className="min-w-0">
                                          <div className="text-xs font-semibold text-slate-900">
                                            {opt.label}
                                          </div>
                                          <div className="font-mono text-[10px] text-slate-500">
                                            {opt.id}
                                          </div>
                                        </div>
                                      </label>
                                    );
                                  })}
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                                <button
                                  type="button"
                                  onClick={cancelEditOAuthClient}
                                  className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="submit"
                                  disabled={isDisabled}
                                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-xl inline-flex items-center gap-1.5"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  <span>{busy ? 'Saving...' : 'Save Changes'}</span>
                                </button>
                              </div>
                            </form>
                          ) : (
                            <>
                              <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                                <div className="space-y-1.5 min-w-0">
                                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                                    <span className="text-sm font-bold text-slate-900">
                                      {client.name}
                                    </span>
                                    <span
                                      className={`text-xs font-semibold ${
                                        isActive ? 'text-emerald-700' : 'text-amber-700'
                                      }`}
                                    >
                                      {isActive ? 'Active' : 'Paused'}
                                    </span>
                                    <span className="text-slate-300">·</span>
                                    <span className="text-xs text-slate-500 inline-flex items-center gap-1">
                                      {client.isPlatformVerified ? (
                                        <>
                                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                                          <span>Official partner</span>
                                        </>
                                      ) : (
                                        <span>Custom client</span>
                                      )}
                                    </span>
                                    {client.websiteUrl && (
                                      <>
                                        <span className="text-slate-300">·</span>
                                        <span className="text-xs text-slate-500 truncate max-w-[220px]">
                                          {client.websiteUrl.replace(/^https?:\/\//, '')}
                                        </span>
                                      </>
                                    )}
                                  </div>
                                  <p className="text-xs text-slate-600">{client.description}</p>
                                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-xs">
                                    <span className="inline-flex items-center gap-1.5 text-slate-700">
                                      <span className="text-slate-500">Client ID:</span>
                                      <code className="font-mono font-semibold tabular-nums">
                                        {client.clientId}
                                      </code>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          copyValue(`cid-${client.clientId}`, client.clientId)
                                        }
                                        className="text-blue-600 hover:text-blue-700"
                                        aria-label={`Copy client ID for ${client.name}`}
                                      >
                                        {copiedToken === `cid-${client.clientId}` ? (
                                          <Check className="w-3.5 h-3.5" />
                                        ) : (
                                          <Copy className="w-3.5 h-3.5" />
                                        )}
                                      </button>
                                    </span>
                                    <span className="text-slate-500">
                                      Auth:{' '}
                                      <span className="font-medium text-slate-700">
                                        Default Business Secret Key + Connect ID
                                      </span>
                                    </span>
                                    {client.updatedAt && (
                                      <span className="text-slate-400">
                                        Updated {new Date(client.updatedAt).toLocaleDateString()}
                                      </span>
                                    )}
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-2 shrink-0">
                                  <button
                                    type="button"
                                    disabled={!isActive}
                                    onClick={() => launchTestConsent(client)}
                                    title={
                                      isActive
                                        ? `Launch live OAuth consent screen for ${client.name}`
                                        : 'Activate this client to launch consent'
                                    }
                                    className="px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap"
                                  >
                                    <span>Launch Connect Consent</span>
                                    <ExternalLink className="w-3.5 h-3.5" />
                                  </button>
                                  {isOwnerClient && canManageKeys ? (
                                    <>
                                      <button
                                        type="button"
                                        disabled={isDisabled}
                                        onClick={() => startEditOAuthClient(client)}
                                        className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap"
                                      >
                                        <Pencil className="w-3.5 h-3.5" />
                                        <span>Edit</span>
                                      </button>
                                      <button
                                        type="button"
                                        disabled={isDisabled}
                                        onClick={() => handleToggleOAuthClientStatus(client)}
                                        className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap"
                                      >
                                        {isActive ? (
                                          <>
                                            <Pause className="w-3.5 h-3.5" />
                                            <span>Pause</span>
                                          </>
                                        ) : (
                                          <>
                                            <Play className="w-3.5 h-3.5 text-emerald-600" />
                                            <span>Activate</span>
                                          </>
                                        )}
                                      </button>
                                      {confirmDeleteClientId === client.clientId ? (
                                        <>
                                          <button
                                            type="button"
                                            disabled={isDisabled}
                                            onClick={() => handleDeleteOAuthClient(client.clientId)}
                                            className="px-3 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-xl whitespace-nowrap"
                                          >
                                            Confirm Delete
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => setConfirmDeleteClientId(null)}
                                            className="px-3 py-2 text-xs font-semibold text-slate-600 bg-slate-100 rounded-xl whitespace-nowrap"
                                          >
                                            Cancel
                                          </button>
                                        </>
                                      ) : (
                                        <button
                                          type="button"
                                          disabled={isDisabled}
                                          onClick={() => setConfirmDeleteClientId(client.clientId)}
                                          className="px-3 py-2 text-xs font-semibold text-red-700 bg-red-50/70 border border-red-200 hover:bg-red-100 rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap"
                                          aria-label={`Delete ${client.name}`}
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                          <span>Delete</span>
                                        </button>
                                      )}
                                    </>
                                  ) : (
                                    <span className="text-[11px] font-medium text-slate-500 px-2">
                                      {!isOwnerClient
                                        ? 'Managed by partner workspace'
                                        : 'Owner/Admin role required'}
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-100 text-xs">
                                <div className="space-y-1 min-w-0">
                                  <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                                    Registered Redirect URIs
                                  </div>
                                  <div className="space-y-1">
                                    {client.redirectUris.map((uri) => (
                                      <div
                                        key={uri}
                                        className="font-mono text-[11px] text-slate-700 break-all"
                                      >
                                        {uri}
                                      </div>
                                    ))}
                                  </div>
                                </div>
                                <div className="space-y-1">
                                  <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                                    Allowed Scopes
                                  </div>
                                  <div className="font-mono text-[11px] text-slate-600 leading-relaxed">
                                    {client.allowedScopes.join(' · ')}
                                  </div>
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
          )}

          {/* SUB-TAB C: CONNECT API DOCS */}
          {connectSubTab === 'docs' && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5 min-w-0">
              <div>
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Code2 className="w-4 h-4 text-blue-600" />
                  <span>OAuth 2.0 &amp; Connect Integration Reference</span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  OAuth 2.0 Authorization Code + PKCE S256 using your default Business Secret API
                  Key and the merchant&apos;s Connect ID (
                  <code className="font-mono text-slate-700">Looma-Account: lp_acct_...</code>).
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                {[
                  {
                    method: 'GET',
                    path: '/oauth/authorize',
                    desc: 'Merchant OAuth 2.0 consent page',
                  },
                  {
                    method: 'POST',
                    path: '/oauth/token',
                    desc: 'Exchange code for Connect ID (default Secret Key)',
                  },
                  {
                    method: 'GET',
                    path: '/api/connect/account',
                    desc: 'Inspect merchant via default Secret Key + Looma-Account',
                  },
                  {
                    method: 'POST',
                    path: '/oauth/deauthorize',
                    desc: 'Revoke a connected merchant Connect ID',
                  },
                ].map((ep) => (
                  <div
                    key={ep.path}
                    className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center gap-2.5 min-w-0"
                  >
                    <span
                      className={`font-mono text-[10px] font-bold px-2 py-0.5 rounded shrink-0 ${
                        ep.method === 'GET'
                          ? 'bg-blue-100 text-blue-800'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {ep.method}
                    </span>
                    <div className="min-w-0">
                      <div className="font-mono text-xs font-semibold text-slate-900 truncate">
                        {ep.path}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">{ep.desc}</div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'authorize', label: '1. Authorize Redirect' },
                    { id: 'token', label: '2. Exchange Code for Connect ID' },
                    { id: 'account-charge', label: '3. Call API with Looma-Account' },
                    { id: 'refresh-revoke', label: '4. Deauthorize Merchant' },
                  ] as { id: DocTab; label: string }[]
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setDocTab(item.id)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                      docTab === item.id
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200 hover:text-slate-900'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div className="rounded-xl border border-slate-200 overflow-hidden min-w-0">
                <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900">
                      {connectCodeSnippets[docTab].title}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {connectCodeSnippets[docTab].subtitle}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      copyValue(`doc-${docTab}`, connectCodeSnippets[docTab].code)
                    }
                    className="px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg inline-flex items-center gap-1.5 shrink-0"
                  >
                    {copiedToken === `doc-${docTab}` ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedToken === `doc-${docTab}` ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
                <pre className="p-4 bg-slate-950 text-slate-100 text-xs font-mono overflow-x-auto leading-relaxed whitespace-pre-wrap break-all">
                  {connectCodeSnippets[docTab].code}
                </pre>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
