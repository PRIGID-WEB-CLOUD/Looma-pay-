import { ensureConnectDirectoryRegistered } from './directoryService.ts';
import {
  createConnectorRegistry,
  type ConnectorRegistry,
} from '../../packages/looma-pay-connect/packages/js-sdk/src/connector.js';
import {
  createBankConnector,
  createConnector,
  getBankConnectorProtocolDefinitions,
  getConnectorProtocolDefinitions,
  getImplementedBankConnectorIds,
  getImplementedConnectorIds,
  listAvailableBankConnectorAdapters,
  listAvailableConnectorAdapters,
  type BankConnectorAdapterMetadata,
  type BankConnectorProtocolDefinition,
  type ConnectorAdapterMetadata,
  type ConnectorCredentialSchema,
  type ConnectorEnvironment,
  type ConnectorProtocolDefinition,
} from '../../packages/looma-pay-connect/packages/connectors/src/index.js';

ensureConnectDirectoryRegistered();

export type EnvRecord = Record<string, string | undefined>;

export interface ConnectorAdapterStatus extends ConnectorAdapterMetadata {
  configured: boolean;
  envPrefix: string;
}

export interface BankConnectorAdapterStatus extends BankConnectorAdapterMetadata {
  configured: boolean;
  envPrefix: string;
}

export interface ConnectorDiscoverySummary {
  implementedConnectorIds: string[];
  configuredConnectorIds: string[];
  protocols: ConnectorProtocolDefinition[];
  availableAdapters: ConnectorAdapterStatus[];
  implementedBankConnectorIds: string[];
  configuredBankConnectorIds: string[];
  bankProtocols: BankConnectorProtocolDefinition[];
  availableBankAdapters: BankConnectorAdapterStatus[];
  totalImplementedProviders: number;
  executionEnabled: boolean;
  message: string;
}

function toUpperSnakeCase(input: string): string {
  return input
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toUpperCase();
}

export function getConnectorEnvPrefix(providerId: string): string {
  return `LOOMA_CONNECT_${toUpperSnakeCase(providerId)}`;
}

function readEnvValue(env: EnvRecord, key: string): string | undefined {
  if (!Object.prototype.hasOwnProperty.call(env, key)) return undefined;
  const val = env[key];
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function buildCredentialsFromEnv(
  adapter: { providerId: string; credentialFields: ConnectorCredentialSchema },
  env: EnvRecord
): { environment: ConnectorEnvironment; credentials: Record<string, string> } | null {
  const prefix = getConnectorEnvPrefix(adapter.providerId);
  const credentials: Record<string, string> = Object.create(null);

  for (const field of adapter.credentialFields.requiredForCollect) {
    const envKey = `${prefix}_${toUpperSnakeCase(field)}`;
    const value = readEnvValue(env, envKey);
    if (!value) {
      return null;
    }
    credentials[field] = value;
  }

  for (const field of adapter.credentialFields.requiredForDisburse) {
    const envKey = `${prefix}_${toUpperSnakeCase(field)}`;
    const value = readEnvValue(env, envKey);
    if (value) {
      credentials[field] = value;
    }
  }

  for (const field of adapter.credentialFields.optional) {
    const envKey = `${prefix}_${toUpperSnakeCase(field)}`;
    const value = readEnvValue(env, envKey);
    if (value) {
      credentials[field] = value;
    }
  }

  const rawEnv = readEnvValue(env, `${prefix}_ENVIRONMENT`);
  const environment: ConnectorEnvironment = rawEnv === 'production' ? 'production' : 'sandbox';

  return { environment, credentials };
}

/**
 * Instantiates and registers connector adapters (both mobile-money and bank providers)
 * ONLY when real runtime credentials are supplied via environment variables.
 * Unconfigured providers are never mocked or given placeholder keys.
 */
export function createConfiguredConnectorRegistry(
  env: EnvRecord = typeof process !== 'undefined' ? process.env : {},
  options: { fetch?: typeof globalThis.fetch } = {}
): ConnectorRegistry {
  ensureConnectDirectoryRegistered();
  const registry = createConnectorRegistry();
  const momoAdapters = listAvailableConnectorAdapters();
  const bankAdapters = listAvailableBankConnectorAdapters();
  const fetchImpl = options.fetch ?? globalThis.fetch;

  for (const adapter of momoAdapters) {
    const resolved = buildCredentialsFromEnv(adapter, env);
    if (!resolved) continue;

    const connector = createConnector(
      adapter.providerId,
      {
        environment: resolved.environment,
        credentials: resolved.credentials,
      },
      { fetch: fetchImpl }
    );
    registry.register(connector);
  }

  for (const bankAdapter of bankAdapters) {
    const resolved = buildCredentialsFromEnv(bankAdapter, env);
    if (!resolved) continue;

    const connector = createBankConnector(
      bankAdapter.providerId,
      {
        environment: resolved.environment,
        credentials: resolved.credentials,
      },
      { fetch: fetchImpl }
    );
    registry.register(connector);
  }

  return registry;
}

export function getConnectorDiscoverySummary(
  env: EnvRecord = typeof process !== 'undefined' ? process.env : {}
): ConnectorDiscoverySummary {
  ensureConnectDirectoryRegistered();
  const registry = createConfiguredConnectorRegistry(env);
  const configuredIds = new Set(registry.list().map((entry) => entry.providerId));

  const adapters = listAvailableConnectorAdapters().map((adapter) => ({
    ...adapter,
    configured: configuredIds.has(adapter.providerId),
    envPrefix: getConnectorEnvPrefix(adapter.providerId),
  }));

  const bankAdapters = listAvailableBankConnectorAdapters().map((adapter) => ({
    ...adapter,
    configured: configuredIds.has(adapter.providerId),
    envPrefix: getConnectorEnvPrefix(adapter.providerId),
  }));

  const configuredConnectorIds = adapters
    .filter((a) => a.configured)
    .map((a) => a.providerId);

  const configuredBankConnectorIds = bankAdapters
    .filter((a) => a.configured)
    .map((a) => a.providerId);

  const totalConfigured = configuredConnectorIds.length + configuredBankConnectorIds.length;
  const executionEnabled = totalConfigured > 0;
  const implementedConnectorIds = getImplementedConnectorIds();
  const implementedBankConnectorIds = getImplementedBankConnectorIds();

  return {
    implementedConnectorIds,
    configuredConnectorIds,
    protocols: getConnectorProtocolDefinitions(),
    availableAdapters: adapters,
    implementedBankConnectorIds,
    configuredBankConnectorIds,
    bankProtocols: getBankConnectorProtocolDefinitions(),
    availableBankAdapters: bankAdapters,
    totalImplementedProviders:
      implementedConnectorIds.length + implementedBankConnectorIds.length,
    executionEnabled,
    message: executionEnabled
      ? `Live connector credentials configured for ${totalConfigured} provider(s).`
      : 'Connector discovery only. No provider API credentials are configured in this environment.',
  };
}

export function hasConfiguredConnectorExecution(
  env: EnvRecord = typeof process !== 'undefined' ? process.env : {}
): boolean {
  return createConfiguredConnectorRegistry(env).list().length > 0;
}
