import React, { useEffect, useState } from 'react';
import { apiFetch, readApiJson } from '../utils/api';
import type { PlatformSnapshot } from '../types';

interface LoomaTaxDeveloperSectionProps {
  snapshot: PlatformSnapshot;
  onNotice: (next: { type: 'success' | 'error'; message: string } | null) => void;
}

const EXTERNAL_PROVIDER_CODES = [
  'GRA_EVAT',
  'FIRS_NG',
  'KRA_ETIMS',
  'EU_VIES',
  'STRIPE_TAX',
  'AVALARA',
  'TAXJAR',
] as const;

const TAX_WEBHOOK_EVENTS = [
  'tax.calculated',
  'tax.committed',
  'tax.reversed',
  'tax.calculation_failed',
  'tax.exemption_reviewed',
  'tax.wht_issued',
  'tax.filing_submitted',
] as const;

type DevTab = 'architecture' | 'providers' | 'policies' | 'webhooks';

export function LoomaTaxDeveloperSection({
  snapshot,
  onNotice,
}: LoomaTaxDeveloperSectionProps) {
  const canConfigure =
    snapshot.user.adminRole !== 'NONE' || snapshot.user.accountType === 'BUSINESS';

  const [activeTab, setActiveTab] = useState<DevTab>('providers');
  const [submitting, setSubmitting] = useState<string | null>(null);
  const [architecture, setArchitecture] = useState<any | null>(null);
  const [providers, setProviders] = useState<any[]>([]);
  const [policy, setPolicy] = useState<any | null>(null);
  const [webhooks, setWebhooks] = useState<any[]>([]);

  // Provider credential binding form (Level 1 — env var names only)
  const [provCode, setProvCode] = useState<(typeof EXTERNAL_PROVIDER_CODES)[number]>('GRA_EVAT');
  const [provDisplayName, setProvDisplayName] = useState('');
  const [provEnv, setProvEnv] = useState<'SANDBOX' | 'PRODUCTION'>('SANDBOX');
  const [provEndpoint, setProvEndpoint] = useState('');
  const [provCredEnvVar, setProvCredEnvVar] = useState('');
  const [provWhEnvVar, setProvWhEnvVar] = useState('');

  // Tax calculation policy form
  const [roundingMode, setRoundingMode] = useState<'HALF_UP' | 'HALF_EVEN'>('HALF_UP');
  const [defaultBehavior, setDefaultBehavior] = useState<'EXCLUSIVE' | 'INCLUSIVE'>('EXCLUSIVE');
  const [enforceStrictZeroFallback, setEnforceStrictZeroFallback] = useState(true);
  const [requireVerifiedTaxId, setRequireVerifiedTaxId] = useState(true);
  const [autoApplyExemptions, setAutoApplyExemptions] = useState(true);
  const [autoRecordWht, setAutoRecordWht] = useState(true);

  // Tax webhook subscription form
  const [whUrl, setWhUrl] = useState('');
  const [whSecretEnvVar, setWhSecretEnvVar] = useState('');
  const [whEvents, setWhEvents] = useState<string[]>([
    'tax.committed',
    'tax.reversed',
    'tax.calculation_failed',
  ]);

  async function loadDeveloperTaxConfig() {
    const [archRes, polRes] = await Promise.all([
      apiFetch('/v1/tax/architecture'),
      apiFetch('/v1/tax/policies'),
    ]);
    if (archRes.ok) {
      setArchitecture(await readApiJson(archRes));
    }
    if (polRes.ok) {
      const polData = await readApiJson(polRes);
      if (polData?.policy) {
        setPolicy(polData.policy);
        setRoundingMode(polData.policy.roundingMode || 'HALF_UP');
        setDefaultBehavior(polData.policy.defaultTaxBehavior || 'EXCLUSIVE');
        setEnforceStrictZeroFallback(Boolean(polData.policy.enforceStrictZeroFallback));
        setRequireVerifiedTaxId(Boolean(polData.policy.requireVerifiedTaxIdForReverseCharge));
        setAutoApplyExemptions(Boolean(polData.policy.autoApplyApprovedExemptions));
        setAutoRecordWht(Boolean(polData.policy.autoRecordWhtLiability));
      }
    }
    if (canConfigure) {
      const [provRes, whRes] = await Promise.all([
        apiFetch('/v1/tax/providers'),
        apiFetch('/v1/tax/webhooks'),
      ]);
      if (provRes.ok) {
        setProviders((await readApiJson(provRes))?.providers || []);
      }
      if (whRes.ok) {
        setWebhooks((await readApiJson(whRes))?.webhooks || []);
      }
    }
  }

  useEffect(() => {
    void loadDeveloperTaxConfig();
  }, [snapshot.user.id, canConfigure]);

  async function runAction(key: string, fn: () => Promise<void>) {
    if (submitting) return;
    setSubmitting(key);
    onNotice(null);
    try {
      await fn();
    } catch (err: any) {
      onNotice({ type: 'error', message: err?.message || 'Tax developer operation failed.' });
    } finally {
      setSubmitting(null);
    }
  }

  async function handleSaveProvider(e: React.FormEvent) {
    e.preventDefault();
    await runAction('save_provider', async () => {
      const res = await apiFetch('/v1/tax/providers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          providerCode: provCode,
          displayName: provDisplayName.trim(),
          environment: provEnv,
          endpointUrl: provEndpoint.trim(),
          credentialEnvVarName: provCredEnvVar.trim(),
          webhookSecretEnvVarName: provWhEnvVar.trim() || undefined,
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) {
        onNotice({ type: 'error', message: data?.error || 'Unable to register tax provider binding.' });
        return;
      }
      setProvDisplayName('');
      setProvEndpoint('');
      setProvCredEnvVar('');
      setProvWhEnvVar('');
      onNotice({
        type: 'success',
        message: `Registered ${data.integration.providerCode} (${data.integration.environment}) referencing ${data.integration.credentialEnvVarName}.`,
      });
      await loadDeveloperTaxConfig();
    });
  }

  async function handleVerifyProvider(code: string) {
    await runAction(`verify_${code}`, async () => {
      const res = await apiFetch(`/v1/tax/providers/${encodeURIComponent(code)}/verify`, {
        method: 'POST',
      });
      const data = await readApiJson(res);
      if (!res.ok) {
        onNotice({ type: 'error', message: data?.error || 'Provider verification failed.' });
        await loadDeveloperTaxConfig();
        return;
      }
      onNotice({
        type: 'success',
        message: `Verified ${data.integration.providerCode}: ${data.integration.lastCheckMessage}`,
      });
      await loadDeveloperTaxConfig();
    });
  }

  async function handleSavePolicy(e: React.FormEvent) {
    e.preventDefault();
    await runAction('save_policy', async () => {
      const res = await apiFetch('/v1/tax/policies', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roundingMode,
          defaultTaxBehavior: defaultBehavior,
          enforceStrictZeroFallback,
          requireVerifiedTaxIdForReverseCharge: requireVerifiedTaxId,
          autoApplyApprovedExemptions: autoApplyExemptions,
          autoRecordWhtLiability: autoRecordWht,
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) {
        onNotice({ type: 'error', message: data?.error || 'Unable to update calculation policy.' });
        return;
      }
      onNotice({
        type: 'success',
        message: `Calculation policy updated (${data.policy.roundingMode} rounding · ${data.policy.defaultTaxBehavior} default).`,
      });
      await loadDeveloperTaxConfig();
    });
  }

  async function handleSaveWebhook(e: React.FormEvent) {
    e.preventDefault();
    await runAction('save_tax_webhook', async () => {
      const res = await apiFetch('/v1/tax/webhooks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: whUrl.trim(),
          subscribedEvents: whEvents,
          secretEnvVarName: whSecretEnvVar.trim() || undefined,
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) {
        onNotice({ type: 'error', message: data?.error || 'Unable to register tax webhook.' });
        return;
      }
      setWhUrl('');
      setWhSecretEnvVar('');
      onNotice({
        type: 'success',
        message: `Configured tax webhook ${data.webhook.url}.`,
      });
      await loadDeveloperTaxConfig();
    });
  }

  if (!canConfigure) {
    return (
      <div className="p-6 bg-white rounded-2xl border border-slate-200 text-sm text-slate-600">
        Level 1 Tax Platform Configuration requires a Developer Business or Admin account.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Architecture Header Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="text-xs font-medium text-slate-500">Tax Infrastructure Modules</div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {architecture?.modules?.length ?? 12}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">3-Level Responsibility Split</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="text-xs font-medium text-slate-500">Registered Tax Providers</div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {providers.length}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">Server env-var bindings only</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="text-xs font-medium text-slate-500">Active Rounding & Behavior</div>
          <div className="text-lg font-bold text-slate-900 mt-1 font-mono">
            {policy?.roundingMode || roundingMode} · {policy?.defaultTaxBehavior || defaultBehavior}
          </div>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div
        role="tablist"
        aria-label="Looma Tax Developer Sections"
        className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl w-fit"
      >
        {(
          [
            ['providers', 'Provider API Credentials'],
            ['policies', 'Calculation Policies'],
            ['webhooks', 'Tax Webhooks'],
            ['architecture', '12 Modules & Levels'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            role="tab"
            type="button"
            aria-selected={activeTab === key}
            onClick={() => setActiveTab(key)}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors ${
              activeTab === key
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Tab 1: Provider API Credentials */}
      {activeTab === 'providers' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            noValidate
            onSubmit={handleSaveProvider}
            className="bg-white rounded-xl border border-slate-200 p-6 space-y-4"
          >
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Register Tax Provider Credential Binding
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Bind external tax APIs using server environment variable identifiers. Raw API keys are never stored in application state.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="dev-tax-provider-code" className="block text-xs font-medium text-slate-700 mb-1">
                  Provider
                </label>
                <select
                  id="dev-tax-provider-code"
                  value={provCode}
                  onChange={(e) => setProvCode(e.target.value as any)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  {EXTERNAL_PROVIDER_CODES.map((code) => (
                    <option key={code} value={code}>
                      {code}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="dev-tax-provider-env" className="block text-xs font-medium text-slate-700 mb-1">
                  Environment
                </label>
                <select
                  id="dev-tax-provider-env"
                  value={provEnv}
                  onChange={(e) => setProvEnv(e.target.value as any)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  <option value="SANDBOX">SANDBOX</option>
                  <option value="PRODUCTION">PRODUCTION</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="dev-tax-provider-name" className="block text-xs font-medium text-slate-700 mb-1">
                Integration Display Name
              </label>
              <input
                id="dev-tax-provider-name"
                value={provDisplayName}
                onChange={(e) => setProvDisplayName(e.target.value)}
                placeholder="GRA Ghana E-VAT Gateway"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="dev-tax-provider-url" className="block text-xs font-medium text-slate-700 mb-1">
                API Endpoint (HTTPS)
              </label>
              <input
                id="dev-tax-provider-url"
                value={provEndpoint}
                onChange={(e) => setProvEndpoint(e.target.value)}
                placeholder="https://evat.gra.gov.gh/api/v1"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="dev-tax-provider-envvar" className="block text-xs font-medium text-slate-700 mb-1">
                  Credential Env Var Name
                </label>
                <input
                  id="dev-tax-provider-envvar"
                  value={provCredEnvVar}
                  onChange={(e) => setProvCredEnvVar(e.target.value)}
                  placeholder="GRA_EVAT_API_KEY"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label htmlFor="dev-tax-provider-whvar" className="block text-xs font-medium text-slate-700 mb-1">
                  Webhook Secret Env Var (Opt.)
                </label>
                <input
                  id="dev-tax-provider-whvar"
                  value={provWhEnvVar}
                  onChange={(e) => setProvWhEnvVar(e.target.value)}
                  placeholder="GRA_EVAT_WH_SECRET"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting === 'save_provider'}
              className="w-full rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white py-2.5 text-sm font-semibold transition-colors"
            >
              {submitting === 'save_provider' ? 'Saving Provider Binding...' : 'Save Provider Binding'}
            </button>
          </form>

          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-3">
            <h2 className="text-base font-semibold text-slate-900">
              Configured Provider Bindings ({providers.length})
            </h2>
            {providers.length === 0 ? (
              <p className="text-sm text-slate-500">
                No external tax provider bindings registered yet. Register a provider endpoint and server environment variable reference to connect external tax calculation or filing.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 text-sm">
                {providers.map((p) => (
                  <div key={p.providerCode} className="py-3.5 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">
                        {p.displayName} ({p.providerCode})
                      </span>
                      <button
                        type="button"
                        disabled={submitting === `verify_${p.providerCode}`}
                        onClick={() => void handleVerifyProvider(p.providerCode)}
                        className="rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 whitespace-nowrap"
                      >
                        Verify Env Binding
                      </button>
                    </div>
                    <div className="text-xs text-slate-600 font-mono">
                      {p.environment} · Env Var: {p.credentialEnvVarName} · {p.enabled ? 'ENABLED' : 'DISABLED'}
                    </div>
                    <div className="text-xs text-slate-500 break-all">{p.endpointUrl}</div>
                    {p.lastCheckMessage && (
                      <div
                        className={`text-xs ${
                          p.lastCheckStatus === 'VERIFIED' ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {p.lastCheckStatus}: {p.lastCheckMessage}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 2: Calculation Policies */}
      {activeTab === 'policies' && (
        <form
          onSubmit={handleSavePolicy}
          className="bg-white rounded-xl border border-slate-200 p-6 max-w-2xl space-y-4"
        >
          <div>
            <h2 className="text-base font-semibold text-slate-900">Tax Calculation Engine Policies</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Control global rounding, default tax-inclusive/exclusive behavior, exemption matching, and zero-fallback enforcement.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="dev-policy-rounding" className="block text-xs font-medium text-slate-700 mb-1">
                Rounding Mode
              </label>
              <select
                id="dev-policy-rounding"
                value={roundingMode}
                onChange={(e) => setRoundingMode(e.target.value as any)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                <option value="HALF_UP">Half Up (Standard Commercial)</option>
                <option value="HALF_EVEN">Half Even (Banker Rounding)</option>
              </select>
            </div>
            <div>
              <label htmlFor="dev-policy-behavior" className="block text-xs font-medium text-slate-700 mb-1">
                Default Tax Pricing Mode
              </label>
              <select
                id="dev-policy-behavior"
                value={defaultBehavior}
                onChange={(e) => setDefaultBehavior(e.target.value as any)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                <option value="EXCLUSIVE">Exclusive (+ Tax)</option>
                <option value="INCLUSIVE">Inclusive (Incl. Tax)</option>
              </select>
            </div>
          </div>

          <div className="space-y-2.5 text-sm text-slate-700">
            <label className="flex items-center gap-2.5">
              <input
                type="checkbox"
                checked={enforceStrictZeroFallback}
                onChange={(e) => setEnforceStrictZeroFallback(e.target.checked)}
                className="rounded border-slate-300"
              />
              Enforce strict zero-fallback errors on unconfigured jurisdictions
            </label>
            <label className="flex items-center gap-2.5">
              <input
                type="checkbox"
                checked={requireVerifiedTaxId}
                onChange={(e) => setRequireVerifiedTaxId(e.target.checked)}
                className="rounded border-slate-300"
              />
              Require Customer Tax / VAT ID before applying B2B reverse charge
            </label>
            <label className="flex items-center gap-2.5">
              <input
                type="checkbox"
                checked={autoApplyExemptions}
                onChange={(e) => setAutoApplyExemptions(e.target.checked)}
                className="rounded border-slate-300"
              />
              Automatically apply approved, unexpired tax exemption certificates
            </label>
            <label className="flex items-center gap-2.5">
              <input
                type="checkbox"
                checked={autoRecordWht}
                onChange={(e) => setAutoRecordWht(e.target.checked)}
                className="rounded border-slate-300"
              />
              Record Withholding Tax (WHT) liabilities into period reporting engine
            </label>
          </div>

          <button
            type="submit"
            disabled={submitting === 'save_policy'}
            className="rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white px-5 py-2.5 text-sm font-semibold transition-colors"
          >
            {submitting === 'save_policy' ? 'Updating Policy...' : 'Update Tax Policy'}
          </button>
        </form>
      )}

      {/* Tab 3: Tax Webhooks */}
      {activeTab === 'webhooks' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            noValidate
            onSubmit={handleSaveWebhook}
            className="bg-white rounded-xl border border-slate-200 p-6 space-y-4"
          >
            <div>
              <h2 className="text-base font-semibold text-slate-900">Tax Event Webhook Endpoint</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Subscribe backend ERP or accounting listeners to real-time Looma Tax lifecycle events.
              </p>
            </div>

            <div>
              <label htmlFor="dev-tax-wh-url" className="block text-xs font-medium text-slate-700 mb-1">
                Webhook Endpoint URL (HTTPS)
              </label>
              <input
                id="dev-tax-wh-url"
                value={whUrl}
                onChange={(e) => setWhUrl(e.target.value)}
                placeholder="https://erp.company.example/webhooks/looma-tax"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>

            <div>
              <label htmlFor="dev-tax-wh-secret" className="block text-xs font-medium text-slate-700 mb-1">
                Signing Secret Env Var Name (Optional)
              </label>
              <input
                id="dev-tax-wh-secret"
                value={whSecretEnvVar}
                onChange={(e) => setWhSecretEnvVar(e.target.value)}
                placeholder="LOOMA_TAX_WEBHOOK_SECRET"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>

            <div>
              <div className="text-xs font-medium text-slate-700 mb-2">Subscribed Events</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-700">
                {TAX_WEBHOOK_EVENTS.map((ev) => (
                  <label key={ev} className="flex items-center gap-2 font-mono">
                    <input
                      type="checkbox"
                      checked={whEvents.includes(ev)}
                      onChange={() =>
                        setWhEvents((prev) =>
                          prev.includes(ev) ? prev.filter((x) => x !== ev) : [...prev, ev]
                        )
                      }
                      className="rounded border-slate-300"
                    />
                    {ev}
                  </label>
                ))}
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting === 'save_tax_webhook'}
              className="w-full rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white py-2.5 text-sm font-semibold transition-colors"
            >
              {submitting === 'save_tax_webhook' ? 'Saving Webhook...' : 'Register Tax Webhook'}
            </button>
          </form>

          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-3">
            <h2 className="text-base font-semibold text-slate-900">
              Registered Tax Webhooks ({webhooks.length})
            </h2>
            {webhooks.length === 0 ? (
              <p className="text-sm text-slate-500">No tax webhook endpoints configured yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 text-xs">
                {webhooks.map((w) => (
                  <div key={w.id} className="py-3 space-y-1">
                    <div className="font-mono font-semibold text-slate-900 break-all">{w.url}</div>
                    <div className="text-slate-600 font-mono">{w.subscribedEvents.join(', ')}</div>
                    <div className="text-slate-500">
                      {w.secretEnvVarName ? `Signing Secret Env: ${w.secretEnvVarName}` : 'No custom secret env ref'} ·{' '}
                      {w.active ? 'ACTIVE' : 'INACTIVE'}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 4: 12 Modules & 3-Level Responsibilities */}
      {activeTab === 'architecture' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-3">
            <h2 className="text-base font-semibold text-slate-900">12 Core Tax Modules</h2>
            <div className="divide-y divide-slate-100 text-sm">
              {(architecture?.modules || []).map((m: any) => (
                <div key={m.id} className="py-2.5 flex items-center justify-between gap-3">
                  <span className="font-medium text-slate-900">
                    {String(m.id).padStart(2, '0')}. {m.name}
                  </span>
                  <span className="text-xs font-mono text-slate-600 shrink-0">{m.status}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">
              3-Level Responsibility Architecture
            </h2>
            <div className="divide-y divide-slate-100">
              {(architecture?.levels || []).map((lvl: any) => (
                <div key={lvl.level} className="py-3 first:pt-0 last:pb-0 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900">{lvl.title}</span>
                    <span className="text-xs font-mono text-slate-500">{lvl.route}</span>
                  </div>
                  <div className="text-xs font-medium text-blue-700">{lvl.role}</div>
                  <p className="text-xs text-slate-600">{lvl.items.join(' · ')}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
