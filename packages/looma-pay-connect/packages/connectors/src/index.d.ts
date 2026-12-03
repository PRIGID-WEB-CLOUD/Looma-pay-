import type {
  IntegrationStatus,
  MobileMoneyConnector,
  SupportedOperation,
} from "../../js-sdk/src/connector.js";
import type { MobileMoneyProvider } from "../../js-sdk/src/index.js";

export type ConnectorProtocol =
  | "mtn-momo"
  | "safaricom-daraja"
  | "airtel-money"
  | "wave"
  | "orange-money";

export type ConnectorEnvironment = "sandbox" | "production";

export interface ConnectorCredentialSchema {
  requiredForCollect: string[];
  requiredForDisburse: string[];
  optional: string[];
}

export interface ConnectorProtocolDefinition {
  protocol: ConnectorProtocol;
  name: string;
  apiDocumentationUrl: string;
  supportedOperations: SupportedOperation[];
  webhookSupported: boolean;
  credentialFields: ConnectorCredentialSchema;
}

export interface ConnectorAdapterMetadata {
  providerId: string;
  name: string;
  countryCode: string;
  countryName: string;
  currency: string;
  protocol: ConnectorProtocol;
  protocolName: string;
  apiDocumentationUrl: string | null;
  integrationStatus: IntegrationStatus;
  supportedOperations: SupportedOperation[];
  webhookSupported: boolean;
  credentialFields: ConnectorCredentialSchema;
}

export interface ConnectorRuntimeConfig {
  environment?: ConnectorEnvironment;
  baseUrl?: string;
  credentials: Record<string, unknown>;
}

export interface ConnectorRuntimeOptions {
  fetch?: typeof globalThis.fetch;
}

export declare class ConnectorConfigurationError extends Error {
  readonly code: "CONNECTOR_CONFIGURATION_ERROR";
  readonly providerId: string;
  constructor(providerId: string, message: string);
}

export declare class ConnectorValidationError extends Error {
  readonly code: "CONNECTOR_VALIDATION_ERROR";
  readonly providerId: string;
  readonly field: string | null;
  constructor(providerId: string, message: string, field?: string | null);
}

export declare class ConnectorRequestError extends Error {
  readonly code: "CONNECTOR_REQUEST_ERROR";
  readonly providerId: string;
  readonly statusCode: number | null;
  readonly providerCode: string | null;
  readonly responseBody: unknown;
  constructor(
    providerId: string,
    message: string,
    details?: { statusCode?: number | null; providerCode?: string | null; responseBody?: unknown }
  );
}

export declare class ConnectorWebhookError extends Error {
  readonly code: string;
  readonly providerId: string;
  constructor(providerId: string, code: string, message: string);
}

export declare function getConnectorProtocolDefinitions(): ConnectorProtocolDefinition[];
export declare function getConnectorAdapterProtocol(
  provider: Pick<MobileMoneyProvider, "api_documentation_url" | "integration_status"> | null | undefined
): ConnectorProtocol | null;
export declare function hasConnectorAdapter(
  provider: Pick<MobileMoneyProvider, "api_documentation_url" | "integration_status"> | null | undefined
): boolean;
export declare function getImplementedConnectorIds(): string[];
export declare function listAvailableConnectorAdapters(): ConnectorAdapterMetadata[];

export declare function createConnector(
  providerId: string,
  config: ConnectorRuntimeConfig,
  options?: ConnectorRuntimeOptions
): MobileMoneyConnector;

export declare function createMtnMomoConnector(
  providerRecord: MobileMoneyProvider,
  config: ConnectorRuntimeConfig,
  options?: ConnectorRuntimeOptions
): MobileMoneyConnector;

export declare function createSafaricomDarajaConnector(
  providerRecord: MobileMoneyProvider,
  config: ConnectorRuntimeConfig,
  options?: ConnectorRuntimeOptions
): MobileMoneyConnector;

export declare function createAirtelMoneyConnector(
  providerRecord: MobileMoneyProvider,
  config: ConnectorRuntimeConfig,
  options?: ConnectorRuntimeOptions
): MobileMoneyConnector;

export declare function createWaveConnector(
  providerRecord: MobileMoneyProvider,
  config: ConnectorRuntimeConfig,
  options?: ConnectorRuntimeOptions
): MobileMoneyConnector;

export declare function createOrangeMoneyConnector(
  providerRecord: MobileMoneyProvider,
  config: ConnectorRuntimeConfig,
  options?: ConnectorRuntimeOptions
): MobileMoneyConnector;
