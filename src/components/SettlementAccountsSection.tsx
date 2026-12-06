import React, { useEffect, useMemo, useState } from 'react';
import { Lock } from 'lucide-react';
import { apiFetch, readApiJson } from '../utils/api';
import type { PlatformSnapshot } from '../types';

interface SettlementAccountsSectionProps {
  snapshot: PlatformSnapshot;
  refreshSignal: number;
  onNotice: (next: { type: 'ok' | 'err'; text: string } | null) => void;
}

const REGION_GROUPS = ['AFRICA', 'AMERICA', 'EUROPE'] as const;
const SAFEGUARDING_MODELS = ['LOCAL_PSP_POOL', 'FBO_TRUST', 'FCA_EU_SAFEGUARDING'] as const;
const RAIL_TYPES = [
  'LOCAL_INSTANT',
  'ACH',
  'FEDWIRE',
  'SEPA',
  'FASTER_PAYMENTS',
  'SWIFT',
] as const;
const SCHEDULES = ['T+0', 'T+1', 'T+2', 'WEEKLY'] as const;

function parseNonNegativeMajorToMinorString(raw: string): string | null {
  const cleaned = raw.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const [whole, frac = ''] = cleaned.split('.');
  const minor = BigInt(whole) * 100n + BigInt(frac.padEnd(2, '0'));
  if (minor < 0n) return null;
  return minor.toString();
}

export function SettlementAccountsSection({
  snapshot,
  refreshSignal,
  onNotice,
}: SettlementAccountsSectionProps) {
  const isAdminUser =
    snapshot.activePermissions.canAccessAdmin && snapshot.user.adminRole !== 'NONE';

  const [submittingAction, setSubmittingAction] = useState<string | null>(null);
  const [status, setStatus] = useState<any | null>(null);
  const [markets, setMarkets] = useState<any[]>([]);
  const [coverage, setCoverage] = useState<any[]>([]);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [routes, setRoutes] = useState<any[]>([]);
  const [parityRows, setParityRows] = useState<any[]>([]);

  // Register Pool Form
  const [poolCode, setPoolCode] = useState('');
  const [poolName, setPoolName] = useState('');
  const [poolRegion, setPoolRegion] = useState<(typeof REGION_GROUPS)[number]>('AFRICA');
  const [poolCurrency, setPoolCurrency] = useState('GHS');
  const [poolModel, setPoolModel] = useState<(typeof SAFEGUARDING_MODELS)[number]>('LOCAL_PSP_POOL');
  const [poolRailType, setPoolRailType] = useState<(typeof RAIL_TYPES)[number]>('LOCAL_INSTANT');
  const [partnerBankName, setPartnerBankName] = useState('');
  const [accountIdentifier, setAccountIdentifier] = useState('');
  const [routingOrIban, setRoutingOrIban] = useState('');

  // Balance Statement Snapshot Inputs per account
  const [balanceInputs, setBalanceInputs] = useState<
    Record<string, { amountMajor: string; reference: string }>
  >({});

  // Country-to-Pool Routing Form
  const [routeCountry, setRouteCountry] = useState('GH');
  const [routeCurrency, setRouteCurrency] = useState('GHS');
  const [routePoolId, setRoutePoolId] = useState('');
  const [routeRailName, setRouteRailName] = useState('');
  const [routeSchedule, setRouteSchedule] = useState<(typeof SCHEDULES)[number]>('T+0');

  // Route Resolver Verifier
  const [checkCountry, setCheckCountry] = useState('GH');
  const [checkCurrency, setCheckCurrency] = useState('GHS');
  const [resolvedCheck, setResolvedCheck] = useState<any | null>(null);
  const [resolveCheckError, setResolveCheckError] = useState<string | null>(null);

  // Market Filter
  const [regionFilter, setRegionFilter] = useState<'ALL' | 'AFRICA' | 'AMERICA' | 'EUROPE'>('ALL');
  const [marketSearch, setMarketSearch] = useState('');

  const supportedCurrencies = useMemo<string[]>(() => {
    const base = status?.supportedSettlementCurrencies;
    if (Array.isArray(base) && base.length > 0) return base;
    return ['GHS', 'USD', 'EUR', 'GBP', 'NGN', 'KES'];
  }, [status]);

  const activePools = useMemo(
    () => accounts.filter((a) => a.status === 'ACTIVE'),
    [accounts]
  );

  const filteredCoverage = useMemo(() => {
    const q = marketSearch.trim().toLowerCase();
    return coverage.filter((c) => {
      if (regionFilter !== 'ALL' && c.regionGroup !== regionFilter) return false;
      if (
        q &&
        !c.countryName.toLowerCase().includes(q) &&
        !c.countryCode.toLowerCase().includes(q) &&
        !c.defaultCurrency.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [coverage, regionFilter, marketSearch]);

  async function loadSettlementData() {
    if (!isAdminUser) return;
    const errors: string[] = [];
    const fetchJson = async (url: string, apply: (data: any) => void) => {
      const res = await apiFetch(url);
      const data = await readApiJson(res);
      if (!res.ok) {
        errors.push(data?.error || `Request to ${url} failed.`);
        return;
      }
      apply(data);
    };

    await Promise.all([
      fetchJson('/v1/settlement-accounts/status', (d) => setStatus(d)),
      fetchJson('/v1/settlement-accounts/markets', (d) => {
        setMarkets(d.markets || []);
        setCoverage(d.coverage || []);
      }),
      fetchJson('/v1/settlement-accounts', (d) => {
        const list = d.accounts || [];
        setAccounts(list);
        setRoutes(d.routes || []);
        const firstActive = list.find((a: any) => a.status === 'ACTIVE');
        if (firstActive && !routePoolId) {
          setRoutePoolId(firstActive.id);
        }
      }),
      fetchJson('/v1/settlement-accounts/parity', (d) => setParityRows(d.rows || [])),
    ]);

    if (errors.length > 0) {
      onNotice({ type: 'err', text: errors[0] });
    }
  }

  useEffect(() => {
    void loadSettlementData();
  }, [snapshot.user.id, isAdminUser, refreshSignal]);

  if (!isAdminUser) {
    return (
      <div className="p-6 sm:p-8 bg-white rounded-2xl border border-slate-200 max-w-2xl space-y-4">
        <div className="flex items-center gap-2.5 text-slate-700">
          <Lock className="w-5 h-5 text-blue-600 shrink-0" />
          <span className="text-sm font-semibold">Administrator Access Required</span>
        </div>
        <h2 className="text-xl font-bold text-slate-900">Sign in with an Admin Officer Profile</h2>
        <p className="text-sm text-slate-600 leading-relaxed">
          {snapshot.user.fullName} does not have administrative permissions to manage safeguarded settlement accounts and country routing.
        </p>
      </div>
    );
  }

  async function runAction(key: string, fn: () => Promise<void>) {
    if (submittingAction) return;
    setSubmittingAction(key);
    try {
      await fn();
    } catch (err: any) {
      onNotice({ type: 'err', text: err?.message || 'Settlement account operation failed.' });
    } finally {
      setSubmittingAction(null);
    }
  }

  async function handleRegisterPool(e: React.FormEvent) {
    e.preventDefault();
    onNotice(null);
    if (!poolCode.trim() || !poolName.trim() || !partnerBankName.trim() || accountIdentifier.trim().length < 4) {
      onNotice({
        type: 'err',
        text: 'Enter pool code, pool name, partner bank name, and account number/IBAN (min 4 chars).',
      });
      return;
    }
    await runAction('register_pool', async () => {
      const res = await apiFetch('/v1/settlement-accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          poolCode: poolCode.trim(),
          poolName: poolName.trim(),
          regionGroup: poolRegion,
          currency: poolCurrency,
          safeguardingModel: poolModel,
          railType: poolRailType,
          partnerBankName: partnerBankName.trim(),
          accountIdentifier: accountIdentifier.trim(),
          routingOrIban: routingOrIban.trim() || undefined,
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) {
        onNotice({ type: 'err', text: data?.error || 'Unable to register settlement pool.' });
        return;
      }
      setPoolCode('');
      setPoolName('');
      setPartnerBankName('');
      setAccountIdentifier('');
      setRoutingOrIban('');
      setRoutePoolId((prev) => prev || data.account.id);
      onNotice({
        type: 'ok',
        text: `Safeguarded pool ${data.account.poolCode} (${data.account.currency}) registered with ${data.account.partnerBankName}.`,
      });
      await loadSettlementData();
    });
  }

  async function handleUpdatePoolStatus(accountId: string, nextStatus: 'ACTIVE' | 'PAUSED' | 'CLOSED') {
    onNotice(null);
    await runAction(`pool_status_${accountId}_${nextStatus}`, async () => {
      const res = await apiFetch(`/v1/settlement-accounts/${encodeURIComponent(accountId)}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await readApiJson(res);
      if (!res.ok) {
        onNotice({ type: 'err', text: data?.error || 'Unable to update pool status.' });
        return;
      }
      onNotice({ type: 'ok', text: `Pool ${data.account.poolCode} is now ${data.account.status}.` });
      await loadSettlementData();
    });
  }

  async function handleRecordBalance(accountId: string) {
    onNotice(null);
    const draft = balanceInputs[accountId] || { amountMajor: '', reference: '' };
    const minor = parseNonNegativeMajorToMinorString(draft.amountMajor);
    if (!minor || !draft.reference.trim()) {
      onNotice({
        type: 'err',
        text: 'Enter a valid non-negative bank balance (e.g. 5000.00) and statement reference.',
      });
      return;
    }
    await runAction(`record_bal_${accountId}`, async () => {
      const res = await apiFetch(`/v1/settlement-accounts/${encodeURIComponent(accountId)}/balance`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reportedBankBalanceMinor: minor,
          statementReference: draft.reference.trim(),
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) {
        onNotice({ type: 'err', text: data?.error || 'Unable to record bank balance snapshot.' });
        return;
      }
      setBalanceInputs((prev) => ({ ...prev, [accountId]: { amountMajor: '', reference: '' } }));
      onNotice({
        type: 'ok',
        text: `Recorded bank statement ${data.account.bankStatementReference}: ${data.account.formattedReportedBankBalance}.`,
      });
      await loadSettlementData();
    });
  }

  async function handleSyncPartnerBalance(accountId: string) {
    onNotice(null);
    await runAction(`sync_bal_${accountId}`, async () => {
      const res = await apiFetch(
        `/v1/settlement-accounts/${encodeURIComponent(accountId)}/sync-balance`,
        { method: 'POST' }
      );
      const data = await readApiJson(res);
      if (!res.ok) {
        onNotice({ type: 'err', text: data?.error || 'Partner bank sync failed.' });
        return;
      }
      onNotice({
        type: 'ok',
        text: `Synced live balance for ${data.account.poolCode}: ${data.account.formattedReportedBankBalance}.`,
      });
      await loadSettlementData();
    });
  }

  async function handleAssignRoute(e: React.FormEvent) {
    e.preventDefault();
    onNotice(null);
    if (!routePoolId || !routeRailName.trim()) {
      onNotice({ type: 'err', text: 'Select an active settlement pool and enter the clearing rail name.' });
      return;
    }
    await runAction('assign_route', async () => {
      const res = await apiFetch('/v1/settlement-accounts/routes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          countryCode: routeCountry,
          currency: routeCurrency,
          settlementAccountId: routePoolId,
          railName: routeRailName.trim(),
          settlementSchedule: routeSchedule,
          active: true,
        }),
      });
      const data = await readApiJson(res);
      if (!res.ok) {
        onNotice({ type: 'err', text: data?.error || 'Unable to save settlement route.' });
        return;
      }
      setRouteRailName('');
      onNotice({
        type: 'ok',
        text: `Configured ${data.route.countryName} (${data.route.currency}) via ${data.route.railName} (${data.route.settlementSchedule}).`,
      });
      await loadSettlementData();
    });
  }

  async function handleResolveCheck(e: React.FormEvent) {
    e.preventDefault();
    setResolveCheckError(null);
    setResolvedCheck(null);
    await runAction('resolve_route_check', async () => {
      const res = await apiFetch(
        `/v1/settlement-accounts/routes/resolve?countryCode=${encodeURIComponent(checkCountry)}&currency=${encodeURIComponent(checkCurrency)}`
      );
      const data = await readApiJson(res);
      if (!res.ok) {
        setResolveCheckError(data?.error || 'No settlement route configured.');
        return;
      }
      setResolvedCheck(data);
    });
  }

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="text-xs font-medium text-slate-500">Active Settlement Pools</div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {status?.activeSettlementPools ?? activePools.length}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">
            {status?.totalSettlementPools ?? accounts.length} registered
          </div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="text-xs font-medium text-slate-500">Markets Routed</div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {status?.configuredCountriesCount ?? 0} / {status?.totalMarkets ?? markets.length}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">54 Africa + America + Europe</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="text-xs font-medium text-slate-500">Active Pools by Region</div>
          <div className="text-sm font-semibold text-slate-900 mt-2 tabular-nums">
            AF {status?.poolsByRegion?.AFRICA ?? 0} · US {status?.poolsByRegion?.AMERICA ?? 0} · EU{' '}
            {status?.poolsByRegion?.EUROPE ?? 0}
          </div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="text-xs font-medium text-slate-500">Bank Balance Adapter</div>
          <div className="text-sm font-bold text-slate-900 mt-2">
            {status?.externalAdapterConfigured
              ? `Live (${status.externalPartnerCode})`
              : 'Statement Reconciliation'}
          </div>
        </div>
      </div>

      {/* Register Pool + Country Routing */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form
          noValidate
          onSubmit={handleRegisterPool}
          className="bg-white rounded-xl border border-slate-200 p-6 space-y-4"
        >
          <div>
            <h2 className="text-base font-semibold text-slate-900">Register Safeguarded Settlement Pool</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Connect a real FBO, EU/UK safeguarding, or local PSP clearing account. Account numbers are masked at rest.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="pool-code" className="block text-xs font-medium text-slate-700 mb-1">
                Pool Code
              </label>
              <input
                id="pool-code"
                required
                value={poolCode}
                onChange={(e) => setPoolCode(e.target.value)}
                placeholder="POOL_AFR_GHS"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label htmlFor="pool-name" className="block text-xs font-medium text-slate-700 mb-1">
                Pool Name
              </label>
              <input
                id="pool-name"
                required
                value={poolName}
                onChange={(e) => setPoolName(e.target.value)}
                placeholder="Ghana Safeguarded Pool"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="pool-region" className="block text-xs font-medium text-slate-700 mb-1">
                Region
              </label>
              <select
                id="pool-region"
                value={poolRegion}
                onChange={(e) => setPoolRegion(e.target.value as any)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                {REGION_GROUPS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="pool-currency" className="block text-xs font-medium text-slate-700 mb-1">
                Currency
              </label>
              <select
                id="pool-currency"
                value={poolCurrency}
                onChange={(e) => setPoolCurrency(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                {supportedCurrencies.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="pool-model" className="block text-xs font-medium text-slate-700 mb-1">
                Safeguarding Model
              </label>
              <select
                id="pool-model"
                value={poolModel}
                onChange={(e) => setPoolModel(e.target.value as any)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                {SAFEGUARDING_MODELS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="pool-rail" className="block text-xs font-medium text-slate-700 mb-1">
                Rail Type
              </label>
              <select
                id="pool-rail"
                value={poolRailType}
                onChange={(e) => setPoolRailType(e.target.value as any)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                {RAIL_TYPES.map((rt) => (
                  <option key={rt} value={rt}>
                    {rt}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="pool-bank" className="block text-xs font-medium text-slate-700 mb-1">
              Partner Bank / Custodian
            </label>
            <input
              id="pool-bank"
              required
              value={partnerBankName}
              onChange={(e) => setPartnerBankName(e.target.value)}
              placeholder="Ecobank Ghana / Cross River Bank"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="pool-acct" className="block text-xs font-medium text-slate-700 mb-1">
                Account Number / IBAN
              </label>
              <input
                id="pool-acct"
                required
                value={accountIdentifier}
                onChange={(e) => setAccountIdentifier(e.target.value)}
                placeholder="004192837465"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label htmlFor="pool-routing" className="block text-xs font-medium text-slate-700 mb-1">
                Routing / BIC (Optional)
              </label>
              <input
                id="pool-routing"
                value={routingOrIban}
                onChange={(e) => setRoutingOrIban(e.target.value)}
                placeholder="ECOCGHAC"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submittingAction === 'register_pool'}
            className="w-full rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white py-2.5 text-sm font-semibold transition-colors"
          >
            {submittingAction === 'register_pool' ? 'Registering Pool...' : 'Register Settlement Pool'}
          </button>
        </form>

        {/* Country Routing + Zero-Fallback Resolver */}
        <div className="space-y-6">
          <form
            noValidate
            onSubmit={handleAssignRoute}
            className="bg-white rounded-xl border border-slate-200 p-6 space-y-4"
          >
            <div>
              <h2 className="text-base font-semibold text-slate-900">Assign Country Settlement Route</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Bind any of the 54 African countries, America (US), or Europe (EU/GB) to an active currency pool.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label htmlFor="route-country" className="block text-xs font-medium text-slate-700 mb-1">
                  Market Country
                </label>
                <select
                  id="route-country"
                  value={routeCountry}
                  onChange={(e) => {
                    const code = e.target.value;
                    setRouteCountry(code);
                    const m = markets.find((x) => x.countryCode === code);
                    if (m?.defaultCurrency) setRouteCurrency(m.defaultCurrency);
                  }}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  {markets.map((m) => (
                    <option key={m.countryCode} value={m.countryCode}>
                      [{m.regionGroup}] {m.countryName} ({m.countryCode}) · {m.defaultCurrency}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="route-currency" className="block text-xs font-medium text-slate-700 mb-1">
                  Currency
                </label>
                <select
                  id="route-currency"
                  value={routeCurrency}
                  onChange={(e) => setRouteCurrency(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  {supportedCurrencies.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="route-pool" className="block text-xs font-medium text-slate-700 mb-1">
                Active Settlement Pool
              </label>
              <select
                id="route-pool"
                value={routePoolId}
                onChange={(e) => {
                  setRoutePoolId(e.target.value);
                  const chosen = activePools.find((p) => p.id === e.target.value);
                  if (chosen) setRouteCurrency(chosen.currency);
                }}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                <option value="">Select active settlement pool...</option>
                {activePools.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.poolCode} ({p.currency}) — {p.partnerBankName}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label htmlFor="route-rail-name" className="block text-xs font-medium text-slate-700 mb-1">
                  Local Clearing Rail
                </label>
                <input
                  id="route-rail-name"
                  required
                  value={routeRailName}
                  onChange={(e) => setRouteRailName(e.target.value)}
                  placeholder="GhIPSS Instant Pay / ACH / SEPA"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="route-schedule" className="block text-xs font-medium text-slate-700 mb-1">
                  Schedule
                </label>
                <select
                  id="route-schedule"
                  value={routeSchedule}
                  onChange={(e) => setRouteSchedule(e.target.value as any)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  {SCHEDULES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={submittingAction === 'assign_route'}
              className="w-full rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white py-2.5 text-sm font-semibold transition-colors"
            >
              {submittingAction === 'assign_route' ? 'Saving Route...' : 'Save Country Route'}
            </button>
          </form>

          {/* Route Resolution Verifier */}
          <form
            noValidate
            onSubmit={handleResolveCheck}
            className="bg-white rounded-xl border border-slate-200 p-5 space-y-3"
          >
            <h3 className="text-sm font-semibold text-slate-900">Verify Settlement Route Resolution</h3>
            <div className="flex flex-wrap gap-2">
              <select
                aria-label="Verify country code"
                value={checkCountry}
                onChange={(e) => {
                  setCheckCountry(e.target.value);
                  const m = markets.find((x) => x.countryCode === e.target.value);
                  if (m?.defaultCurrency) setCheckCurrency(m.defaultCurrency);
                }}
                className="flex-1 min-w-[160px] rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
              >
                {markets.map((m) => (
                  <option key={m.countryCode} value={m.countryCode}>
                    {m.countryName} ({m.countryCode})
                  </option>
                ))}
              </select>
              <select
                aria-label="Verify currency"
                value={checkCurrency}
                onChange={(e) => setCheckCurrency(e.target.value)}
                className="w-24 rounded-lg border border-slate-300 px-2.5 py-2 text-xs bg-white"
              >
                {supportedCurrencies.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={submittingAction === 'resolve_route_check'}
                className="rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-800 whitespace-nowrap"
              >
                Resolve Route
              </button>
            </div>
            {resolveCheckError && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900">
                {resolveCheckError}
              </div>
            )}
            {resolvedCheck && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
                Routed to <span className="font-mono font-semibold">{resolvedCheck.settlementAccount.poolCode}</span> (
                {resolvedCheck.settlementAccount.partnerBankName}) via {resolvedCheck.route.railName} ({resolvedCheck.route.settlementSchedule}).
              </div>
            )}
          </form>
        </div>
      </div>

      {/* Registered Pools + Statement Reconciliation */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
        <h2 className="text-base font-semibold text-slate-900">
          Safeguarded Settlement Pools ({accounts.length})
        </h2>
        {accounts.length === 0 ? (
          <p className="text-sm text-slate-500">
            No safeguarded pools registered yet. Register your regional settlement pools above.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {accounts.map((acc) => {
              const draft = balanceInputs[acc.id] || { amountMajor: '', reference: '' };
              return (
                <div key={acc.id} className="py-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-semibold text-slate-900">{acc.poolCode}</span>
                        <span className="text-sm font-medium text-slate-800">{acc.poolName}</span>
                        <span
                          className={`text-xs font-semibold ${
                            acc.status === 'ACTIVE'
                              ? 'text-emerald-700'
                              : acc.status === 'PAUSED'
                              ? 'text-amber-700'
                              : 'text-slate-500'
                          }`}
                        >
                          {acc.status}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 mt-1">
                        {acc.regionGroup} · {acc.currency} · {acc.safeguardingModel} · {acc.railType} ·{' '}
                        {acc.partnerBankName} ({acc.accountIdentifierMasked})
                      </div>
                      <div className="text-xs text-slate-600 mt-1 font-mono tabular-nums">
                        Reported Bank Balance:{' '}
                        {acc.formattedReportedBankBalance
                          ? `${acc.formattedReportedBankBalance} (Ref: ${acc.bankStatementReference})`
                          : 'Unreported'}
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {acc.status !== 'CLOSED' && (
                        <button
                          type="button"
                          disabled={submittingAction === `pool_status_${acc.id}_TOGGLE`}
                          onClick={() =>
                            void handleUpdatePoolStatus(acc.id, acc.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE')
                          }
                          className="rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700"
                        >
                          {acc.status === 'ACTIVE' ? 'Pause' : 'Activate'}
                        </button>
                      )}
                      {acc.status !== 'CLOSED' && (
                        <button
                          type="button"
                          onClick={() => void handleUpdatePoolStatus(acc.id, 'CLOSED')}
                          className="rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-medium text-rose-700"
                        >
                          Close
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={submittingAction === `sync_bal_${acc.id}`}
                        onClick={() => void handleSyncPartnerBalance(acc.id)}
                        className="rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-medium text-blue-700"
                      >
                        Sync Partner Balance
                      </button>
                    </div>
                  </div>

                  {acc.status !== 'CLOSED' && (
                    <div className="flex flex-wrap items-center gap-2 bg-slate-50 rounded-lg p-2.5 border border-slate-200">
                      <input
                        aria-label={`Bank balance for ${acc.poolCode}`}
                        value={draft.amountMajor}
                        onChange={(e) =>
                          setBalanceInputs((prev) => ({
                            ...prev,
                            [acc.id]: { ...draft, amountMajor: e.target.value },
                          }))
                        }
                        placeholder={`Balance (${acc.currency}, e.g. 5000.00)`}
                        className="w-48 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono"
                      />
                      <input
                        aria-label={`Statement reference for ${acc.poolCode}`}
                        value={draft.reference}
                        onChange={(e) =>
                          setBalanceInputs((prev) => ({
                            ...prev,
                            [acc.id]: { ...draft, reference: e.target.value },
                          }))
                        }
                        placeholder="Statement Ref (e.g. STMT-2026-12)"
                        className="flex-1 min-w-[180px] rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono"
                      />
                      <button
                        type="button"
                        disabled={submittingAction === `record_bal_${acc.id}`}
                        onClick={() => void handleRecordBalance(acc.id)}
                        className="rounded-md bg-slate-900 hover:bg-slate-800 text-white px-3 py-1.5 text-xs font-semibold whitespace-nowrap"
                      >
                        Record Bank Balance
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 1-to-1 Safeguarding Parity */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-3">
        <h2 className="text-base font-semibold text-slate-900">1-to-1 Safeguarding Parity vs. Ledger</h2>
        {parityRows.length === 0 ? (
          <p className="text-sm text-slate-500">No currency pools or customer balances recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs font-medium text-slate-500">
                  <th className="py-2.5 pr-3">Currency</th>
                  <th className="py-2.5 px-3">Pools</th>
                  <th className="py-2.5 px-3 text-right">Reported Bank Balance</th>
                  <th className="py-2.5 px-3 text-right">Ledger Liability + Payable</th>
                  <th className="py-2.5 px-3 text-right">Delta</th>
                  <th className="py-2.5 pl-3">Parity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {parityRows.map((row) => (
                  <tr key={row.currency}>
                    <td className="py-2.5 pr-3 font-semibold text-slate-900">{row.currency}</td>
                    <td className="py-2.5 px-3 text-xs text-slate-600">{row.poolCount}</td>
                    <td className="py-2.5 px-3 text-right font-mono">
                      {row.formattedReportedBankBalance || 'Unreported'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono">
                      {row.formattedLedgerLiabilityPlusPayable}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono">{row.formattedDelta || '—'}</td>
                    <td className="py-2.5 pl-3 text-xs font-semibold">
                      <span
                        className={
                          row.parityStatus === 'MATCHED' || row.parityStatus === 'SURPLUS'
                            ? 'text-emerald-700'
                            : row.parityStatus === 'DEFICIT'
                            ? 'text-rose-700'
                            : 'text-amber-700'
                        }
                      >
                        {row.parityStatus}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 56-Market Global Coverage Directory */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Global Settlement Market Coverage ({routes.filter((r) => r.active).length} active routes / {markets.length} markets)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              54 African countries plus America (US) and Europe (EU/GB).
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              aria-label="Filter markets by region"
              value={regionFilter}
              onChange={(e) => setRegionFilter(e.target.value as any)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs bg-white"
            >
              <option value="ALL">All Regions ({coverage.length})</option>
              <option value="AFRICA">Africa</option>
              <option value="AMERICA">America</option>
              <option value="EUROPE">Europe</option>
            </select>
            <input
              aria-label="Search market country"
              value={marketSearch}
              onChange={(e) => setMarketSearch(e.target.value)}
              placeholder="Search country or currency..."
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-left text-slate-500 font-medium">
                <th className="py-2 pr-3">Code</th>
                <th className="py-2 px-3">Country / Market</th>
                <th className="py-2 px-3">Region</th>
                <th className="py-2 px-3">Default Ccy</th>
                <th className="py-2 px-3">Routing Status</th>
                <th className="py-2 pl-3">Routed Pool & Rail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredCoverage.map((m) => (
                <tr key={m.countryCode}>
                  <td className="py-2 pr-3 font-mono font-semibold text-slate-900">{m.countryCode}</td>
                  <td className="py-2 px-3 text-slate-800">{m.countryName}</td>
                  <td className="py-2 px-3 text-slate-600">{m.regionGroup}</td>
                  <td className="py-2 px-3 font-mono text-slate-700">{m.defaultCurrency}</td>
                  <td className="py-2 px-3 font-semibold">
                    <span className={m.configured ? 'text-emerald-700' : 'text-slate-400'}>
                      {m.configured ? 'Configured' : 'Unconfigured'}
                    </span>
                  </td>
                  <td className="py-2 pl-3 text-slate-600">
                    {m.routes.length > 0
                      ? m.routes
                          .map((r: any) => `${r.poolCode || r.settlementAccountId} · ${r.railName} (${r.settlementSchedule})`)
                          .join(', ')
                      : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
