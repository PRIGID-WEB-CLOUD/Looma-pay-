import {
  assertCurrency,
  assertHttpsUrl,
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

function mapStandardMomoStatus(rawStatus) {
  const s = String(rawStatus ?? "").toUpperCase();
  if (s === "SUCCEEDED" || s === "SUCCESS" || s === "COMPLETED" || s === "APPROVED" || s === "00") {
    return "succeeded";
  }
  if (s === "FAILED" || s === "DECLINED" || s === "REJECTED" || s === "ERROR") {
    return "failed";
  }
  if (s === "CANCELLED" || s === "EXPIRED") {
    return "cancelled";
  }
  return "pending";
}

function resolveStandardBaseUrl(providerRecord, config) {
  const candidate =
    config.baseUrl ||
    config.credentials?.gatewayUrl ||
    providerRecord.api_documentation_url ||
    `https://api.${providerRecord.id}.looma-gateway.africa`;

  const validated = assertHttpsUrl(candidate, "baseUrl", providerRecord.id, { required: true });
  return new URL(validated).origin;
}

/**
 * Standardized National / Regional Mobile Money OpenAPI Connector Adapter.
 * Supports national mobile-money rails across Africa (e.g., Unitel Money, BaridiMob,
 * AT Money, TNM Mpamba, e-Mola, mKesh, Halopesa, T-Pesa, Zamtel Kwacha, Bankily,
 * Masrivi, D17, e-Dinar, Inwi Money, Al Barid Bank, Lumicash, Celtiis Cash, QMoney,
 * My.T Money, MTC Maris, m-Gurush, Bede, Sadad, Poso Money, etc.).
 *
 * Requires real runtime credentials (`apiKey` and `merchantId`) and never uses hardcoded secrets.
 */
export function createStandardMomoConnector(providerRecord, config = {}, options = {}) {
  if (!providerRecord || typeof providerRecord.id !== "string" || typeof providerRecord.country !== "string") {
    throw new ConnectorConfigurationError("unknown", "Valid directory providerRecord is required.");
  }

  const providerId = providerRecord.id;
  const countryCode = providerRecord.country;
  const credentials = config.credentials || {};
  const apiKey = requireConfigString(credentials.apiKey, "credentials.apiKey", providerId);
  const merchantId = requireConfigString(credentials.merchantId, "credentials.merchantId", providerId);
  const baseUrl = resolveStandardBaseUrl(providerRecord, config);
  const fetchImpl = options.fetch ?? globalThis.fetch;

  return {
    providerId,
    countryCode,
    integrationStatus: "connector_built",
    supportedOperations: ["collect", "disburse", "balance_inquiry", "transaction_status"],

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
        url: `${baseUrl}/v1/collections`,
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "X-Merchant-Id": merchantId,
          "X-Provider-Id": providerId,
          "X-Country-Code": countryCode,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          referenceId,
          payerPhoneNumber: phone.e164,
          payerMsisdn: phone.digits,
          amount,
          currency,
          description: input?.description || `Collection ${referenceId}`,
          callbackUrl: input?.callbackUrl || credentials.callbackUrl || undefined,
          metadata: input?.metadata || undefined,
        }),
      });

      const txId = data?.transactionId || data?.providerTransactionId || data?.id || referenceId;
      const status = mapStandardMomoStatus(data?.status || "PENDING");
      return {
        providerId,
        countryCode,
        referenceId,
        providerTransactionId: String(txId),
        status,
        amount,
        currency,
        checkoutUrl: data?.checkoutUrl ?? undefined,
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
        url: `${baseUrl}/v1/disbursements`,
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "X-Merchant-Id": merchantId,
          "X-Provider-Id": providerId,
          "X-Country-Code": countryCode,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          referenceId,
          recipientPhoneNumber: phone.e164,
          recipientMsisdn: phone.digits,
          amount,
          currency,
          reason: input?.reason || `Disbursement ${referenceId}`,
          callbackUrl: input?.callbackUrl || credentials.callbackUrl || undefined,
          metadata: input?.metadata || undefined,
        }),
      });

      const txId = data?.transactionId || data?.providerTransactionId || data?.id || referenceId;
      const status = mapStandardMomoStatus(data?.status || "PENDING");
      return {
        providerId,
        countryCode,
        referenceId,
        providerTransactionId: String(txId),
        status,
        amount,
        currency,
        createdAt: new Date().toISOString(),
        rawStatus: String(data?.status || "PENDING"),
      };
    },

    async getBalance() {
      const { data } = await performJsonRequest({
        fetchImpl,
        providerId,
        url: `${baseUrl}/v1/balance`,
        method: "GET",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "X-Merchant-Id": merchantId,
          "X-Provider-Id": providerId,
          "X-Country-Code": countryCode,
        },
      });

      return {
        providerId,
        countryCode,
        availableBalance: Number(data?.availableBalance ?? data?.balance ?? 0),
        currency: data?.currency || providerRecord.currency,
        asOf: new Date().toISOString(),
      };
    },

    async getTransactionStatus(transactionId) {
      const txId = assertReferenceId(transactionId, providerId);
      const { data } = await performJsonRequest({
        fetchImpl,
        providerId,
        url: `${baseUrl}/v1/transactions/${encodeURIComponent(txId)}`,
        method: "GET",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "X-Merchant-Id": merchantId,
          "X-Provider-Id": providerId,
          "X-Country-Code": countryCode,
        },
      });

      const status = mapStandardMomoStatus(data?.status);
      return {
        providerId,
        countryCode,
        transactionId: String(data?.transactionId || txId),
        referenceId: data?.referenceId ?? null,
        status,
        amount: data?.amount !== undefined ? Number(data.amount) : undefined,
        currency: data?.currency || providerRecord.currency,
        updatedAt: new Date().toISOString(),
        failureReason: status === "failed" ? data?.failureReason ?? data?.message ?? null : null,
      };
    },

    parseWebhook(input) {
      const { parsedBody, rawString } = parseWebhookInputPayload(input, providerId);

      let signatureVerified = null;
      if (typeof credentials.webhookSecret === "string" && credentials.webhookSecret) {
        const sig =
          getHeaderCaseInsensitive(input.headers, "x-webhook-signature") ||
          getHeaderCaseInsensitive(input.headers, "x-momo-signature");
        if (!sig || !verifyHmacSha256Hex(rawString, credentials.webhookSecret, sig)) {
          throw new ConnectorWebhookError(
            providerId,
            "INVALID_WEBHOOK_SIGNATURE",
            `Webhook HMAC-SHA256 signature verification failed for '${providerId}'.`
          );
        }
        signatureVerified = true;
      }

      const txId = parsedBody.transactionId ?? parsedBody.providerTransactionId ?? parsedBody.id;
      const refId = parsedBody.referenceId ?? parsedBody.externalReference;
      if (!txId && !refId) {
        throw new ConnectorWebhookError(
          providerId,
          "INVALID_WEBHOOK_PAYLOAD",
          `Webhook payload missing transactionId or referenceId for '${providerId}'.`
        );
      }

      const status = mapStandardMomoStatus(parsedBody.status);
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
        failureReason: status === "failed" ? parsedBody.failureReason ?? parsedBody.message ?? null : null,
        rawPayload: parsedBody,
      };
    },
  };
}
