import {
  getMobileMoneyProvider,
  getMobileMoneyProviders,
} from "../../js-sdk/src/index.js";
import {
  ConnectorConfigurationError,
  ConnectorNotImplementedError,
  ConnectorRequestError,
  ConnectorUnsupportedOperationError,
  ConnectorValidationError,
  ConnectorWebhookError,
} from "./errors.js";
import { createMtnMomoConnector } from "./adapters/mtn-momo.js";
import { createSafaricomDarajaConnector } from "./adapters/safaricom-daraja.js";
import { createAirtelMoneyConnector } from "./adapters/airtel-money.js";
import { createWaveConnector } from "./adapters/wave.js";
import { createOrangeMoneyConnector } from "./adapters/orange-money.js";

const PROTOCOL_DEFINITIONS = Object.freeze([
  {
    protocol: "mtn-momo",
    name: "MTN MoMo Open API",
    apiDocumentationUrl: "https://momodeveloper.mtn.com",
    supportedOperations: ["collect", "disburse", "balance_inquiry", "transaction_status"],
    webhookSupported: true,
    credentialFields: {
      requiredForCollect: ["subscriptionKey", "apiUser", "apiKey"],
      requiredForDisburse: ["disbursementSubscriptionKey", "disbursementApiUser", "disbursementApiKey"],
      optional: ["targetEnvironment", "webhookSecret"],
    },
    build: createMtnMomoConnector,
  },
  {
    protocol: "safaricom-daraja",
    name: "Safaricom M-Pesa Daraja",
    apiDocumentationUrl: "https://developer.safaricom.co.ke",
    supportedOperations: ["collect", "disburse", "transaction_status"],
    webhookSupported: true,
    credentialFields: {
      requiredForCollect: ["consumerKey", "consumerSecret", "shortCode", "passkey"],
      requiredForDisburse: ["consumerKey", "consumerSecret", "shortCode", "initiatorName", "securityCredential", "resultUrl"],
      optional: ["callbackUrl", "timeoutUrl", "transactionType", "commandId"],
    },
    build: createSafaricomDarajaConnector,
  },
  {
    protocol: "airtel-money",
    name: "Airtel Money Africa Open API",
    apiDocumentationUrl: "https://developers.airtel.africa",
    supportedOperations: ["collect", "disburse", "transaction_status"],
    webhookSupported: true,
    credentialFields: {
      requiredForCollect: ["clientId", "clientSecret"],
      requiredForDisburse: ["clientId", "clientSecret", "pin"],
      optional: ["webhookSecret"],
    },
    build: createAirtelMoneyConnector,
  },
  {
    protocol: "wave",
    name: "Wave Business API",
    apiDocumentationUrl: "https://docs.wave.com",
    supportedOperations: ["collect", "disburse", "balance_inquiry", "transaction_status"],
    webhookSupported: true,
    credentialFields: {
      requiredForCollect: ["apiKey"],
      requiredForDisburse: ["apiKey"],
      optional: ["webhookSecret"],
    },
    build: createWaveConnector,
  },
  {
    protocol: "orange-money",
    name: "Orange Money WebPay API",
    apiDocumentationUrl: "https://developer.orange.com",
    supportedOperations: ["collect", "transaction_status"],
    webhookSupported: true,
    credentialFields: {
      requiredForCollect: ["clientId", "clientSecret", "merchantKey"],
      requiredForDisburse: [],
      optional: ["countrySlug", "returnUrl", "cancelUrl", "notifUrl", "expectedNotifToken", "useSandboxCurrency"],
    },
    build: createOrangeMoneyConnector,
  },
]);

const PROTOCOL_BY_DOC_URL = new Map(
  PROTOCOL_DEFINITIONS.map((def) => [def.apiDocumentationUrl.toLowerCase(), def])
);

function normalizeDocUrl(url) {
  if (typeof url !== "string" || !url.trim()) return null;
  try {
    const parsed = new URL(url.trim());
    return `${parsed.protocol}//${parsed.hostname}`.toLowerCase();
  } catch {
    return null;
  }
}

export function getConnectorProtocolDefinitions() {
  return PROTOCOL_DEFINITIONS.map((def) => ({
    protocol: def.protocol,
    name: def.name,
    apiDocumentationUrl: def.apiDocumentationUrl,
    supportedOperations: [...def.supportedOperations],
    webhookSupported: def.webhookSupported,
    credentialFields: {
      requiredForCollect: [...def.credentialFields.requiredForCollect],
      requiredForDisburse: [...def.credentialFields.requiredForDisburse],
      optional: [...def.credentialFields.optional],
    },
  }));
}

export function getConnectorAdapterDefinition(provider) {
  if (!provider || typeof provider !== "object") return null;
  if (provider.integration_status === "inactive" || provider.integration_status === "deprecated") {
    return null;
  }
  const normalizedUrl = normalizeDocUrl(provider.api_documentation_url);
  if (!normalizedUrl) return null;
  return PROTOCOL_BY_DOC_URL.get(normalizedUrl) ?? null;
}

export function getConnectorAdapterProtocol(provider) {
  return getConnectorAdapterDefinition(provider)?.protocol ?? null;
}

export function hasConnectorAdapter(provider) {
  return getConnectorAdapterDefinition(provider) !== null;
}

export function getImplementedConnectorIds() {
  return getMobileMoneyProviders()
    .filter((provider) => hasConnectorAdapter(provider))
    .map((provider) => provider.id);
}

export function listAvailableConnectorAdapters() {
  return getMobileMoneyProviders()
    .map((provider) => {
      const def = getConnectorAdapterDefinition(provider);
      if (!def) return null;
      return {
        providerId: provider.id,
        name: provider.name,
        countryCode: provider.country,
        countryName: provider.country_name,
        currency: provider.currency,
        protocol: def.protocol,
        protocolName: def.name,
        apiDocumentationUrl: provider.api_documentation_url,
        integrationStatus: provider.integration_status,
        supportedOperations: [...def.supportedOperations],
        webhookSupported: def.webhookSupported,
        credentialFields: {
          requiredForCollect: [...def.credentialFields.requiredForCollect],
          requiredForDisburse: [...def.credentialFields.requiredForDisburse],
          optional: [...def.credentialFields.optional],
        },
      };
    })
    .filter(Boolean);
}

export function createConnector(providerId, config = {}, options = {}) {
  if (typeof providerId !== "string" || !/^[a-z]{2}-[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(providerId.trim())) {
    throw new ConnectorNotImplementedError(String(providerId ?? ""));
  }

  const normalizedId = providerId.trim().toLowerCase();
  const countryCode = normalizedId.slice(0, 2).toUpperCase();
  const providerRecord = getMobileMoneyProvider(countryCode, normalizedId);

  if (!providerRecord) {
    throw new ConnectorNotImplementedError(normalizedId);
  }

  const def = getConnectorAdapterDefinition(providerRecord);
  if (!def) {
    throw new ConnectorNotImplementedError(normalizedId);
  }

  return def.build(providerRecord, config, options);
}

export {
  createMtnMomoConnector,
  createSafaricomDarajaConnector,
  createAirtelMoneyConnector,
  createWaveConnector,
  createOrangeMoneyConnector,
  ConnectorConfigurationError,
  ConnectorNotImplementedError,
  ConnectorRequestError,
  ConnectorUnsupportedOperationError,
  ConnectorValidationError,
  ConnectorWebhookError,
};
