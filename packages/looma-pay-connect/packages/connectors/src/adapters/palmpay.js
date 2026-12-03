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

const PALMPAY_ALLOWED_ORIGINS = [
  "https://open-gw-daily.palmpay-inc.com",
  "https://open-gw-prod.palmpay-inc.com",
  "https://api.palmpay.com",
];

function mapPalmPayStatus(orderStatus) {
  const s = String(orderStatus ?? "").toUpperCase();
  if (s === "2" || s === "SUCCESS" || s === "SUCCEEDED" || s === "COMPLETED") return "succeeded";
  if (s === "3" || s === "FAILED" || s === "FAIL") return "failed";
  if (s === "4" || s === "CANCELLED" || s === "CLOSED") return "cancelled";
  return "pending";
}

export function createPalmPayConnector(providerRecord, config = {}, options = {}) {
  if (!providerRecord || typeof providerRecord.id !== "string" || typeof providerRecord.country !== "string") {
    throw new ConnectorConfigurationError("unknown", "Valid directory providerRecord is required.");
  }

  const providerId = providerRecord.id;
  const countryCode = providerRecord.country;
  const environment = config.environment === "production" ? "production" : "sandbox";
  const defaultOrigin =
    environment === "production"
      ? "https://open-gw-prod.palmpay-inc.com"
      : "https://open-gw-daily.palmpay-inc.com";

  const baseUrl = config.baseUrl
    ? assertAllowlistedBaseUrl(config.baseUrl, PALMPAY_ALLOWED_ORIGINS, providerId)
    : defaultOrigin;

  const credentials = config.credentials || {};
  const appId = requireConfigString(credentials.appId, "credentials.appId", providerId);
  const merchantId = requireConfigString(credentials.merchantId, "credentials.merchantId", providerId);
  const apiKey = requireConfigString(credentials.apiKey, "credentials.apiKey", providerId);
  const fetchImpl = options.fetch ?? globalThis.fetch;

  function signPayload(payloadObj) {
    const raw = JSON.stringify(payloadObj);
    return crypto.createHmac("sha256", apiKey).update(raw, "utf8").digest("hex");
  }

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

      const payload = {
        requestTime: Date.now(),
        version: "V2.0",
        nonceStr: crypto.randomUUID().replace(/-/g, ""),
        orderId: referenceId,
        amount: Math.round(amount * 100),
        currency,
        customerMobileNo: phone.e164,
        title: (input?.description || `Order ${referenceId}`).slice(0, 50),
        notifyUrl: input?.callbackUrl || credentials.notifyUrl || undefined,
      };

      const { data } = await performJsonRequest({
        fetchImpl,
        providerId,
        url: `${baseUrl}/api/v2/payment/merchant/createorder`,
        method: "POST",
        headers: {
          Authorization: `Bearer ${appId}`,
          CountryCode: countryCode,
          "X-Merchant-Id": merchantId,
          Signature: signPayload(payload),
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      const respData = data?.data || data;
      const txId = respData?.orderNo || respData?.orderId || referenceId;
      return {
        providerId,
        countryCode,
        referenceId,
        providerTransactionId: String(txId),
        status: mapPalmPayStatus(respData?.orderStatus ?? "1"),
        amount,
        currency,
        checkoutUrl: respData?.checkoutUrl ?? undefined,
        createdAt: new Date().toISOString(),
        rawStatus: String(respData?.orderStatus ?? "PENDING"),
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

      const payload = {
        requestTime: Date.now(),
        version: "V2.0",
        nonceStr: crypto.randomUUID().replace(/-/g, ""),
        orderId: referenceId,
        amount: Math.round(amount * 100),
        currency,
        payeePhoneNo: phone.e164,
        remark: input?.reason || `Payout ${referenceId}`,
      };

      const { data } = await performJsonRequest({
        fetchImpl,
        providerId,
        url: `${baseUrl}/api/v2/merchant/payment/payout`,
        method: "POST",
        headers: {
          Authorization: `Bearer ${appId}`,
          CountryCode: countryCode,
          "X-Merchant-Id": merchantId,
          Signature: signPayload(payload),
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      const respData = data?.data || data;
      const txId = respData?.orderNo || respData?.orderId || referenceId;
      return {
        providerId,
        countryCode,
        referenceId,
        providerTransactionId: String(txId),
        status: mapPalmPayStatus(respData?.orderStatus ?? "1"),
        amount,
        currency,
        createdAt: new Date().toISOString(),
        rawStatus: String(respData?.orderStatus ?? "PENDING"),
      };
    },

    async getBalance() {
      const payload = {
        requestTime: Date.now(),
        version: "V2.0",
        nonceStr: crypto.randomUUID().replace(/-/g, ""),
        merchantId,
      };

      const { data } = await performJsonRequest({
        fetchImpl,
        providerId,
        url: `${baseUrl}/api/v2/merchant/account/queryBalance`,
        method: "POST",
        headers: {
          Authorization: `Bearer ${appId}`,
          CountryCode: countryCode,
          "X-Merchant-Id": merchantId,
          Signature: signPayload(payload),
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      const respData = data?.data || data;
      const availableMinor = Number(respData?.availableBalance ?? respData?.balance ?? 0);
      return {
        providerId,
        countryCode,
        availableBalance: availableMinor / 100,
        currency: respData?.currency || providerRecord.currency,
        asOf: new Date().toISOString(),
      };
    },

    async getTransactionStatus(transactionId) {
      const txId = assertReferenceId(transactionId, providerId);
      const payload = {
        requestTime: Date.now(),
        version: "V2.0",
        nonceStr: crypto.randomUUID().replace(/-/g, ""),
        orderNo: txId,
      };

      const { data } = await performJsonRequest({
        fetchImpl,
        providerId,
        url: `${baseUrl}/api/v2/payment/merchant/queryOrderStatus`,
        method: "POST",
        headers: {
          Authorization: `Bearer ${appId}`,
          CountryCode: countryCode,
          "X-Merchant-Id": merchantId,
          Signature: signPayload(payload),
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      const respData = data?.data || data;
      const status = mapPalmPayStatus(respData?.orderStatus);
      return {
        providerId,
        countryCode,
        transactionId: String(respData?.orderNo || txId),
        referenceId: respData?.orderId ?? null,
        status,
        amount: respData?.amount !== undefined ? Number(respData.amount) / 100 : undefined,
        currency: respData?.currency || providerRecord.currency,
        updatedAt: new Date().toISOString(),
        failureReason: status === "failed" ? data?.respMsg ?? null : null,
      };
    },

    parseWebhook(input) {
      const { parsedBody, rawString } = parseWebhookInputPayload(input, providerId);

      let signatureVerified = null;
      if (typeof credentials.webhookSecret === "string" && credentials.webhookSecret) {
        const sig =
          getHeaderCaseInsensitive(input.headers, "x-palmpay-signature") ||
          getHeaderCaseInsensitive(input.headers, "signature") ||
          getHeaderCaseInsensitive(input.headers, "x-webhook-signature");
        if (!sig || !verifyHmacSha256Hex(rawString, credentials.webhookSecret, sig)) {
          throw new ConnectorWebhookError(
            providerId,
            "INVALID_WEBHOOK_SIGNATURE",
            "PalmPay webhook HMAC-SHA256 signature verification failed."
          );
        }
        signatureVerified = true;
      }

      const txId = parsedBody.orderNo ?? parsedBody.transactionId;
      const refId = parsedBody.orderId ?? parsedBody.referenceId;
      if (!txId && !refId) {
        throw new ConnectorWebhookError(
          providerId,
          "INVALID_WEBHOOK_PAYLOAD",
          "PalmPay webhook payload missing orderNo or orderId."
        );
      }

      const status = mapPalmPayStatus(parsedBody.orderStatus ?? parsedBody.status);
      return {
        providerId,
        countryCode,
        eventType: status === "succeeded" ? "payment.succeeded" : `payment.${status}`,
        transactionId: txId ? String(txId) : null,
        referenceId: refId ? String(refId) : null,
        providerReceiptNumber: txId ? String(txId) : null,
        status,
        amount: parsedBody.amount !== undefined ? Number(parsedBody.amount) / 100 : undefined,
        currency: parsedBody.currency || providerRecord.currency,
        signatureVerified,
        failureReason: status === "failed" ? parsedBody.errorMsg ?? null : null,
        rawPayload: parsedBody,
      };
    },
  };
}
