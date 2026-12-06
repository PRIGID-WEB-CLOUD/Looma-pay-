// LOOMA PAY CONNECT — Real Provider Certification & Readiness Harness (Phase 8 & 9)
// Audits all 386 active African providers honestly without ever fabricating sandbox or production verification.

import {
  createConfiguredConnectorRegistry,
  getConnectorDiscoverySummary,
  getConnectorEnvPrefix,
  type EnvRecord,
} from './connectorRegistry.ts';
import {
  classifyProviderTruthStatus,
  CONNECT_PRIORITY_WAVES,
  executeProviderCallWithPolicy,
  type ProviderTruthStatus,
} from './providerStatusModel.ts';

export interface ProviderCertificationEntry {
  providerId: string;
  category: 'mobile_money' | 'bank';
  protocol: string;
  envPrefix: string;
  wave: 'wave1' | 'wave2' | 'wave3' | 'other';
  truth: ProviderTruthStatus;
  requiredEnvKeys: string[];
}

export interface ConnectCertificationReport {
  generatedAt: string;
  totals: {
    totalProviders: number;
    mobileMoneyProviders: number;
    bankProviders: number;
    nativeAdapters: number;
    regionalSwitchAdapters: number;
    genericFallbacks: number;
    configuredInRuntime: number;
    sandboxVerified: number;
    liveVerified: number;
  };
  waves: {
    wave1: ProviderCertificationEntry[];
    wave2: ProviderCertificationEntry[];
    wave3: ProviderCertificationEntry[];
  };
}

function classifyWave(providerId: string): 'wave1' | 'wave2' | 'wave3' | 'other' {
  if ((CONNECT_PRIORITY_WAVES.wave1 as readonly string[]).includes(providerId)) return 'wave1';
  if ((CONNECT_PRIORITY_WAVES.wave2 as readonly string[]).includes(providerId)) return 'wave2';
  if ((CONNECT_PRIORITY_WAVES.wave3 as readonly string[]).includes(providerId)) return 'wave3';
  return 'other';
}

export function generateConnectCertificationReport(
  env: EnvRecord = typeof process !== 'undefined' ? process.env : {}
): ConnectCertificationReport {
  const summary = getConnectorDiscoverySummary(env);
  const allEntries: ProviderCertificationEntry[] = [];

  for (const adapter of summary.availableAdapters) {
    const truth = classifyProviderTruthStatus({
      providerId: adapter.providerId,
      protocol: adapter.protocol,
      configuredInRuntime: adapter.configured,
    });
    allEntries.push({
      providerId: adapter.providerId,
      category: 'mobile_money',
      protocol: adapter.protocol,
      envPrefix: adapter.envPrefix,
      wave: classifyWave(adapter.providerId),
      truth,
      requiredEnvKeys: adapter.credentialFields.requiredForCollect.map(
        (f) => `${getConnectorEnvPrefix(adapter.providerId)}_${f.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase()}`
      ),
    });
  }

  for (const bank of summary.availableBankAdapters) {
    const truth = classifyProviderTruthStatus({
      providerId: bank.providerId,
      protocol: bank.protocol,
      configuredInRuntime: bank.configured,
    });
    allEntries.push({
      providerId: bank.providerId,
      category: 'bank',
      protocol: bank.protocol,
      envPrefix: bank.envPrefix,
      wave: classifyWave(bank.providerId),
      truth,
      requiredEnvKeys: bank.credentialFields.requiredForCollect.map(
        (f) => `${getConnectorEnvPrefix(bank.providerId)}_${f.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase()}`
      ),
    });
  }

  return {
    generatedAt: new Date().toISOString(),
    totals: {
      totalProviders: allEntries.length,
      mobileMoneyProviders: summary.availableAdapters.length,
      bankProviders: summary.availableBankAdapters.length,
      nativeAdapters: allEntries.filter((e) => e.truth.adapter_status === 'NATIVE_ADAPTER').length,
      regionalSwitchAdapters: allEntries.filter(
        (e) => e.truth.adapter_status === 'REGIONAL_SWITCH_ADAPTER'
      ).length,
      genericFallbacks: allEntries.filter((e) => e.truth.adapter_status === 'GENERIC_FALLBACK').length,
      configuredInRuntime: allEntries.filter((e) => e.truth.execution_enabled).length,
      sandboxVerified: allEntries.filter((e) => e.truth.sandbox_status === 'SANDBOX_VERIFIED').length,
      liveVerified: allEntries.filter((e) => e.truth.production_status === 'LIVE_VERIFIED').length,
    },
    waves: {
      wave1: allEntries.filter((e) => e.wave === 'wave1'),
      wave2: allEntries.filter((e) => e.wave === 'wave2'),
      wave3: allEntries.filter((e) => e.wave === 'wave3'),
    },
  };
}

/**
 * Executes a real external sandbox probe against a configured connector using its real credentials.
 * Fails honestly with BLOCKED_BY_PROVIDER if credentials are not configured — never fabricates results.
 */
export async function probeConfiguredProviderSandbox(params: {
  providerId: string;
  env?: EnvRecord;
  fetch?: typeof globalThis.fetch;
}): Promise<{
  providerId: string;
  status: 'SANDBOX_PROBE_PASSED' | 'SANDBOX_PROBE_FAILED' | 'BLOCKED_BY_PROVIDER';
  checkedAt: string;
  latencyMs?: number;
  evidence?: unknown;
  error?: string;
}> {
  const checkedAt = new Date().toISOString();
  const registry = createConfiguredConnectorRegistry(params.env ?? process.env, {
    fetch: params.fetch,
  });
  if (!registry.has(params.providerId)) {
    return {
      providerId: params.providerId,
      status: 'BLOCKED_BY_PROVIDER',
      checkedAt,
      error: `Credentials not configured for '${params.providerId}'. Expected env prefix ${getConnectorEnvPrefix(params.providerId)}_*.`,
    };
  }

  const connector = registry.get(params.providerId)!;
  const started = Date.now();
  try {
    const result = await executeProviderCallWithPolicy({
      providerId: params.providerId,
      timeoutMs: 12_000,
      maxRetries: 1,
      operation: async () => {
        if (typeof connector.getBalance === 'function') {
          return await connector.getBalance();
        }
        throw new Error(`Provider '${params.providerId}' does not expose a non-mutating getBalance probe.`);
      },
    });
    return {
      providerId: params.providerId,
      status: 'SANDBOX_PROBE_PASSED',
      checkedAt,
      latencyMs: Date.now() - started,
      evidence: result,
    };
  } catch (err: any) {
    return {
      providerId: params.providerId,
      status: 'SANDBOX_PROBE_FAILED',
      checkedAt,
      latencyMs: Date.now() - started,
      error: err?.message || 'Provider sandbox probe failed.',
    };
  }
}
