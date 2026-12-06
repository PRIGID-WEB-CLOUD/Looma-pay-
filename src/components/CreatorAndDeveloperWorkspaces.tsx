import React, { useState } from 'react';
import { PlatformSnapshot } from '../types';
import { apiFetch, readApiJson } from '../utils/api';
import { CheckCircle2, AlertCircle, Send, Play, Ban } from 'lucide-react';
import { LoomaTaxDeveloperSection } from './LoomaTaxDeveloperSection';

interface DeveloperProps {
  snapshot: PlatformSnapshot;
  subRoute: string;
  onNavigate?: (path: string) => void;
  onRefreshSnapshot: (snap: PlatformSnapshot) => void;
}

const OPENAPI_ENDPOINTS = [
  {
    method: 'GET',
    path: '/v1/health',
    scope: 'public:health',
    summary: 'Check API gateway readiness and ledger health',
    tryable: true,
  },
  {
    method: 'GET',
    path: '/v1/me',
    scope: 'oidc:identity',
    summary: 'Retrieve current authenticated user identity',
    tryable: true,
  },
  {
    method: 'GET',
    path: '/v1/accounts',
    scope: 'accounts:read',
    summary: 'List multi-currency accounts and balances in minor units',
    tryable: true,
  },
  {
    method: 'GET',
    path: '/v1/openapi.json',
    scope: 'docs:read',
    summary: 'Fetch OpenAPI 3.1.0 schema specification',
    tryable: true,
  },
  {
    method: 'POST',
    path: '/api/payments/initialize',
    scope: 'secret_key:bearer',
    summary: 'Initialize a hosted payment and return { checkoutUrl, reference }',
    tryable: false,
  },
  {
    method: 'GET',
    path: '/checkout/{reference}',
    scope: 'public:hosted_checkout',
    summary: 'Hosted checkout page redirecting buyer back to callbackUrl?reference=...',
    tryable: false,
  },
  {
    method: 'GET',
    path: '/api/payments/verify/{reference}',
    scope: 'secret_key:bearer',
    summary: 'Verify authoritative payment status (paid, pending, failed, refunded) and transactionId',
    tryable: false,
  },
  {
    method: 'POST',
    path: '/api/payments/refund',
    scope: 'secret_key|oauth:refunds:write',
    summary: 'Issue seller refund with double-entry ledger reversal and signed webhook',
    tryable: false,
  },
  {
    method: 'GET',
    path: '/oauth/authorize',
    scope: 'oauth2:connect_consent',
    summary: 'Stripe Connect-style merchant OAuth 2.0 consent page with PKCE S256 support',
    tryable: false,
  },
  {
    method: 'POST',
    path: '/oauth/token',
    scope: 'secret_key+oauth2:code_exchange',
    summary: 'Exchange authorization_code using your default Business Secret API Key to receive the merchant Connect ID (lp_acct_*)',
    tryable: false,
  },
  {
    method: 'GET',
    path: '/api/connect/account',
    scope: 'secret_key+Looma-Account',
    summary: 'Retrieve connected merchant Connect ID (lp_acct_*), KYB status, currencies, and granted scopes using default Secret Key + Looma-Account header',
    tryable: false,
  },
  {
    method: 'POST',
    path: '/oauth/deauthorize',
    scope: 'secret_key',
    summary: 'Disconnect a merchant Connect ID (lp_acct_*) from your Connect platform using your default Secret API Key',
    tryable: false,
  },
  {
    method: 'POST',
    path: '/v1/transfers',
    scope: 'transfers:write',
    summary: 'Create an internal or bank transfer with idempotency support',
    tryable: false,
  },
  {
    method: 'POST',
    path: '/v1/payment-intents',
    scope: 'payment_intents:write',
    summary: 'Create a customer checkout session',
    tryable: false,
  },
  {
    method: 'POST',
    path: '/v1/payment-intents/{id}/confirm',
    scope: 'payment_intents:write',
    summary: 'Confirm a payment intent server-side',
    tryable: false,
  },
  {
    method: 'GET',
    path: '/v1/tax/architecture',
    scope: 'tax:read',
    summary: 'Inspect 3-level governance and live status of all 12 Looma Tax modules',
    tryable: true,
  },
  {
    method: 'POST',
    path: '/v1/tax/calculate',
    scope: 'tax:calculate',
    summary: 'Calculate minor-unit exclusive/inclusive tax across 54 African countries, America, and Europe',
    tryable: false,
  },
  {
    method: 'POST',
    path: '/v1/tax/invoices',
    scope: 'tax:invoices:write',
    summary: 'Generate tax-compliant invoices and downloadable PDF 1.4 documents',
    tryable: false,
  },
];

const AVAILABLE_SCOPES = [
  'payment_intents:write',
  'payment_intents:read',
  'transfers:write',
  'refunds:write',
  'webhooks:read',
];

export const DeveloperWorkspace: React.FC<DeveloperProps> = ({
  snapshot,
  subRoute,
  onNavigate,
  onRefreshSnapshot,
}) => {
  const [appName, setAppName] = useState('');
  const [appDesc, setAppDesc] = useState('');
  const [selectedAppId, setSelectedAppId] = useState(snapshot.developerApps[0]?.id || '');
  const [selectedScopes, setSelectedScopes] = useState<string[]>([
    'payment_intents:write',
    'payment_intents:read',
    'webhooks:read',
  ]);
  const [webhookUrl, setWebhookUrl] = useState('');
  const [newlyGeneratedKey, setNewlyGeneratedKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [eventFilter, setEventFilter] = useState<string>('ALL');
  const [expandedEventId, setExpandedEventId] = useState<string | null>(null);
  const [sandboxResponse, setSandboxResponse] = useState<{ endpoint: string; body: string } | null>(null);

  async function handleCreateApp(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    if (!appName.trim()) {
      setFeedback({ type: 'error', message: 'Enter an application name.' });
      return;
    }
    const res = await apiFetch('/v1/developers/apps', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: appName, description: appDesc }),
    });
    const data = await readApiJson(res);
    if (res.ok) {
      onRefreshSnapshot(data.snapshot);
      setSelectedAppId(data.app.id);
      setAppName('');
      setAppDesc('');
      setFeedback({ type: 'success', message: `Registered application ${data.app.name}.` });
    } else {
      setFeedback({ type: 'error', message: data.error || 'Could not register app.' });
    }
  }

  async function handleToggleApp(appId: string) {
    const res = await apiFetch(`/v1/developers/apps/${appId}/toggle`, { method: 'POST' });
    const data = await readApiJson(res);
    if (res.ok) {
      onRefreshSnapshot(data.snapshot);
      setFeedback({ type: 'success', message: `${data.app.name} is now ${data.app.status}.` });
    }
  }

  async function handleRollApiKey() {
    if (!selectedAppId) return;
    const res = await apiFetch('/v1/developers/api-keys', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        appId: selectedAppId,
        scopes: selectedScopes.length > 0 ? selectedScopes : ['payment_intents:read'],
      }),
    });
    const data = await readApiJson(res);
    if (res.ok) {
      onRefreshSnapshot(data.snapshot);
      setNewlyGeneratedKey(data.rawSecretOnce);
      setFeedback({
        type: 'success',
        message: 'Created a new scoped API key. Copy it below — it will only be shown once.',
      });
    }
  }

  async function handleRevokeApiKey(keyId: string) {
    const res = await apiFetch(`/v1/developers/api-keys/${keyId}/revoke`, { method: 'POST' });
    const data = await readApiJson(res);
    if (res.ok) {
      onRefreshSnapshot(data.snapshot);
      setFeedback({ type: 'success', message: `Revoked API key ${data.key.maskedKey}.` });
    }
  }

  async function handleRegisterWebhook(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    if (!selectedAppId || !webhookUrl.trim()) return;
    const res = await apiFetch('/v1/developers/webhooks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        appId: selectedAppId,
        url: webhookUrl,
        subscribedEvents: ['payment.created', 'payment.succeeded', 'transfer.completed', 'refund.completed'],
      }),
    });
    const data = await readApiJson(res);
    if (res.ok) {
      onRefreshSnapshot(data.snapshot);
      setFeedback({ type: 'success', message: `Added webhook endpoint ${data.endpoint.url}.` });
    }
  }

  async function handleSendTestWebhook(endpointId: string) {
    const res = await apiFetch(`/v1/developers/webhooks/${endpointId}/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventType: 'payment.succeeded' }),
    });
    const data = await readApiJson(res);
    if (res.ok) {
      onRefreshSnapshot(data.snapshot);
      setFeedback({
        type: 'success',
        message: `Sent signed test event ${data.delivery.eventId} (HTTP ${data.delivery.httpStatus}).`,
      });
    }
  }

  async function handleTrySandboxEndpoint(path: string) {
    const res = await apiFetch(path);
    const json = await readApiJson(res);
    setSandboxResponse({
      endpoint: `GET ${path} (HTTP ${res.status})`,
      body: JSON.stringify(json, null, 2).slice(0, 1400),
    });
  }

  const filteredDeliveries = snapshot.webhookDeliveries.filter(
    (d) => eventFilter === 'ALL' || d.eventType === eventFilter
  );

  const devHeaders: Record<string, { title: string; subtitle: string }> = {
    '/developers': { title: 'Developer Overview', subtitle: 'Build with Looma Pay REST APIs, scoped keys, and signed webhooks' },
    '/developers/apps': { title: 'Applications', subtitle: 'Register and manage your connected sandbox applications' },
    '/developers/api-keys': { title: 'API Keys', subtitle: 'Issue scoped credentials and revoke old keys' },
    '/developers/webhooks': { title: 'Webhooks', subtitle: 'Configure HTTPS endpoints and test HMAC-SHA256 event signatures' },
    '/developers/tax': { title: 'Looma Tax Infrastructure', subtitle: 'Level 1 platform configuration: tax provider credentials, policies, webhooks, and architecture' },
    '/developers/events': { title: 'Event Logs', subtitle: 'Inspect delivered webhook events and JSON payloads' },
    '/developers/documentation': { title: 'API Reference', subtitle: 'Interactive OpenAPI 3.1.0 endpoint explorer' },
    '/developers/usage': { title: 'API Usage', subtitle: 'Review rate limits and webhook event volume' },
  };
  const headerInfo = devHeaders[subRoute] || devHeaders['/developers'];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{headerInfo.title}</h1>
          <p className="text-sm text-slate-500 mt-1">{headerInfo.subtitle}</p>
        </div>
        {onNavigate && (
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('/developers/documentation')}
              className="px-4 py-2 min-h-[42px] text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl whitespace-nowrap"
            >
              API Reference
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/developers/api-keys')}
              className="px-4 py-2 min-h-[42px] text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl whitespace-nowrap"
            >
              Create API Key
            </button>
          </div>
        )}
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

      {newlyGeneratedKey && (
        <div className="p-4 rounded-xl bg-slate-900 text-white space-y-2">
          <div className="text-xs text-blue-300 font-semibold">New Secret Key (Copy Now)</div>
          <div className="font-mono text-xs sm:text-sm bg-slate-950 p-3 rounded border border-slate-800 break-all">
            {newlyGeneratedKey}
          </div>
        </div>
      )}

      {/* OVERVIEW (/developers) */}
      {subRoute === '/developers' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-5 bg-white rounded-2xl border border-slate-200">
              <div className="text-xs text-slate-500">Applications</div>
              <div className="text-2xl font-bold font-mono text-slate-900 mt-1.5">
                {snapshot.developerApps.length}
              </div>
              <div className="text-xs text-slate-500 mt-1">Sandbox mode</div>
            </div>
            <div className="p-5 bg-white rounded-2xl border border-slate-200">
              <div className="text-xs text-slate-500">Active API Keys</div>
              <div className="text-2xl font-bold font-mono text-slate-900 mt-1.5">
                {snapshot.apiKeys.filter((k) => k.status === 'ACTIVE').length}
              </div>
              <div className="text-xs text-slate-500 mt-1">SHA-256 hashed</div>
            </div>
            <div className="p-5 bg-white rounded-2xl border border-slate-200">
              <div className="text-xs text-slate-500">Webhook Endpoints</div>
              <div className="text-2xl font-bold font-mono text-slate-900 mt-1.5">
                {snapshot.webhookEndpoints.length}
              </div>
              <div className="text-xs text-slate-500 mt-1">HMAC-SHA256 signed</div>
            </div>
            <div className="p-5 bg-white rounded-2xl border border-slate-200">
              <div className="text-xs text-slate-500">Delivered Events</div>
              <div className="text-2xl font-bold font-mono text-blue-700 mt-1.5">
                {snapshot.webhookDeliveries.length}
              </div>
              <div className="text-xs text-slate-500 mt-1">100% delivery rate</div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              { title: 'Manage Applications', desc: 'Create or toggle connected apps', path: '/developers/apps' },
              { title: 'Issue API Keys', desc: 'Generate scoped credentials', path: '/developers/api-keys' },
              { title: 'Test Webhooks', desc: 'Send signed HMAC events', path: '/developers/webhooks' },
            ].map((card) => (
              <button
                key={card.path}
                type="button"
                onClick={() => onNavigate?.(card.path)}
                className="text-left p-5 bg-white rounded-2xl border border-slate-200 hover:border-blue-400 transition-colors"
              >
                <div className="text-sm font-semibold text-slate-900">{card.title}</div>
                <div className="text-xs text-slate-500 mt-1">{card.desc}</div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* APPS (/developers/apps) */}
      {subRoute === '/developers/apps' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Register Application</h2>
            <form onSubmit={handleCreateApp} className="space-y-4">
              <div>
                <label htmlFor="dev-app-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Application Name
                </label>
                <input
                  id="dev-app-name"
                  type="text"
                  value={appName}
                  onChange={(e) => setAppName(e.target.value)}
                  placeholder="e.g. Storefront Checkout"
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="dev-app-desc" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Description
                </label>
                <input
                  id="dev-app-desc"
                  type="text"
                  value={appDesc}
                  onChange={(e) => setAppDesc(e.target.value)}
                  placeholder="Integration purpose"
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 px-4 min-h-[44px] text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl"
              >
                Create Application
              </button>
            </form>
          </div>

          <div className="lg:col-span-2 p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Registered Applications</h2>
            <div className="space-y-3">
              {snapshot.developerApps.map((app) => (
                <div
                  key={app.id}
                  className="p-4 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                >
                  <div>
                    <div className="text-sm font-semibold text-slate-900">{app.name}</div>
                    <div className="text-xs text-slate-500 mt-0.5">{app.description}</div>
                    <div className="text-xs font-mono text-slate-500 mt-1">
                      {app.id} · {app.status}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleApp(app.id)}
                    className="px-3.5 py-2 min-h-[40px] text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg self-start sm:self-auto"
                  >
                    {app.status === 'ACTIVE' ? 'Disable' : 'Enable'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* API KEYS (/developers/api-keys) */}
      {subRoute === '/developers/api-keys' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Create Scoped API Key</h2>
            <select
              aria-label="Select application"
              value={selectedAppId}
              onChange={(e) => setSelectedAppId(e.target.value)}
              className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg bg-white"
            >
              {snapshot.developerApps.map((app) => (
                <option key={app.id} value={app.id}>
                  {app.name}
                </option>
              ))}
            </select>
            <div className="space-y-2">
              <div className="text-xs font-medium text-slate-600">Permissions</div>
              {AVAILABLE_SCOPES.map((scope) => (
                <label key={scope} className="flex items-center gap-2 text-xs font-mono text-slate-700 min-h-[28px] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selectedScopes.includes(scope)}
                    onChange={(e) => {
                      if (e.target.checked) setSelectedScopes((prev) => [...prev, scope]);
                      else setSelectedScopes((prev) => prev.filter((s) => s !== scope));
                    }}
                    className="w-4 h-4 accent-blue-600"
                  />
                  <span>{scope}</span>
                </label>
              ))}
            </div>
            <button
              type="button"
              onClick={handleRollApiKey}
              className="w-full py-2.5 px-4 min-h-[44px] text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl"
            >
              Generate API Key
            </button>
          </div>

          <div className="lg:col-span-2 p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Active &amp; Revoked Keys</h2>
            <div className="space-y-3">
              {snapshot.apiKeys.map((k) => (
                <div
                  key={k.id}
                  className="p-4 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900">
                      {k.appName} · <span className={k.status === 'ACTIVE' ? 'text-emerald-700' : 'text-red-600'}>{k.status}</span>
                    </div>
                    <div className="text-xs font-mono text-slate-600 break-all mt-0.5">{k.maskedKey}</div>
                    <div className="text-[11px] font-mono text-slate-500 mt-1">{k.scopes.join(' · ')}</div>
                  </div>
                  {k.status === 'ACTIVE' && (
                    <button
                      type="button"
                      onClick={() => handleRevokeApiKey(k.id)}
                      className="px-3 py-2 min-h-[40px] text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg inline-flex items-center gap-1.5 self-start sm:self-auto"
                    >
                      <Ban className="w-3.5 h-3.5" />
                      Revoke
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* WEBHOOKS (/developers/webhooks) */}
      {subRoute === '/developers/webhooks' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Add Webhook Endpoint</h2>
            <form onSubmit={handleRegisterWebhook} className="space-y-4">
              <input
                type="url"
                aria-label="Webhook HTTPS URL"
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                className="w-full px-3.5 py-2.5 min-h-[44px] text-xs font-mono border border-slate-300 rounded-lg"
              />
              <button
                type="submit"
                className="w-full py-2.5 px-4 min-h-[44px] text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl"
              >
                Add Endpoint
              </button>
            </form>
          </div>

          <div className="lg:col-span-2 p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Configured Endpoints</h2>
            <div className="space-y-3">
              {snapshot.webhookEndpoints.map((ep) => (
                <div
                  key={ep.id}
                  className="p-4 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="font-mono text-xs font-semibold text-slate-900 break-all">{ep.url}</div>
                    <div className="font-mono text-[11px] text-slate-500 break-all">
                      Secret: {ep.signingSecretMasked}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSendTestWebhook(ep.id)}
                    className="px-3.5 py-2 min-h-[40px] text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg inline-flex items-center gap-1.5 self-start sm:self-auto"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Send Test Event
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* EVENT LOGS (/developers/events) */}
      {subRoute === '/developers/events' && (
        <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <h2 className="text-base font-semibold text-slate-900">Webhook Event Deliveries</h2>
            <select
              aria-label="Filter webhook events"
              value={eventFilter}
              onChange={(e) => setEventFilter(e.target.value)}
              className="px-3.5 py-2 min-h-[40px] text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="ALL">All Events</option>
              <option value="payment.succeeded">payment.succeeded</option>
              <option value="payment.created">payment.created</option>
              <option value="transfer.completed">transfer.completed</option>
              <option value="refund.completed">refund.completed</option>
            </select>
          </div>
          <div className="space-y-3">
            {filteredDeliveries.slice(0, 12).map((wh) => (
              <div key={wh.id} className="p-4 rounded-xl border border-slate-200 bg-slate-50 text-xs space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 font-mono">
                  <span className="font-semibold text-slate-900">{wh.eventType} ({wh.eventId})</span>
                  <span className="text-emerald-700">HTTP {wh.httpStatus} · {wh.deliveryStatus}</span>
                </div>
                <div className="font-mono text-slate-500 break-all">{wh.url}</div>
                <button
                  type="button"
                  onClick={() => setExpandedEventId(expandedEventId === wh.id ? null : wh.id)}
                  className="text-xs font-semibold text-blue-600 hover:underline"
                >
                  {expandedEventId === wh.id ? 'Hide Payload' : 'Inspect Payload'}
                </button>
                {expandedEventId === wh.id && (
                  <pre className="p-3 rounded-lg bg-slate-900 text-slate-100 font-mono text-[11px] overflow-x-auto">
                    {JSON.stringify(wh.payload, null, 2)}
                  </pre>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* OPENAPI DOCS (/developers/documentation) */}
      {subRoute === '/developers/documentation' && (
        <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">REST API Endpoints (/v1/*)</h2>
          <div className="divide-y divide-slate-100">
            {OPENAPI_ENDPOINTS.map((ep) => (
              <div key={ep.path} className="py-3.5 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
                  <span className="font-semibold text-slate-900">{ep.method} {ep.path}</span>
                  <div className="flex items-center gap-2">
                    <span className="text-slate-500">{ep.scope}</span>
                    {ep.tryable && (
                      <button
                        type="button"
                        onClick={() => handleTrySandboxEndpoint(ep.path)}
                        className="px-3 py-1.5 min-h-[34px] text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg inline-flex items-center gap-1"
                      >
                        <Play className="w-3 h-3" />
                        Try Live
                      </button>
                    )}
                  </div>
                </div>
                <p className="text-xs text-slate-600">{ep.summary}</p>
              </div>
            ))}
          </div>
          {sandboxResponse && (
            <div className="p-4 rounded-xl bg-slate-900 text-slate-100 font-mono text-xs space-y-2">
              <div className="text-blue-300 font-semibold">{sandboxResponse.endpoint}</div>
              <pre className="text-[11px] leading-relaxed overflow-x-auto max-h-64 text-slate-200">
                {sandboxResponse.body}
              </pre>
            </div>
          )}
        </div>
      )}

      {/* USAGE (/developers/usage) */}
      {subRoute === '/developers/usage' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-3 text-sm">
            <h2 className="text-base font-semibold text-slate-900">Rate Limits &amp; Health</h2>
            <div className="flex justify-between py-2 border-b border-slate-100">
              <span className="text-slate-600">Gateway Limit</span>
              <span className="font-mono font-semibold text-slate-900">1,200 req/min</span>
            </div>
            <div className="flex justify-between py-2 border-b border-slate-100">
              <span className="text-slate-600">Webhook Deliveries</span>
              <span className="font-mono font-semibold text-slate-900">{snapshot.webhookDeliveries.length}</span>
            </div>
            <div className="flex justify-between py-2">
              <span className="text-slate-600">Ledger Entries Posted</span>
              <span className="font-mono font-semibold text-slate-900">{snapshot.journalEntries.length}</span>
            </div>
          </div>

          <div className="p-6 bg-white rounded-2xl border border-slate-200 space-y-3 text-xs font-mono">
            <h2 className="text-base font-sans font-semibold text-slate-900">Events by Type</h2>
            <div className="flex justify-between p-3 rounded-lg bg-slate-50 border border-slate-200">
              <span>payment.*</span>
              <span className="font-bold">{snapshot.webhookDeliveries.filter((w) => w.eventType.startsWith('payment.')).length}</span>
            </div>
            <div className="flex justify-between p-3 rounded-lg bg-slate-50 border border-slate-200">
              <span>transfer.completed</span>
              <span className="font-bold">{snapshot.webhookDeliveries.filter((w) => w.eventType === 'transfer.completed').length}</span>
            </div>
            <div className="flex justify-between p-3 rounded-lg bg-slate-50 border border-slate-200">
              <span>other events</span>
              <span className="font-bold">{snapshot.webhookDeliveries.filter((w) => !w.eventType.startsWith('payment.') && w.eventType !== 'transfer.completed').length}</span>
            </div>
          </div>
        </div>
      )}

      {/* LOOMA TAX INFRASTRUCTURE (/developers/tax) */}
      {subRoute === '/developers/tax' && (
        <LoomaTaxDeveloperSection snapshot={snapshot} onNotice={setFeedback} />
      )}
    </div>
  );
};
