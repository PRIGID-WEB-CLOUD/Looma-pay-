/**
 * Credential-free connector contract, error types, and runtime registry foundation.
 * Looma Pay Connect defines the standardized adapter contract; Looma Pay supplies
 * merchant credentials, authorizes requests, executes transactions, and updates ledgers.
 */

export class ConnectorNotImplementedError extends Error {
  constructor(providerId) {
    super(
      `No connector adapter is implemented for provider '${providerId}'. ` +
        `This directory separates provider discovery from connector execution.`
    );
    this.name = "ConnectorNotImplementedError";
    this.code = "CONNECTOR_NOT_IMPLEMENTED";
    this.providerId = providerId;
  }
}

export class ConnectorUnsupportedOperationError extends Error {
  constructor(providerId, operation) {
    super(`Provider connector '${providerId}' does not support operation '${operation}'.`);
    this.name = "ConnectorUnsupportedOperationError";
    this.code = "OPERATION_NOT_SUPPORTED";
    this.providerId = providerId;
    this.operation = operation;
  }
}

export function createConnectorRegistry() {
  const connectors = new Map();

  return {
    register(connector) {
      if (
        !connector ||
        typeof connector.providerId !== "string" ||
        typeof connector.countryCode !== "string" ||
        typeof connector.collect !== "function" ||
        typeof connector.disburse !== "function" ||
        typeof connector.getTransactionStatus !== "function" ||
        typeof connector.parseWebhook !== "function"
      ) {
        throw new TypeError(
          "Connector must define providerId, countryCode, collect(), disburse(), getTransactionStatus(), and parseWebhook()."
        );
      }
      connectors.set(connector.providerId, connector);
    },

    get(providerId) {
      return connectors.get(providerId) ?? null;
    },

    has(providerId) {
      return connectors.has(providerId);
    },

    list() {
      return Array.from(connectors.values()).map((c) => ({
        providerId: c.providerId,
        countryCode: c.countryCode,
        integrationStatus: c.integrationStatus ?? "connector_built",
        supportedOperations: Array.isArray(c.supportedOperations) ? [...c.supportedOperations] : [],
      }));
    },
  };
}
