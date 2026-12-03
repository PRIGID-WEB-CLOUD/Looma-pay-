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

const ZEEPAY_ALLOWED_ORIGINS = [
  "https://api.myzeepay.com",
  "https://sandbox.myzeepay.com",
];

function mapZeepayStatus(rawCode) {
  const code = String(rawCode ?? "").toUpperCase();
  if (code === "200" || code === "SUCCESS" || code === "SUCCEEDED" || code === "COMPLETED") return "succeeded";
  if (code === "400" || code === "FAILED" || code === "DECLINED") return "failed";
  if (code === "CANCELLED") return "cancelled";
  return "pending";
}

export function createZeepayConnector(providerRecord, config = {}, options = {}) {
  if (!providerRecord || typeof providerRecord.id !== "string" || typeof providerRecord.country !== "string") {
    throw new ConnectorConfigurationError("unknown", "Valid directory providerRecord is required.");
  }

  const providerId = providerRecord.id;
  const countryCode = providerRecord.country;
  const environment = config.environment === "production" ? "production" : "sandbox";
  const defaultOrigin =
    environment === "production" ? "https://api.myzeepay.com" : "https://sandbox.myzeepay.com";

  const baseUrl = config.baseUrl
    ? assertAllowlistedBaseUrl(config.baseUrl, ZEEPAY_ALLOWED_ORIGINS, providerId)
    : defaultOrigin;

  const credentials = config.credentials || {};
  const clientId = requireConfigString(credentials.clientId, "credentials.clientId", providerId);
  const clientSecret = requireConfigString(credentials.clientSecret, "credentials.clientSecret", providerId);
  const apiKey = requireConfigString(credentials.apiKey, "credentials.apiKey", providerId);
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
      url: `${baseUrl}/oauth/token`,
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-API-KEY": apiKey,
      },
      body: JSON.stringify({
        grant_type: "client_credentials",
        client_id: clientId,
        client_secret: clientSecret,
      }),
    });

    if (!data?.access_token) {
      throw new ConnectorConfigurationError(
        providerId,
        "Zeepay OAuth response did not contain access_token."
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
      const token = await getAccessToken();

      const { data } = await performJsonRequest({
        fetchImpl,
        providerId,
        url: `${baseUrl}/api/v1/wallets/debit`,
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "X-API-KEY": apiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          amount,
          currency,
          country: countryCode,
          msisdn: phone.digits,
          external_transaction_id: referenceId,
          description: input?.description || `Collection ${referenceId}`,
          callback_url: input?.callbackUrl || credentials.callbackUrl || undefined,
        }),
      });

      const txId = data?.zeepay_id || data?.transaction_id || referenceId;
      const status = mapZeepayStatus(data?.code || data?.status || "PENDING");
      return {
        providerId,
        countryCode,
        referenceId,
        providerTransactionId: String(txId),
        status,
        amount,
        currency,
        createdAt: new Date().toISOString(),
        rawStatus: String(data?.status || data?.code || "PENDING"),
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
      const token = await getAccessToken();

      const { data } = await performJsonRequest({
        fetchImpl,
        providerId,
        url: `${baseUrl}/api/v1/wallets/credit`,
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "X-API-KEY": apiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          amount,
          currency,
          country: countryCode,
          msisdn: phone.digits,
          external_transaction_id: referenceId,
          narration: input?.reason || `Payout ${referenceId}`,
        }),
      });

      const txId = data?.zeepay_id || data?.transaction_id || referenceId;
      const status = mapZeepayStatus(data?.code || data?.status || "PENDING");
      return {
        providerId,
        countryCode,
        referenceId,
        providerTransactionId: String(txId),
        status,
        amount,
        currency,
        createdAt: new Date().toISOString(),
        rawStatus: String(data?.status || data?.code || "PENDING"),
      };
    },

    async getTransactionStatus(transactionId) {
      const txId = assertReferenceId(transactionId, providerId);
      const token = await getAccessToken();

      const { data } = await performJsonRequest({
        fetchImpl,
        providerId,
        url: `${baseUrl}/api/v1/transactions/${encodeURIComponent(txId)}/status`,
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
          "X-API-KEY": apiKey,
        },
      });

      const status = mapZeepayStatus(data?.status || data?.code);
      return {
        providerId,
        countryCode,
        transactionId: String(data?.zeepay_id || txId),
        referenceId: data?.external_transaction_id ?? null,
        status,
        amount: data?.amount !== undefined ? Number(data.amount) : undefined,
        currency: data?.currency || providerRecord.currency,
        updatedAt: new Date().toISOString(),
        failureReason: status === "failed" ? data?.message ?? null : null,
      };
    },

    parseWebhook(input) {
      const { parsedBody, rawString } = parseWebhookInputPayload(input, providerId);

      let signatureVerified = null;
      if (typeof credentials.webhookSecret === "string" && credentials.webhookSecret) {
        const sig =
          getHeaderCaseInsensitive(input.headers, "x-zeepay-signature") ||
          getHeaderCaseInsensitive(input.headers, "x-webhook-signature");
        if (!sig || !verifyHmacSha256Hex(rawString, credentials.webhookSecret, sig)) {
          throw new ConnectorWebhookError(
            providerId,
            "INVALID_WEBHOOK_SIGNATURE",
            "Zeepay webhook HMAC-SHA256 signature verification failed."
          );
        }
        signatureVerified = true;
      }

      const txId = parsedBody.zeepay_id ?? parsedBody.transaction_id;
      const refId = parsedBody.external_transaction_id ?? parsedBody.referenceId;
      if (!txId && !refId) {
        throw new ConnectorWebhookError(
          providerId,
          "INVALID_WEBHOOK_PAYLOAD",
          "Zeepay webhook payload missing zeepay_id or external_transaction_id."
        );
      }

      const status = mapZeepayStatus(parsedBody.status ?? parsedBody.code);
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
        failureReason: status === "failed" ? parsedBody.message ?? null : null,
        rawPayload: parsedBody,
      };
    },
  };
}
