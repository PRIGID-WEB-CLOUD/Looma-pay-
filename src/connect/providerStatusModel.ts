// LOOMA PAY CONNECT — Explicit 5-Field Provider Truthfulness Model, Timeout/Retry & Health Telemetry
// Enforces Section 16 & Section 23:
// - Never labels generic fallback adapters (`standard-bank-eft`, `standard-momo`) as native integrations.
// - Never fabricates sandbox or production verification status.
// - Tracks real adapter execution health, latency, and circuit-breaker state.

export type DirectoryStatus = 'VERIFIED' | 'INACTIVE';
export type AdapterStatus =
  | 'NATIVE_ADAPTER'
  | 'REGIONAL_SWITCH_ADAPTER'
  | 'GENERIC_FALLBACK'
  | 'DIRECTORY_ONLY';
export type VerificationTierStatus =
  | 'UNVERIFIED'
  | 'SANDBOX_VERIFIED'
  | 'LIVE_VERIFIED'
  | 'BLOCKED_BY_PROVIDER';

export interface ProviderTruthStatus {
  directory_status: DirectoryStatus;
  adapter_status: AdapterStatus;
  sandbox_status: VerificationTierStatus;
  production_status: VerificationTierStatus;
  execution_enabled: boolean;
  requires_external_credentials: boolean;
  missing_capabilities?: string[];
}

const GENERIC_FALLBACK_PROTOCOLS = new Set(['standard-bank-eft', 'standard-momo']);
const REGIONAL_SWITCH_PROTOCOLS = new Set([
  'nibss-nip',
  'ghipss-gip',
  'pesalink-ipsl',
  'payshap-bankserv',
  'ipn-egypt',
  'gim-uemoa',
  'gimac-cemac',
]);

// Adapters that require RSA encryption/signing or mTLS before sandbox/live execution can succeed
const ADAPTERS_WITH_CRYPTO_OR_MTLS_REQUIREMENTS: Record<string, string[]> = {
  'vodacom-mpesa': ['RSA_PUBLIC_KEY_SESSION_ENCRYPTION'],
  'airtel-money': ['RSA_PIN_ENCRYPTION'],
  'telebirr': ['RSA_SHA256_SIGNATURE_AND_PUBLIC_KEY'],
  'palmpay': ['RSA_SHA256_REQUEST_SIGNING'],
  'equity-jenga-api': ['RSA_SHA256_SIGNATURE'],
  'nibss-nip': ['NIBSS_MTLS_CLIENT_CERTIFICATE', 'PGP_PAYLOAD_ENCRYPTION'],
  'ghipss-gip': ['GHIPSS_MTLS_CLIENT_CERTIFICATE'],
  'pesalink-ipsl': ['IPSL_MTLS_CLIENT_CERTIFICATE'],
  'payshap-bankserv': ['BANKSERVAFRICA_MTLS_AND_ISO20022_SIGNING'],
  'gim-uemoa': ['GIM_UEMOA_MTLS_CERTIFICATE'],
  'gimac-cemac': ['GIMAC_MTLS_CERTIFICATE'],
  'ipn-egypt': ['CBE_INSTAPAY_MTLS_CERTIFICATE'],
};

/**
 * Classifies a provider's honest 5-field status without inflating fallback adapters
 * or fabricating sandbox/production certification.
 */
export function classifyProviderTruthStatus(params: {
  protocol: string | null | undefined;
  configuredInRuntime: boolean;
  isInactive?: boolean;
  certifiedSandboxIds?: ReadonlySet<string>;
  certifiedLiveIds?: ReadonlySet<string>;
  providerId: string;
}): ProviderTruthStatus {
  const protocol = (params.protocol || '').trim().toLowerCase();
  const directory_status: DirectoryStatus = params.isInactive ? 'INACTIVE' : 'VERIFIED';

  let adapter_status: AdapterStatus;
  if (!protocol) {
    adapter_status = 'DIRECTORY_ONLY';
  } else if (GENERIC_FALLBACK_PROTOCOLS.has(protocol)) {
    adapter_status = 'GENERIC_FALLBACK';
  } else if (REGIONAL_SWITCH_PROTOCOLS.has(protocol)) {
    adapter_status = 'REGIONAL_SWITCH_ADAPTER';
  } else {
    adapter_status = 'NATIVE_ADAPTER';
  }

  const sandboxVerified = params.certifiedSandboxIds?.has(params.providerId) ?? false;
  const liveVerified = params.certifiedLiveIds?.has(params.providerId) ?? false;

  const sandbox_status: VerificationTierStatus = sandboxVerified
    ? 'SANDBOX_VERIFIED'
    : 'BLOCKED_BY_PROVIDER';
  const production_status: VerificationTierStatus = liveVerified
    ? 'LIVE_VERIFIED'
    : 'BLOCKED_BY_PROVIDER';

  const execution_enabled =
    !params.isInactive &&
    params.configuredInRuntime &&
    adapter_status !== 'DIRECTORY_ONLY';

  const missing = ADAPTERS_WITH_CRYPTO_OR_MTLS_REQUIREMENTS[protocol];

  return {
    directory_status,
    adapter_status,
    sandbox_status,
    production_status,
    execution_enabled,
    requires_external_credentials: !params.configuredInRuntime,
    ...(missing ? { missing_capabilities: missing } : {}),
  };
}

/**
 * Priority rollout waves defined in Master Spec Section 16.
 */
export const CONNECT_PRIORITY_WAVES = {
  wave1: [
    'gh-mtn-momo',
    'ke-mpesa',
    'gh-telecel-cash',
    'gh-at-money',
    'ci-orange-money',
    'sn-wave',
    'ke-airtel-money',
    'ug-mtn-momo',
    'ng-opay',
    'ng-bank-access-bank',
    'gh-bank-gcb-bank',
    'ke-bank-equity-bank-kenya',
  ],
  wave2: [
    'za-bank-fnb',
    'za-bank-standard-bank',
    'ng-bank-gtbank',
    'ng-bank-zenith-bank',
    'eg-vodafone-cash',
    'tz-mpesa',
    'rw-mtn-momo',
    'cm-mtn-momo',
  ],
  wave3: [
    'et-telebirr',
    'zm-mtn-momo',
    'ma-bank-attijariwafa-bank',
    'sn-orange-money',
    'ug-airtel-money',
  ],
} as const;

export interface ProviderHealthMetric {
  providerId: string;
  totalCalls: number;
  successCount: number;
  failureCount: number;
  consecutiveFailures: number;
  avgLatencyMs: number;
  lastError: string | null;
  lastCheckedAt: string;
  circuitState: 'CLOSED' | 'OPEN' | 'HALF_OPEN';
  circuitOpenedUntilMs: number | null;
}

export class ProviderHealthMonitor {
  private metrics = new Map<string, ProviderHealthMetric>();
  private readonly failureThreshold: number;
  private readonly cooldownMs: number;

  constructor(options?: { failureThreshold?: number; cooldownMs?: number }) {
    this.failureThreshold = options?.failureThreshold ?? 5;
    this.cooldownMs = options?.cooldownMs ?? 60_000;
  }

  public isCircuitOpen(providerId: string): boolean {
    const m = this.metrics.get(providerId);
    if (!m || m.circuitState !== 'OPEN') return false;
    if (m.circuitOpenedUntilMs && Date.now() >= m.circuitOpenedUntilMs) {
      m.circuitState = 'HALF_OPEN';
      return false;
    }
    return true;
  }

  public recordResult(params: {
    providerId: string;
    ok: boolean;
    latencyMs: number;
    errorMessage?: string;
  }): ProviderHealthMetric {
    const existing = this.metrics.get(params.providerId);
    const totalCalls = (existing?.totalCalls ?? 0) + 1;
    const successCount = (existing?.successCount ?? 0) + (params.ok ? 1 : 0);
    const failureCount = (existing?.failureCount ?? 0) + (params.ok ? 0 : 1);
    const consecutiveFailures = params.ok ? 0 : (existing?.consecutiveFailures ?? 0) + 1;
    const prevAvg = existing?.avgLatencyMs ?? params.latencyMs;
    const avgLatencyMs = Math.round((prevAvg * (totalCalls - 1) + params.latencyMs) / totalCalls);

    let circuitState: 'CLOSED' | 'OPEN' | 'HALF_OPEN' = 'CLOSED';
    let circuitOpenedUntilMs: number | null = null;
    if (!params.ok && consecutiveFailures >= this.failureThreshold) {
      circuitState = 'OPEN';
      circuitOpenedUntilMs = Date.now() + this.cooldownMs;
    }

    const updated: ProviderHealthMetric = {
      providerId: params.providerId,
      totalCalls,
      successCount,
      failureCount,
      consecutiveFailures,
      avgLatencyMs,
      lastError: params.ok ? null : params.errorMessage || 'Provider execution failed',
      lastCheckedAt: new Date().toISOString(),
      circuitState,
      circuitOpenedUntilMs,
    };
    this.metrics.set(params.providerId, updated);
    return updated;
  }

  public getSummary(): ProviderHealthMetric[] {
    return Array.from(this.metrics.values());
  }

  public reset(): void {
    this.metrics.clear();
  }
}

export const providerHealthMonitor = new ProviderHealthMonitor();

/**
 * Executes an async provider call with deterministic timeout, bounded exponential retry,
 * and automatic ProviderHealthMonitor circuit-breaker tracking.
 */
export async function executeProviderCallWithPolicy<T>(params: {
  providerId: string;
  operation: () => Promise<T>;
  timeoutMs?: number;
  maxRetries?: number;
  monitor?: ProviderHealthMonitor;
}): Promise<T> {
  const monitor = params.monitor ?? providerHealthMonitor;
  if (monitor.isCircuitOpen(params.providerId)) {
    throw new Error(
      `Provider '${params.providerId}' circuit breaker is OPEN due to repeated upstream failures. Retry after cooldown.`
    );
  }
  const timeoutMs = params.timeoutMs ?? 15_000;
  const maxRetries = Math.max(0, Math.min(params.maxRetries ?? 2, 4));
  let lastErr: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const started = Date.now();
    try {
      const result = await Promise.race<T>([
        params.operation(),
        new Promise<T>((_, reject) =>
          setTimeout(
            () => reject(new Error(`Provider '${params.providerId}' timed out after ${timeoutMs}ms.`)),
            timeoutMs
          )
        ),
      ]);
      monitor.recordResult({
        providerId: params.providerId,
        ok: true,
        latencyMs: Date.now() - started,
      });
      return result;
    } catch (err: any) {
      lastErr = err;
      monitor.recordResult({
        providerId: params.providerId,
        ok: false,
        latencyMs: Date.now() - started,
        errorMessage: err?.message || String(err),
      });
      // Do not retry non-transient 4xx validation errors
      const msg = String(err?.message || '').toLowerCase();
      if (msg.includes('invalid') || msg.includes('rejected') || msg.includes('unauthorized')) {
        throw err;
      }
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, Math.min(50 * Math.pow(2, attempt), 500)));
      }
    }
  }
  throw lastErr;
}
