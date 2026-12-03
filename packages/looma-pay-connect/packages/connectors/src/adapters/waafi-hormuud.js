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

const WAAFI_ALLOWED_ORIGINS = [
  "https://api.waafipay.net",
  "https://sandbox.waafipay.net",
  "https://api.waafi.com",
];

function mapWaafiStatus(responseCode, state) {
  const code = String(responseCode ?? "").trim();
  const s = String(state ?? "").toUpperCase();
  if (code === "2001" || s === "APPROVED" || s === "SUCCESS" || s === "SUCCEEDED") return "succeeded";
  if (s === "DECLINED" || s === "FAILED" || (code && code !== "2001" && code !== "0")) return "failed";
  if (s === "CANCELLED") return "cancelled";
  return "pending";
}

export function createWaafiHormuudConnector(providerRecord, config = {}, options = {}) {
  if (!providerRecord || typeof providerRecord.id !== "string" || typeof providerRecord.country !== "string") {
    throw new ConnectorConfigurationError("unknown", "Valid directory providerRecord is required.");
  }

  const providerId = providerRecord.id;
  const countryCode = providerRecord.country;
  const environment = config.environment === "production" ? "production" : "sandbox";
  const defaultOrigin =
    environment === "production" ? "https://api.waafipay.net" : "https://sandbox.waafipay.net";

  const baseUrl = config.baseUrl
    ? assertAllowlistedBaseUrl(config.baseUrl, WAAFI_ALLOWED_ORIGINS, providerId)
    : defaultOrigin;

  const credentials = config.credentials || {};
  const merchantUid = requireConfigString(credentials.merchantUid, "credentials.merchantUid", providerId);
  const apiUserId = requireConfigString(credentials.apiUserId, "credentials.apiUserId", providerId);
  const apiKey = requireConfigString(credentials.apiKey, "credentials.apiKey", providerId);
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
        url: `${baseUrl}/asm`,
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          schemaVersion: "1.0",
          requestId: referenceId,
          timestamp: new Date().toISOString(),
          channelName: "WEB",
          serviceName: "API_PURCHASE",
          serviceParams: {
            merchantUid,
            apiUserId,
            apiKey,
            paymentMethod: "MWALLET_ACCOUNT",
            payerInfo: {
              accountNo: phone.digits,
            },
            transactionInfo: {
              referenceId,
              invoiceId: referenceId,
              amount,
              currency,
              description: input?.description || `Collection ${referenceId}`,
            },
          },
        }),
      });

      const params = data?.params || {};
      const txId = params?.transactionId || params?.issuerTransactionId || referenceId;
      const status = mapWaafiStatus(data?.responseCode, params?.state);

      return {
        providerId,
        countryCode,
        referenceId,
        providerTransactionId: String(txId),
        status,
        amount,
        currency,
        createdAt: new Date().toISOString(),
        rawStatus: String(params?.state || data?.responseMsg || "PENDING"),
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
        url: `${baseUrl}/asm`,
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          schemaVersion: "1.0",
          requestId: referenceId,
          timestamp: new Date().toISOString(),
          channelName: "WEB",
          serviceName: "API_CREDITACCOUNT",
          serviceParams: {
            merchantUid,
            apiUserId,
            apiKey,
            paymentMethod: "MWALLET_ACCOUNT",
            payerInfo: {
              accountNo: phone.digits,
            },
            transactionInfo: {
              referenceId,
              invoiceId: referenceId,
              amount,
              currency,
              description: input?.reason || `Payout ${referenceId}`,
            },
          },
        }),
      });

      const params = data?.params || {};
      const txId = params?.transactionId || params?.issuerTransactionId || referenceId;
      const status = mapWaafiStatus(data?.responseCode, params?.state);

      return {
        providerId,
        countryCode,
        referenceId,
        providerTransactionId: String(txId),
        status,
        amount,
        currency,
        createdAt: new Date().toISOString(),
        rawStatus: String(params?.state || data?.responseMsg || "PENDING"),
      };
    },

    async getTransactionStatus(transactionId) {
      const txId = assertReferenceId(transactionId, providerId);

      const { data } = await performJsonRequest({
        fetchImpl,
        providerId,
        url: `${baseUrl}/asm`,
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          schemaVersion: "1.0",
          requestId: txId,
          timestamp: new Date().toISOString(),
          channelName: "WEB",
          serviceName: "API_GETTRANSACTIONINFO",
          serviceParams: {
            merchantUid,
            apiUserId,
            apiKey,
            transactionId: txId,
          },
        }),
      });

      const params = data?.params || {};
      const status = mapWaafiStatus(data?.responseCode, params?.state);

      return {
        providerId,
        countryCode,
        transactionId: String(params?.transactionId || txId),
        referenceId: params?.referenceId ?? null,
        status,
        amount: params?.amount !== undefined ? Number(params.amount) : undefined,
        currency: params?.currency || providerRecord.currency,
        updatedAt: new Date().toISOString(),
        failureReason: status === "failed" ? data?.responseMsg ?? null : null,
      };
    },

    parseWebhook(input) {
      const { parsedBody, rawString } = parseWebhookInputPayload(input, providerId);

      let signatureVerified = null;
      if (typeof credentials.webhookSecret === "string" && credentials.webhookSecret) {
        const sig =
          getHeaderCaseInsensitive(input.headers, "x-waafi-signature") ||
          getHeaderCaseInsensitive(input.headers, "x-webhook-signature");
        if (!sig || !verifyHmacSha256Hex(rawString, credentials.webhookSecret, sig)) {
          throw new ConnectorWebhookError(
            providerId,
            "INVALID_WEBHOOK_SIGNATURE",
            "WaafiPay webhook HMAC-SHA256 signature verification failed."
          );
        }
        signatureVerified = true;
      }

      const params = parsedBody.params || parsedBody;
      const txId = params.transactionId ?? params.issuerTransactionId;
      const refId = params.referenceId ?? parsedBody.requestId;
      if (!txId && !refId) {
        throw new ConnectorWebhookError(
          providerId,
          "INVALID_WEBHOOK_PAYLOAD",
          "WaafiPay webhook payload missing transactionId or referenceId."
        );
      }

      const status = mapWaafiStatus(parsedBody.responseCode, params.state ?? params.status);
      return {
        providerId,
        countryCode,
        eventType: status === "succeeded" ? "payment.succeeded" : `payment.${status}`,
        transactionId: txId ? String(txId) : null,
        referenceId: refId ? String(refId) : null,
        providerReceiptNumber: txId ? String(txId) : null,
        status,
        amount: params.amount !== undefined ? Number(params.amount) : undefined,
        currency: params.currency || providerRecord.currency,
        signatureVerified,
        failureReason: status === "failed" ? parsedBody.responseMsg ?? null : null,
        rawPayload: parsedBody,
      };
    },
  };
}
