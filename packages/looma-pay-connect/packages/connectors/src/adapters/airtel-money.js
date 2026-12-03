import {
  assertAllowlistedBaseUrl,
  assertCurrency,
  assertPositiveAmount,
  assertReferenceId,
  ConnectorConfigurationError,
  ConnectorRequestError,
  ConnectorUnsupportedOperationError,
  ConnectorWebhookError,
  getHeaderCaseInsensitive,
  normalizePhoneForProvider,
  parseWebhookInputPayload,
  performJsonRequest,
  requireConfigString,
  verifyHmacSha256Hex,
} from "../errors.js";

const AIRTEL_ALLOWED_ORIGINS = [
  "https://openapiuat.airtel.africa",
  "https://openapi.airtel.africa",
];

function mapAirtelStatus(rawStatus) {
  const s = String(rawStatus || "").toUpperCase();
  if (s === "TS") return "succeeded";
  if (s === "TF") return "failed";
  if (s === "TA" || s === "TIP") return "processing";
  return "pending";
}

export function createAirtelMoneyConnector(providerRecord, config = {}, options = {}) {
  if (!providerRecord || typeof providerRecord.id !== "string" || typeof providerRecord.country !== "string") {
    throw new ConnectorConfigurationError("unknown", "Valid directory providerRecord is required.");
  }

  const providerId = providerRecord.id;
  const countryCode = providerRecord.country;
  const environment = config.environment === "production" ? "production" : "sandbox";

  const defaultOrigin =
    environment === "production"
      ? "https://openapi.airtel.africa"
      : "https://openapiuat.airtel.africa";

  const baseUrl = config.baseUrl
    ? assertAllowlistedBaseUrl(config.baseUrl, AIRTEL_ALLOWED_ORIGINS, providerId)
    : defaultOrigin;

  const credentials = config.credentials || {};
  const clientId = requireConfigString(credentials.clientId, "credentials.clientId", providerId);
  const clientSecret = requireConfigString(credentials.clientSecret, "credentials.clientSecret", providerId);

  const fetchImpl = options.fetch ?? globalThis.fetch;
  let tokenCache = null;

  async function getAccessToken() {
    const now = Date.now();
    if (tokenCache && tokenCache.expiresAt > now + 30_000) {
      return tokenCache.accessToken;
    }

    const { data } = await performJsonRequest({
      fetchImpl,
      providerId,
      url: `${baseUrl}/auth/oauth2/token`,
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: "client_credentials",
      }),
    });

    if (!data?.access_token) {
      throw new ConnectorConfigurationError(
        providerId,
        "Airtel Money OAuth response did not include access_token."
      );
    }

    const expiresInMs = (Number(data.expires_in) || 180) * 1000;
    tokenCache = {
      accessToken: data.access_token,
      expiresAt: now + expiresInMs,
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

      const token = await getAccessToken();

      const { data } = await performJsonRequest({
        fetchImpl,
        providerId,
        url: `${baseUrl}/merchant/v1/payments/`,
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          "X-Country": countryCode,
          "X-Currency": currency,
        },
        body: JSON.stringify({
          reference: input?.description || referenceId,
          subscriber: {
            country: countryCode,
            currency,
            msisdn: phone.national,
          },
          transaction: {
            amount,
            country: countryCode,
            currency,
            id: referenceId,
          },
        }),
      });

      if (data?.status && data.status.success === false) {
        throw new ConnectorRequestError(
          providerId,
          `Airtel collection failed: ${data.status.message || "Rejected"}`,
          { providerCode: data.status.result_code || data.status.code || null, responseBody: data }
        );
      }

      const tx = data?.data?.transaction || {};
      const status = mapAirtelStatus(tx.status || "TIP");

      return {
        providerId,
        countryCode,
        referenceId,
        providerTransactionId: tx.id ? String(tx.id) : referenceId,
        status,
        amount,
        currency,
        createdAt: new Date().toISOString(),
        rawStatus: tx.status || data?.status?.code || "TIP",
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
      const encryptedPin = requireConfigString(
        credentials.pin ?? credentials.disbursementPin,
        "credentials.pin",
        providerId
      );

      const token = await getAccessToken();

      const { data } = await performJsonRequest({
        fetchImpl,
        providerId,
        url: `${baseUrl}/standard/v1/disbursements/`,
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          "X-Country": countryCode,
          "X-Currency": currency,
        },
        body: JSON.stringify({
          payee: {
            msisdn: phone.national,
            type: "MSISDN",
          },
          reference: input?.reason || referenceId,
          pin: encryptedPin,
          transaction: {
            amount,
            country: countryCode,
            currency,
            id: referenceId,
          },
        }),
      });

      if (data?.status && data.status.success === false) {
        throw new ConnectorRequestError(
          providerId,
          `Airtel disbursement failed: ${data.status.message || "Rejected"}`,
          { providerCode: data.status.result_code || data.status.code || null, responseBody: data }
        );
      }

      const tx = data?.data?.transaction || {};
      return {
        providerId,
        countryCode,
        referenceId,
        providerTransactionId: tx.id ? String(tx.id) : referenceId,
        status: mapAirtelStatus(tx.status || "TIP"),
        amount,
        currency,
        createdAt: new Date().toISOString(),
        rawStatus: tx.status || "TIP",
      };
    },

    async getTransactionStatus(transactionId, statusOptions = {}) {
      const txId = assertReferenceId(transactionId, providerId);
      const product = statusOptions?.product === "disbursement" ? "disbursement" : "collection";
      const pathSegment = product === "disbursement" ? "disbursements" : "payments";
      const token = await getAccessToken();

      const { data } = await performJsonRequest({
        fetchImpl,
        providerId,
        url: `${baseUrl}/standard/v1/${pathSegment}/${encodeURIComponent(txId)}`,
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
          "X-Country": countryCode,
          "X-Currency": providerRecord.currency,
        },
      });

      const tx = data?.data?.transaction || {};
      const status = mapAirtelStatus(tx.status);

      return {
        providerId,
        countryCode,
        transactionId: tx.id ? String(tx.id) : txId,
        referenceId: tx.airtel_money_id ? String(tx.airtel_money_id) : txId,
        status,
        amount: tx.amount !== undefined ? Number(tx.amount) : undefined,
        currency: tx.currency || providerRecord.currency,
        updatedAt: new Date().toISOString(),
        failureReason: status === "failed" ? (tx.message || data?.status?.message || null) : null,
      };
    },

    async getBalance() {
      throw new ConnectorUnsupportedOperationError(providerId, "balance_inquiry");
    },

    parseWebhook(input) {
      const { parsedBody, rawString } = parseWebhookInputPayload(input, providerId);

      let signatureVerified = null;
      if (typeof credentials.webhookSecret === "string" && credentials.webhookSecret) {
        const sigHeader =
          getHeaderCaseInsensitive(input.headers, "x-auth-signature") ||
          getHeaderCaseInsensitive(input.headers, "x-signature");
        if (!sigHeader || !verifyHmacSha256Hex(rawString, credentials.webhookSecret, sigHeader)) {
          throw new ConnectorWebhookError(
            providerId,
            "INVALID_WEBHOOK_SIGNATURE",
            `Invalid or missing Airtel Money webhook signature for '${providerId}'.`
          );
        }
        signatureVerified = true;
      }

      const tx = parsedBody.transaction ?? parsedBody.data?.transaction;
      if (!tx || typeof tx !== "object") {
        throw new ConnectorWebhookError(
          providerId,
          "INVALID_WEBHOOK_PAYLOAD",
          "Airtel Money webhook payload missing transaction object."
        );
      }

      const status = mapAirtelStatus(tx.status_code ?? tx.status);

      return {
        providerId,
        countryCode,
        eventType: `transaction.${status}`,
        transactionId: tx.airtel_money_id ? String(tx.airtel_money_id) : (tx.id ? String(tx.id) : null),
        referenceId: tx.id ? String(tx.id) : null,
        providerReceiptNumber: tx.airtel_money_id ? String(tx.airtel_money_id) : null,
        status,
        amount: tx.amount !== undefined ? Number(tx.amount) : undefined,
        currency: tx.currency ?? providerRecord.currency,
        signatureVerified,
        failureReason: status === "failed" ? (tx.message ? String(tx.message) : null) : null,
        rawPayload: parsedBody,
      };
    },
  };
}
