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

const MOOV_ALLOWED_ORIGINS = [
  "https://api.moov-africa.com",
  "https://sandbox.moov-africa.com",
  "https://api.flooz.tg",
  "https://api.eandmoney.eg",
];

function mapMoovStatus(rawStatus) {
  const s = String(rawStatus ?? "").toUpperCase();
  if (s === "0" || s === "SUCCESS" || s === "SUCCEEDED" || s === "COMPLETED") {
    return "succeeded";
  }
  if (s === "FAILED" || s === "ERROR" || s === "REJECTED") return "failed";
  if (s === "CANCELLED") return "cancelled";
  if (s === "EXPIRED") return "expired";
  return "processing";
}

export function createMoovMoneyConnector(providerRecord, config = {}, options = {}) {
  if (!providerRecord || typeof providerRecord.id !== "string" || typeof providerRecord.country !== "string") {
    throw new ConnectorConfigurationError("unknown", "Valid directory providerRecord is required.");
  }

  const providerId = providerRecord.id;
  const countryCode = providerRecord.country;
  const environment = config.environment === "production" ? "production" : "sandbox";
  const defaultOrigin =
    environment === "production"
      ? "https://api.moov-africa.com"
      : "https://sandbox.moov-africa.com";

  const baseUrl = config.baseUrl
    ? assertAllowlistedBaseUrl(config.baseUrl, MOOV_ALLOWED_ORIGINS, providerId)
    : defaultOrigin;

  const credentials = config.credentials || {};
  const merchantId = requireConfigString(credentials.merchantId, "credentials.merchantId", providerId);
  const apiKey = requireConfigString(credentials.apiKey, "credentials.apiKey", providerId);
  const apiSecret = requireConfigString(credentials.apiSecret, "credentials.apiSecret", providerId);

  const fetchImpl = options.fetch ?? globalThis.fetch;
  const basicAuth = Buffer.from(`${apiKey}:${apiSecret}`, "utf8").toString("base64");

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
        url: `${baseUrl}/v1/merchants/${encodeURIComponent(merchantId)}/collections`,
        method: "POST",
        headers: {
          Authorization: `Basic ${basicAuth}`,
          "X-Moov-Country": countryCode,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          referenceId,
          amount,
          currency,
          subscriberMsisdn: phone.digits,
          description:
            typeof input?.description === "string" && input.description.trim()
              ? input.description.trim()
              : `Collection ${referenceId}`,
        }),
      });

      return {
        providerId,
        countryCode,
        referenceId,
        providerTransactionId: data?.transactionId ?? data?.txId ?? null,
        status: mapMoovStatus(data?.status ?? "PENDING"),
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

      const { data } = await performJsonRequest({
        fetchImpl,
        providerId,
        url: `${baseUrl}/v1/merchants/${encodeURIComponent(merchantId)}/disbursements`,
        method: "POST",
        headers: {
          Authorization: `Basic ${basicAuth}`,
          "X-Moov-Country": countryCode,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          referenceId,
          amount,
          currency,
          recipientMsisdn: phone.digits,
          reason:
            typeof input?.reason === "string" && input.reason.trim()
              ? input.reason.trim()
              : `Payout ${referenceId}`,
        }),
      });

      return {
        providerId,
        countryCode,
        referenceId,
        providerTransactionId: data?.transactionId ?? data?.txId ?? null,
        status: mapMoovStatus(data?.status ?? "PENDING"),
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
        url: `${baseUrl}/v1/merchants/${encodeURIComponent(merchantId)}/transactions/${encodeURIComponent(txId)}`,
        method: "GET",
        headers: {
          Authorization: `Basic ${basicAuth}`,
          "X-Moov-Country": countryCode,
        },
      });

      const status = mapMoovStatus(data?.status);
      return {
        providerId,
        countryCode,
        transactionId: data?.transactionId || txId,
        referenceId: data?.referenceId ?? txId,
        status,
        amount: data?.amount !== undefined ? Number(data.amount) : undefined,
        currency: data?.currency || providerRecord.currency,
        updatedAt: data?.updatedAt || new Date().toISOString(),
        failureReason: status === "failed" ? data?.message ?? null : null,
      };
    },

    parseWebhook(input) {
      const { parsedBody, rawString } = parseWebhookInputPayload(input, providerId);

      let signatureVerified = null;
      if (typeof credentials.webhookSecret === "string" && credentials.webhookSecret) {
        const sig =
          getHeaderCaseInsensitive(input.headers, "x-moov-signature") ||
          getHeaderCaseInsensitive(input.headers, "x-webhook-signature");
        if (!sig || !verifyHmacSha256Hex(rawString, credentials.webhookSecret, sig)) {
          throw new ConnectorWebhookError(
            providerId,
            "INVALID_WEBHOOK_SIGNATURE",
            "Moov Money webhook HMAC-SHA256 verification failed."
          );
        }
        signatureVerified = true;
      }

      const txId = parsedBody.transactionId ?? parsedBody.txId;
      const refId = parsedBody.referenceId ?? parsedBody.externalReference;
      if (!txId && !refId) {
        throw new ConnectorWebhookError(
          providerId,
          "INVALID_WEBHOOK_PAYLOAD",
          "Moov Money webhook payload missing transactionId or referenceId."
        );
      }

      const status = mapMoovStatus(parsedBody.status);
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
