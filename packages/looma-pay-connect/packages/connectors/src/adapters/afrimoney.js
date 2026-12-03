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

const AFRIMONEY_ALLOWED_ORIGINS = [
  "https://api.afrimoney.com",
  "https://sandbox.afrimoney.com",
  "https://api.africell.com",
];

function mapAfrimoneyStatus(rawStatus) {
  const s = String(rawStatus ?? "").toUpperCase();
  if (s === "SUCCESS" || s === "SUCCEEDED" || s === "COMPLETED" || s === "200" || s === "TS") return "succeeded";
  if (s === "FAILED" || s === "TF" || s === "REJECTED") return "failed";
  if (s === "CANCELLED") return "cancelled";
  return "pending";
}

export function createAfrimoneyConnector(providerRecord, config = {}, options = {}) {
  if (!providerRecord || typeof providerRecord.id !== "string" || typeof providerRecord.country !== "string") {
    throw new ConnectorConfigurationError("unknown", "Valid directory providerRecord is required.");
  }

  const providerId = providerRecord.id;
  const countryCode = providerRecord.country;
  const environment = config.environment === "production" ? "production" : "sandbox";
  const defaultOrigin =
    environment === "production" ? "https://api.afrimoney.com" : "https://sandbox.afrimoney.com";

  const baseUrl = config.baseUrl
    ? assertAllowlistedBaseUrl(config.baseUrl, AFRIMONEY_ALLOWED_ORIGINS, providerId)
    : defaultOrigin;

  const credentials = config.credentials || {};
  const apiKey = requireConfigString(credentials.apiKey, "credentials.apiKey", providerId);
  const merchantId = requireConfigString(credentials.merchantId, "credentials.merchantId", providerId);
  const fetchImpl = options.fetch ?? globalThis.fetch;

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

      const { data } = await performJsonRequest({
        fetchImpl,
        providerId,
        url: `${baseUrl}/v1/merchant/collections`,
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "X-Merchant-Id": merchantId,
          "X-Country": countryCode,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          referenceId,
          subscriberMsisdn: phone.digits,
          amount,
          currency,
          description: input?.description || `Collection ${referenceId}`,
        }),
      });

      const txId = data?.transactionId || data?.afrimoneyReference || referenceId;
      return {
        providerId,
        countryCode,
        referenceId,
        providerTransactionId: String(txId),
        status: mapAfrimoneyStatus(data?.status || "PENDING"),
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
      const pin = requireConfigString(credentials.pin, "credentials.pin", providerId);

      const { data } = await performJsonRequest({
        fetchImpl,
        providerId,
        url: `${baseUrl}/v1/merchant/disbursements`,
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "X-Merchant-Id": merchantId,
          "X-Country": countryCode,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          referenceId,
          recipientMsisdn: phone.digits,
          amount,
          currency,
          pin,
          reason: input?.reason || `Payout ${referenceId}`,
        }),
      });

      const txId = data?.transactionId || data?.afrimoneyReference || referenceId;
      return {
        providerId,
        countryCode,
        referenceId,
        providerTransactionId: String(txId),
        status: mapAfrimoneyStatus(data?.status || "PENDING"),
        amount,
        currency,
        createdAt: new Date().toISOString(),
        rawStatus: String(data?.status || "PENDING"),
      };
    },

    async getTransactionStatus(transactionId) {
      const txId = assertReferenceId(transactionId, providerId);
      const { data } = await performJsonRequest({
        fetchImpl,
        providerId,
        url: `${baseUrl}/v1/merchant/transactions/${encodeURIComponent(txId)}`,
        method: "GET",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "X-Merchant-Id": merchantId,
          "X-Country": countryCode,
        },
      });

      const status = mapAfrimoneyStatus(data?.status);
      return {
        providerId,
        countryCode,
        transactionId: String(data?.transactionId || txId),
        referenceId: data?.referenceId ?? null,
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
          getHeaderCaseInsensitive(input.headers, "x-afrimoney-signature") ||
          getHeaderCaseInsensitive(input.headers, "x-webhook-signature");
        if (!sig || !verifyHmacSha256Hex(rawString, credentials.webhookSecret, sig)) {
          throw new ConnectorWebhookError(
            providerId,
            "INVALID_WEBHOOK_SIGNATURE",
            "Afrimoney webhook HMAC-SHA256 signature verification failed."
          );
        }
        signatureVerified = true;
      }

      const txId = parsedBody.transactionId ?? parsedBody.afrimoneyReference;
      const refId = parsedBody.referenceId ?? parsedBody.externalReference;
      if (!txId && !refId) {
        throw new ConnectorWebhookError(
          providerId,
          "INVALID_WEBHOOK_PAYLOAD",
          "Afrimoney webhook payload missing transactionId or referenceId."
        );
      }

      const status = mapAfrimoneyStatus(parsedBody.status);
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
