import type {
  IntegrationStatus,
  MobileMoneyConnector,
  SupportedOperation,
} from "../../js-sdk/src/connector.js";
import {
  ConnectorNotImplementedError,
  ConnectorUnsupportedOperationError,
} from "../../js-sdk/src/connector.js";
import type {
  BankProviderRecord,
  BankRecord,
  MobileMoneyProvider,
} from "../../js-sdk/src/index.js";

export { ConnectorNotImplementedError, ConnectorUnsupportedOperationError };

export type ConnectorProtocol =
  | "mtn-momo"
  | "safaricom-daraja"
  | "vodacom-mpesa"
  | "airtel-money"
  | "wave"
  | "orange-money"
  | "telebirr"
  | "moov-money"
  | "yas-mvola"
  | "ecocash"
  | "zeepay"
  | "afrimoney"
  | "wizall"
  | "palmpay"
  | "waafi-hormuud"
  | "standard-momo";

export type BankConnectorProtocol =
  | "ecobank-open-banking"
  | "uba-open-banking"
  | "absa-open-banking"
  | "standard-bank-open-banking"
  | "fnb-open-banking"
  | "equity-jenga-api"
  | "kcb-buni-api"
  | "access-open-banking"
  | "nibss-nip"
  | "ghipss-gip"
  | "pesalink-ipsl"
  | "payshap-bankserv"
  | "ipn-egypt"
  | "gim-uemoa"
  | "gimac-cemac"
  | "standard-bank-eft";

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

export interface BankConnectorProtocolDefinition {
  protocol: BankConnectorProtocol;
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

export interface BankConnectorAdapterMetadata {
  providerId: string;
  providerType: "bank";
  bankSlug: string;
  bankCode: string;
  name: string;
  shortName: string;
  countryCode: string;
  countryName: string;
  currency: string;
  bankType: string;
  brandSlug: string | null;
  brandDomain: string | null;
  protocol: BankConnectorProtocol;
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
export declare function getBankConnectorProtocolDefinitions(): BankConnectorProtocolDefinition[];

export declare function getConnectorAdapterProtocol(
  provider: Partial<Pick<MobileMoneyProvider, "id" | "api_documentation_url" | "integration_status">> | null | undefined
): ConnectorProtocol | null;

export declare function getBankConnectorAdapterProtocol(
  bank: Partial<Pick<BankProviderRecord, "id" | "slug" | "brand_slug" | "integration_status">> | Partial<BankRecord> | null | undefined
): BankConnectorProtocol | null;

export declare function hasConnectorAdapter(
  provider: Partial<Pick<MobileMoneyProvider, "id" | "api_documentation_url" | "integration_status">> | null | undefined
): boolean;

export declare function hasBankConnectorAdapter(
  bank: Partial<Pick<BankProviderRecord, "id" | "slug" | "brand_slug" | "integration_status">> | Partial<BankRecord> | null | undefined
): boolean;

export declare function getImplementedConnectorIds(): string[];
export declare function getImplementedBankConnectorIds(): string[];

export declare function listAvailableConnectorAdapters(): ConnectorAdapterMetadata[];
export declare function listAvailableBankConnectorAdapters(): BankConnectorAdapterMetadata[];

export declare function createConnector(
  providerId: string,
  config: ConnectorRuntimeConfig,
  options?: ConnectorRuntimeOptions
): MobileMoneyConnector;

export declare function createBankConnector(
  bankIdOrSlug: string,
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

export declare function createVodacomMpesaConnector(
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

export declare function createTelebirrConnector(
  providerRecord: MobileMoneyProvider,
  config: ConnectorRuntimeConfig,
  options?: ConnectorRuntimeOptions
): MobileMoneyConnector;

export declare function createMoovMoneyConnector(
  providerRecord: MobileMoneyProvider,
  config: ConnectorRuntimeConfig,
  options?: ConnectorRuntimeOptions
): MobileMoneyConnector;

export declare function createYasMvolaConnector(
  providerRecord: MobileMoneyProvider,
  config: ConnectorRuntimeConfig,
  options?: ConnectorRuntimeOptions
): MobileMoneyConnector;

export declare function createEcoCashConnector(
  providerRecord: MobileMoneyProvider,
  config: ConnectorRuntimeConfig,
  options?: ConnectorRuntimeOptions
): MobileMoneyConnector;

export declare function createZeepayConnector(
  providerRecord: MobileMoneyProvider,
  config: ConnectorRuntimeConfig,
  options?: ConnectorRuntimeOptions
): MobileMoneyConnector;

export declare function createAfrimoneyConnector(
  providerRecord: MobileMoneyProvider,
  config: ConnectorRuntimeConfig,
  options?: ConnectorRuntimeOptions
): MobileMoneyConnector;

export declare function createWizallConnector(
  providerRecord: MobileMoneyProvider,
  config: ConnectorRuntimeConfig,
  options?: ConnectorRuntimeOptions
): MobileMoneyConnector;

export declare function createPalmPayConnector(
  providerRecord: MobileMoneyProvider,
  config: ConnectorRuntimeConfig,
  options?: ConnectorRuntimeOptions
): MobileMoneyConnector;

export declare function createWaafiHormuudConnector(
  providerRecord: MobileMoneyProvider,
  config: ConnectorRuntimeConfig,
  options?: ConnectorRuntimeOptions
): MobileMoneyConnector;

export declare function createStandardMomoConnector(
  providerRecord: MobileMoneyProvider,
  config: ConnectorRuntimeConfig,
  options?: ConnectorRuntimeOptions
): MobileMoneyConnector;

export declare function createEcobankOpenBankingConnector(
  providerRecord: BankProviderRecord,
  config: ConnectorRuntimeConfig,
  options?: ConnectorRuntimeOptions
): MobileMoneyConnector;

export declare function createUbaOpenBankingConnector(
  providerRecord: BankProviderRecord,
  config: ConnectorRuntimeConfig,
  options?: ConnectorRuntimeOptions
): MobileMoneyConnector;

export declare function createAbsaOpenBankingConnector(
  providerRecord: BankProviderRecord,
  config: ConnectorRuntimeConfig,
  options?: ConnectorRuntimeOptions
): MobileMoneyConnector;

export declare function createStandardBankOpenBankingConnector(
  providerRecord: BankProviderRecord,
  config: ConnectorRuntimeConfig,
  options?: ConnectorRuntimeOptions
): MobileMoneyConnector;

export declare function createFnbOpenBankingConnector(
  providerRecord: BankProviderRecord,
  config: ConnectorRuntimeConfig,
  options?: ConnectorRuntimeOptions
): MobileMoneyConnector;

export declare function createEquityJengaConnector(
  providerRecord: BankProviderRecord,
  config: ConnectorRuntimeConfig,
  options?: ConnectorRuntimeOptions
): MobileMoneyConnector;

export declare function createKcbBuniConnector(
  providerRecord: BankProviderRecord,
  config: ConnectorRuntimeConfig,
  options?: ConnectorRuntimeOptions
): MobileMoneyConnector;

export declare function createAccessOpenBankingConnector(
  providerRecord: BankProviderRecord,
  config: ConnectorRuntimeConfig,
  options?: ConnectorRuntimeOptions
): MobileMoneyConnector;

export declare function createNibssNipConnector(
  providerRecord: BankProviderRecord,
  config: ConnectorRuntimeConfig,
  options?: ConnectorRuntimeOptions
): MobileMoneyConnector;

export declare function createGhipssGipConnector(
  providerRecord: BankProviderRecord,
  config: ConnectorRuntimeConfig,
  options?: ConnectorRuntimeOptions
): MobileMoneyConnector;

export declare function createPesaLinkConnector(
  providerRecord: BankProviderRecord,
  config: ConnectorRuntimeConfig,
  options?: ConnectorRuntimeOptions
): MobileMoneyConnector;

export declare function createPayShapConnector(
  providerRecord: BankProviderRecord,
  config: ConnectorRuntimeConfig,
  options?: ConnectorRuntimeOptions
): MobileMoneyConnector;

export declare function createIpnEgyptConnector(
  providerRecord: BankProviderRecord,
  config: ConnectorRuntimeConfig,
  options?: ConnectorRuntimeOptions
): MobileMoneyConnector;

export declare function createGimUemoaConnector(
  providerRecord: BankProviderRecord,
  config: ConnectorRuntimeConfig,
  options?: ConnectorRuntimeOptions
): MobileMoneyConnector;

export declare function createGimacCemacConnector(
  providerRecord: BankProviderRecord,
  config: ConnectorRuntimeConfig,
  options?: ConnectorRuntimeOptions
): MobileMoneyConnector;

export declare function createStandardBankEftConnector(
  providerRecord: BankProviderRecord,
  config: ConnectorRuntimeConfig,
  options?: ConnectorRuntimeOptions
): MobileMoneyConnector;
