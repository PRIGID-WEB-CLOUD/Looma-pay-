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

const WIZALL_ALLOWED_ORIGINS = [
  "https://api.wizall.com",
  "https://sandbox.wizall.com",
];

function mapWizallStatus(rawStatus) {
  const s = String(rawStatus ?? "").toUpperCase();
  if (s === "VALIDATED" || s === "SUCCESS" || s === "SUCCEEDED" || s === "COMPLETED" || s === "200") return "succeeded";
  if (s === "FAILED" || s === "REJECTED" || s === "ERROR") return "failed";
  if (s === "CANCELLED") return "cancelled";
  return "pending";
}

export function createWizallConnector(providerRecord, config = {}, options = {}) {
  if (!providerRecord || typeof providerRecord.id !== "string" || typeof providerRecord.country !== "string") {
    throw new ConnectorConfigurationError("unknown", "Valid directory providerRecord is required.");
  }

  const providerId = providerRecord.id;
  const countryCode = providerRecord.country;
  const environment = config.environment === "production" ? "production" : "sandbox";
  const defaultOrigin =
    environment === "production" ? "https://api.wizall.com" : "https://sandbox.wizall.com";

  const baseUrl = config.baseUrl
    ? assertAllowlistedBaseUrl(config.baseUrl, WIZALL_ALLOWED_ORIGINS, providerId)
    : defaultOrigin;

  const credentials = config.credentials || {};
  const clientId = requireConfigString(credentials.clientId, "credentials.clientId", providerId);
  const clientSecret = requireConfigString(credentials.clientSecret, "credentials.clientSecret", providerId);
  const merchantCode = requireConfigString(credentials.merchantCode, "credentials.merchantCode", providerId);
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
      url: `${baseUrl}/token/`,
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: "client_credentials",
      }),
    });

    if (!data?.access_token) {
      throw new ConnectorConfigurationError(
        providerId,
        "Wizall Money OAuth response did not include access_token."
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
        url: `${baseUrl}/merchant/cashin/`,
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          country: countryCode.toLowerCase(),
          merchant_code: merchantCode,
          client_msisdn: phone.national,
          amount,
          currency,
          external_id: referenceId,
          description: input?.description || `Payment ${referenceId}`,
        }),
      });

      const txId = data?.transaction_id || data?.id || referenceId;
      return {
        providerId,
        countryCode,
        referenceId,
        providerTransactionId: String(txId),
        status: mapWizallStatus(data?.status || "PENDING"),
        amount,
        currency,
        createdAt: new Date().toISOString(),
        rawStatus: String(data?.status || "PENDING"),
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
        url: `${baseUrl}/merchant/cashout/`,
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          country: countryCode.toLowerCase(),
          merchant_code: merchantCode,
          receiver_msisdn: phone.national,
          amount,
          currency,
          external_id: referenceId,
          description: input?.reason || `Payout ${referenceId}`,
        }),
      });

      const txId = data?.transaction_id || data?.id || referenceId;
      return {
        providerId,
        countryCode,
        referenceId,
        providerTransactionId: String(txId),
        status: mapWizallStatus(data?.status || "PENDING"),
        amount,
        currency,
        createdAt: new Date().toISOString(),
        rawStatus: String(data?.status || "PENDING"),
      };
    },

    async getTransactionStatus(transactionId) {
      const txId = assertReferenceId(transactionId, providerId);
      const token = await getAccessToken();

      const { data } = await performJsonRequest({
        fetchImpl,
        providerId,
        url: `${baseUrl}/merchant/transactions/${encodeURIComponent(txId)}/`,
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      const status = mapWizallStatus(data?.status);
      return {
        providerId,
        countryCode,
        transactionId: String(data?.transaction_id || txId),
        referenceId: data?.external_id ?? null,
        status,
        amount: data?.amount !== undefined ? Number(data.amount) : undefined,
        currency: data?.currency || providerRecord.currency,
        updatedAt: new Date().toISOString(),
        failureReason: status === "failed" ? data?.error_message ?? null : null,
      };
    },

    parseWebhook(input) {
      const { parsedBody, rawString } = parseWebhookInputPayload(input, providerId);

      let signatureVerified = null;
      if (typeof credentials.webhookSecret === "string" && credentials.webhookSecret) {
        const sig =
          getHeaderCaseInsensitive(input.headers, "x-wizall-signature") ||
          getHeaderCaseInsensitive(input.headers, "x-webhook-signature");
        if (!sig || !verifyHmacSha256Hex(rawString, credentials.webhookSecret, sig)) {
          throw new ConnectorWebhookError(
            providerId,
            "INVALID_WEBHOOK_SIGNATURE",
            "Wizall Money webhook HMAC-SHA256 signature verification failed."
          );
        }
        signatureVerified = true;
      }

      const txId = parsedBody.transaction_id ?? parsedBody.id;
      const refId = parsedBody.external_id ?? parsedBody.referenceId;
      if (!txId && !refId) {
        throw new ConnectorWebhookError(
          providerId,
          "INVALID_WEBHOOK_PAYLOAD",
          "Wizall Money webhook payload missing transaction_id or external_id."
        );
      }

      const status = mapWizallStatus(parsedBody.status);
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
        failureReason: status === "failed" ? parsedBody.error_message ?? null : null,
        rawPayload: parsedBody,
      };
    },
  };
}
