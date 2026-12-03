import crypto from "node:crypto";
import {
  assertAllowlistedBaseUrl,
  assertCurrency,
  assertPositiveAmount,
  assertReferenceId,
  ConnectorConfigurationError,
  ConnectorWebhookError,
  getHeaderCaseInsensitive,
  normalizePhoneForProvider,
  parseWebhookInputPayload,
  performJsonRequest,
  requireConfigString,
  verifyHmacSha256Hex,
} from "../errors.js";

const YAS_MVOLA_ALLOWED_ORIGINS = [
  "https://devapi.mvola.mg",
  "https://api.mvola.mg",
  "https://api.yas.africa",
  "https://sandbox.yas.africa",
];

function mapYasMvolaStatus(rawStatus) {
  const s = String(rawStatus ?? "").toLowerCase();
  if (s === "completed" || s === "succeeded" || s === "success") return "succeeded";
  if (s === "failed" || s === "rejected") return "failed";
  if (s === "cancelled") return "cancelled";
  return "pending";
}

export function createYasMvolaConnector(providerRecord, config = {}, options = {}) {
  if (!providerRecord || typeof providerRecord.id !== "string" || typeof providerRecord.country !== "string") {
    throw new ConnectorConfigurationError("unknown", "Valid directory providerRecord is required.");
  }

  const providerId = providerRecord.id;
  const countryCode = providerRecord.country;
  const environment = config.environment === "production" ? "production" : "sandbox";
  const defaultOrigin =
    environment === "production" ? "https://api.mvola.mg" : "https://devapi.mvola.mg";

  const baseUrl = config.baseUrl
    ? assertAllowlistedBaseUrl(config.baseUrl, YAS_MVOLA_ALLOWED_ORIGINS, providerId)
    : defaultOrigin;

  const credentials = config.credentials || {};
  const clientId = requireConfigString(credentials.clientId, "credentials.clientId", providerId);
  const clientSecret = requireConfigString(credentials.clientSecret, "credentials.clientSecret", providerId);
  const partnerMsisdn = requireConfigString(credentials.partnerMsisdn, "credentials.partnerMsisdn", providerId);
  const partnerName =
    typeof credentials.partnerName === "string" && credentials.partnerName.trim()
      ? credentials.partnerName.trim()
      : "LoomaMerchant";

  const fetchImpl = options.fetch ?? globalThis.fetch;
  let tokenCache = null;

  async function getAccessToken() {
    const now = Date.now();
    if (tokenCache && tokenCache.expiresAt > now + 30_000) {
      return tokenCache.accessToken;
    }

    const basic = Buffer.from(`${clientId}:${clientSecret}`, "utf8").toString("base64");
    const { data } = await performJsonRequest({
      fetchImpl,
      providerId,
      url: `${baseUrl}/token`,
      method: "POST",
      headers: {
        Authorization: `Basic ${basic}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: "grant_type=client_credentials&scope=EXT_INT_MVOLA_SCOPE",
    });

    if (!data?.access_token) {
      throw new ConnectorConfigurationError(
        providerId,
        "MVola / Mixx by Yas OAuth response did not include access_token."
      );
    }

    tokenCache = {
      accessToken: data.access_token,
      expiresAt: now + (Number(data.expires_in) || 3600) * 1000,
    };
    return tokenCache.accessToken;
  }

  return {
    providerId,
    countryCode,
    integrationStatus: "connector_built",
    supportedOperations: ["collect", "disburse", "transaction_status"],

    async collect(input) {
      const referenceId = assertReferenceId(input?.referenceId, providerId);
      const amount = assertPositiveAmount(input?.amount, providerId);
      const currency = assertCurrency(input?.currency, providerRecord, providerId);
      const phone = normalizePhoneForProvider(
        input?.payerPhoneNumber,
        countryCode,
        providerId,
        "payerPhoneNumber"
      );
      const correlationId = crypto.randomUUID();
      const token = await getAccessToken();

      const { data } = await performJsonRequest({
        fetchImpl,
        providerId,
        url: `${baseUrl}/mvola/mm/transactions/type/merchantpay/1.0.0/`,
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          Version: "1.0",
          "X-CorrelationID": correlationId,
          UserLanguage: "FR",
          UserAccountIdentifier: `msisdn;${partnerMsisdn}`,
          partnerName,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          amount: String(amount),
          currency,
          descriptionText: (input?.description || referenceId).slice(0, 50),
          requestDate: new Date().toISOString(),
          debitParty: [{ key: "msisdn", value: phone.national }],
          creditParty: [{ key: "msisdn", value: partnerMsisdn }],
          metadata: [{ key: "partnerName", value: partnerName }],
          requestingOrganisationTransactionReference: referenceId,
        }),
      });

      return {
        providerId,
        countryCode,
        referenceId,
        providerTransactionId: data?.serverCorrelationId || correlationId,
        status: mapYasMvolaStatus(data?.status || "pending"),
        amount,
        currency,
        createdAt: new Date().toISOString(),
        rawStatus: String(data?.status || "pending"),
      };
    },

    async disburse(input) {
      const referenceId = assertReferenceId(input?.referenceId, providerId);
      const amount = assertPositiveAmount(input?.amount, providerId);
      const currency = assertCurrency(input?.currency, providerRecord, providerId);
      const phone = normalizePhoneForProvider(
        input?.recipientPhoneNumber,
        countryCode,
        providerId,
        "recipientPhoneNumber"
      );
      const correlationId = crypto.randomUUID();
      const token = await getAccessToken();

      const { data } = await performJsonRequest({
        fetchImpl,
        providerId,
        url: `${baseUrl}/mvola/mm/transactions/type/b2c/1.0.0/`,
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          Version: "1.0",
          "X-CorrelationID": correlationId,
          UserLanguage: "FR",
          UserAccountIdentifier: `msisdn;${partnerMsisdn}`,
          partnerName,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          amount: String(amount),
          currency,
          descriptionText: (input?.reason || referenceId).slice(0, 50),
          requestDate: new Date().toISOString(),
          debitParty: [{ key: "msisdn", value: partnerMsisdn }],
          creditParty: [{ key: "msisdn", value: phone.national }],
          requestingOrganisationTransactionReference: referenceId,
        }),
      });

      return {
        providerId,
        countryCode,
        referenceId,
        providerTransactionId: data?.serverCorrelationId || correlationId,
        status: mapYasMvolaStatus(data?.status || "pending"),
        amount,
        currency,
        createdAt: new Date().toISOString(),
        rawStatus: String(data?.status || "pending"),
      };
    },

    async getTransactionStatus(transactionId) {
      const txId = assertReferenceId(transactionId, providerId);
      const token = await getAccessToken();

      const { data } = await performJsonRequest({
        fetchImpl,
        providerId,
        url: `${baseUrl}/mvola/mm/transactions/type/merchantpay/1.0.0/status/${encodeURIComponent(txId)}`,
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
          Version: "1.0",
          "X-CorrelationID": crypto.randomUUID(),
          UserLanguage: "FR",
          UserAccountIdentifier: `msisdn;${partnerMsisdn}`,
          partnerName,
        },
      });

      const status = mapYasMvolaStatus(data?.status);
      return {
        providerId,
        countryCode,
        transactionId: data?.objectReference || data?.serverCorrelationId || txId,
        referenceId: data?.requestingOrganisationTransactionReference ?? null,
        status,
        currency: providerRecord.currency,
        updatedAt: new Date().toISOString(),
        failureReason: status === "failed" ? data?.errorDescription ?? null : null,
      };
    },

    parseWebhook(input) {
      const { parsedBody, rawString } = parseWebhookInputPayload(input, providerId);

      let signatureVerified = null;
      if (typeof credentials.webhookSecret === "string" && credentials.webhookSecret) {
        const sig =
          getHeaderCaseInsensitive(input.headers, "x-mvola-signature") ||
          getHeaderCaseInsensitive(input.headers, "x-webhook-signature");
        if (!sig || !verifyHmacSha256Hex(rawString, credentials.webhookSecret, sig)) {
          throw new ConnectorWebhookError(
            providerId,
            "INVALID_WEBHOOK_SIGNATURE",
            "MVola / Mixx by Yas webhook HMAC-SHA256 verification failed."
          );
        }
        signatureVerified = true;
      }

      const txId =
        parsedBody.transactionReference ??
        parsedBody.serverCorrelationId ??
        parsedBody.objectReference;
      const refId =
        parsedBody.requestingOrganisationTransactionReference ??
        parsedBody.referenceId;
      if (!txId && !refId) {
        throw new ConnectorWebhookError(
          providerId,
          "INVALID_WEBHOOK_PAYLOAD",
          "MVola / Mixx by Yas webhook payload missing transactionReference or serverCorrelationId."
        );
      }

      const status = mapYasMvolaStatus(parsedBody.transactionStatus ?? parsedBody.status);
      return {
        providerId,
        countryCode,
        eventType: status === "succeeded" ? "payment.succeeded" : `payment.${status}`,
        transactionId: txId ? String(txId) : null,
        referenceId: refId ? String(refId) : null,
        providerReceiptNumber: txId ? String(txId) : null,
        status,
        amount: parsedBody.amount !== undefined ? Number(parsedBody.amount) : undefined,
        currency: parsedBody.currency || providerRecord.currency,
        signatureVerified,
        failureReason: null,
        rawPayload: parsedBody,
      };
    },
  };
}
