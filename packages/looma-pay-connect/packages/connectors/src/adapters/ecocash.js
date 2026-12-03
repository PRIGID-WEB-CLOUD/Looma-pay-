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

const ECOCASH_ALLOWED_ORIGINS = [
  "https://developers.ecocash.co.zw",
  "https://api.ecocash.co.zw",
  "https://sandbox.ecocash.co.zw",
  "https://api.sasai.global",
];

function mapEcoCashStatus(rawStatus) {
  const s = String(rawStatus ?? "").toUpperCase();
  if (s === "COMPLETED" || s === "SUCCESS" || s === "SUCCEEDED" || s === "00") return "succeeded";
  if (s === "FAILED" || s === "DECLINED" || s === "ERROR") return "failed";
  if (s === "CANCELLED") return "cancelled";
  return "pending";
}

export function createEcoCashConnector(providerRecord, config = {}, options = {}) {
  if (!providerRecord || typeof providerRecord.id !== "string" || typeof providerRecord.country !== "string") {
    throw new ConnectorConfigurationError("unknown", "Valid directory providerRecord is required.");
  }

  const providerId = providerRecord.id;
  const countryCode = providerRecord.country;
  const environment = config.environment === "production" ? "production" : "sandbox";
  const defaultOrigin =
    environment === "production" ? "https://api.ecocash.co.zw" : "https://sandbox.ecocash.co.zw";

  const baseUrl = config.baseUrl
    ? assertAllowlistedBaseUrl(config.baseUrl, ECOCASH_ALLOWED_ORIGINS, providerId)
    : defaultOrigin;

  const credentials = config.credentials || {};
  const apiKey = requireConfigString(credentials.apiKey, "credentials.apiKey", providerId);
  const merchantCode = requireConfigString(credentials.merchantCode, "credentials.merchantCode", providerId);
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
        url: `${baseUrl}/api/v2/payment/instant/c2b/${environment}`,
        method: "POST",
        headers: {
          "X-API-KEY": apiKey,
          "X-Merchant-Code": merchantCode,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          customerMsisdn: phone.digits,
          amount,
          currency,
          reason: input?.description || `Payment ${referenceId}`,
          sourceReference: referenceId,
        }),
      });

      const txId = data?.ecocashReference || data?.transactionId || data?.sourceReference || referenceId;
      return {
        providerId,
        countryCode,
        referenceId,
        providerTransactionId: String(txId),
        status: mapEcoCashStatus(data?.status || "PENDING"),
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
      const merchantPin = requireConfigString(
        credentials.merchantPin,
        "credentials.merchantPin",
        providerId
      );

      const { data } = await performJsonRequest({
        fetchImpl,
        providerId,
        url: `${baseUrl}/api/v2/payment/instant/b2c/${environment}`,
        method: "POST",
        headers: {
          "X-API-KEY": apiKey,
          "X-Merchant-Code": merchantCode,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          destinationMsisdn: phone.digits,
          amount,
          currency,
          reason: input?.reason || `Disbursement ${referenceId}`,
          sourceReference: referenceId,
          merchantPin,
        }),
      });

      const txId = data?.ecocashReference || data?.transactionId || data?.sourceReference || referenceId;
      return {
        providerId,
        countryCode,
        referenceId,
        providerTransactionId: String(txId),
        status: mapEcoCashStatus(data?.status || "PENDING"),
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
        url: `${baseUrl}/api/v1/transaction/c2b/status/${environment}/${encodeURIComponent(txId)}`,
        method: "GET",
        headers: {
          "X-API-KEY": apiKey,
          "X-Merchant-Code": merchantCode,
        },
      });

      const status = mapEcoCashStatus(data?.status);
      return {
        providerId,
        countryCode,
        transactionId: String(data?.ecocashReference || txId),
        referenceId: data?.sourceReference ?? txId,
        status,
        amount: data?.amount !== undefined ? Number(data.amount) : undefined,
        currency: data?.currency || providerRecord.currency,
        updatedAt: new Date().toISOString(),
        failureReason: status === "failed" ? data?.responseMessage ?? null : null,
      };
    },

    parseWebhook(input) {
      const { parsedBody, rawString } = parseWebhookInputPayload(input, providerId);

      let signatureVerified = null;
      if (typeof credentials.webhookSecret === "string" && credentials.webhookSecret) {
        const sig =
          getHeaderCaseInsensitive(input.headers, "x-ecocash-signature") ||
          getHeaderCaseInsensitive(input.headers, "x-webhook-signature");
        if (!sig || !verifyHmacSha256Hex(rawString, credentials.webhookSecret, sig)) {
          throw new ConnectorWebhookError(
            providerId,
            "INVALID_WEBHOOK_SIGNATURE",
            "EcoCash webhook HMAC-SHA256 signature verification failed."
          );
        }
        signatureVerified = true;
      }

      const txId = parsedBody.ecocashReference ?? parsedBody.transactionId ?? parsedBody.clientCorrelator;
      const refId = parsedBody.sourceReference ?? parsedBody.referenceId;
      if (!txId && !refId) {
        throw new ConnectorWebhookError(
          providerId,
          "INVALID_WEBHOOK_PAYLOAD",
          "EcoCash webhook payload missing ecocashReference or sourceReference."
        );
      }

      const status = mapEcoCashStatus(parsedBody.transactionOperationStatus ?? parsedBody.status);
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
        failureReason: status === "failed" ? parsedBody.responseMessage ?? null : null,
        rawPayload: parsedBody,
      };
    },
  };
}
