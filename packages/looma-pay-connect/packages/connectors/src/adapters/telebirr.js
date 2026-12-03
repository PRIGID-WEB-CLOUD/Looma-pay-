import {
  assertAllowlistedBaseUrl,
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

const TELEBIRR_ALLOWED_ORIGINS = [
  "https://developerportal.ethiotelebirr.et",
  "https://api.ethiotelebirr.et",
  "https://app.ethiotelebirr.et",
];

function mapTelebirrStatus(rawStatus) {
  const s = String(rawStatus ?? "").toUpperCase();
  if (s === "PAY_SUCCESS" || s === "COMPLETED" || s === "SUCCESS" || s === "0") {
    return "succeeded";
  }
  if (s === "PAY_FAILED" || s === "FAILED") return "failed";
  if (s === "PAY_CANCELLED" || s === "CANCELLED") return "cancelled";
  if (s === "EXPIRED") return "expired";
  return "processing";
}

export function createTelebirrConnector(providerRecord, config = {}, options = {}) {
  if (!providerRecord || typeof providerRecord.id !== "string" || typeof providerRecord.country !== "string") {
    throw new ConnectorConfigurationError("unknown", "Valid directory providerRecord is required.");
  }

  const providerId = providerRecord.id;
  const countryCode = providerRecord.country;
  const environment = config.environment === "production" ? "production" : "sandbox";
  const defaultOrigin =
    environment === "production"
      ? "https://api.ethiotelebirr.et"
      : "https://developerportal.ethiotelebirr.et";

  const baseUrl = config.baseUrl
    ? assertAllowlistedBaseUrl(config.baseUrl, TELEBIRR_ALLOWED_ORIGINS, providerId)
    : defaultOrigin;

  const credentials = config.credentials || {};
  const fabricAppId = requireConfigString(credentials.fabricAppId, "credentials.fabricAppId", providerId);
  const appSecret = requireConfigString(credentials.appSecret, "credentials.appSecret", providerId);
  const merchantAppId = requireConfigString(credentials.merchantAppId, "credentials.merchantAppId", providerId);
  const merchantCode = requireConfigString(credentials.merchantCode, "credentials.merchantCode", providerId);

  const fetchImpl = options.fetch ?? globalThis.fetch;
  let tokenCache = null;

  async function getFabricToken() {
    const now = Date.now();
    if (tokenCache && tokenCache.expiresAt > now + 30_000) {
      return tokenCache.token;
    }

    const { data } = await performJsonRequest({
      fetchImpl,
      providerId,
      url: `${baseUrl}/payment/v1/token`,
      method: "POST",
      headers: {
        "X-APP-Key": fabricAppId,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ appSecret }),
    });

    if (!data?.token) {
      throw new ConnectorConfigurationError(
        providerId,
        "Telebirr Fabric authentication did not return a token."
      );
    }

    tokenCache = {
      token: data.token,
      expiresAt: now + 3300_000,
    };
    return tokenCache.token;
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
      const notifyUrl = assertHttpsUrl(
        input?.callbackUrl ?? credentials.notifyUrl,
        "callbackUrl",
        providerId,
        { required: true }
      );

      let payerMsisdn = null;
      if (input?.payerPhoneNumber) {
        payerMsisdn = normalizePhoneForProvider(
          input.payerPhoneNumber,
          countryCode,
          providerId,
          "payerPhoneNumber"
        ).digits;
      }

      const token = await getFabricToken();
      const { data } = await performJsonRequest({
        fetchImpl,
        providerId,
        url: `${baseUrl}/payment/v1/merchant/preOrder`,
        method: "POST",
        headers: {
          "X-APP-Key": fabricAppId,
          Authorization: token,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          timestamp: String(Math.floor(Date.now() / 1000)),
          nonce_str: referenceId.replace(/[^a-zA-Z0-9]/g, ""),
          method: "payment.preorder",
          version: "1.0",
          biz_content: {
            notify_url: notifyUrl,
            appid: merchantAppId,
            merch_code: merchantCode,
            merch_order_id: referenceId,
            trade_type: "Checkout",
            title:
              typeof input?.description === "string" && input.description.trim()
                ? input.description.trim()
                : `Order ${referenceId}`,
            total_amount: String(amount),
            trans_currency: currency,
            ...(payerMsisdn ? { consumer_id: payerMsisdn } : {}),
          },
        }),
      });

      const biz = data?.biz_content || data || {};
      return {
        providerId,
        countryCode,
        referenceId,
        providerTransactionId: biz.prepay_id ?? data?.prepay_id ?? null,
        status: mapTelebirrStatus(data?.result ?? "PROCESSING"),
        amount,
        currency,
        createdAt: new Date().toISOString(),
        rawStatus: String(data?.result || data?.code || "PROCESSING"),
        checkoutUrl: biz.toPayUrl ?? null,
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

      const token = await getFabricToken();
      const { data } = await performJsonRequest({
        fetchImpl,
        providerId,
        url: `${baseUrl}/payment/v1/merchant/disburse`,
        method: "POST",
        headers: {
          "X-APP-Key": fabricAppId,
          Authorization: token,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          timestamp: String(Math.floor(Date.now() / 1000)),
          method: "payment.b2c",
          version: "1.0",
          biz_content: {
            appid: merchantAppId,
            merch_code: merchantCode,
            merch_order_id: referenceId,
            receiver_identifier: phone.digits,
            amount: String(amount),
            currency,
            remark:
              typeof input?.reason === "string" && input.reason.trim()
                ? input.reason.trim()
                : `Payout ${referenceId}`,
          },
        }),
      });

      const biz = data?.biz_content || data || {};
      return {
        providerId,
        countryCode,
        referenceId,
        providerTransactionId: biz.payment_order_id ?? data?.transactionId ?? null,
        status: mapTelebirrStatus(biz.order_status ?? data?.result ?? "PROCESSING"),
        amount,
        currency,
        createdAt: new Date().toISOString(),
        rawStatus: String(biz.order_status || data?.result || "PROCESSING"),
      };
    },

    async getTransactionStatus(transactionId) {
      const txId = assertReferenceId(transactionId, providerId);
      const token = await getFabricToken();

      const { data } = await performJsonRequest({
        fetchImpl,
        providerId,
        url: `${baseUrl}/payment/v1/merchant/queryOrder`,
        method: "POST",
        headers: {
          "X-APP-Key": fabricAppId,
          Authorization: token,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          timestamp: String(Math.floor(Date.now() / 1000)),
          method: "payment.queryorder",
          version: "1.0",
          biz_content: {
            appid: merchantAppId,
            merch_code: merchantCode,
            merch_order_id: txId,
          },
        }),
      });

      const biz = data?.biz_content || data || {};
      const status = mapTelebirrStatus(biz.order_status ?? data?.result);
      return {
        providerId,
        countryCode,
        transactionId: biz.payment_order_id || txId,
        referenceId: biz.merch_order_id || txId,
        status,
        amount: biz.total_amount !== undefined ? Number(biz.total_amount) : undefined,
        currency: biz.trans_currency || providerRecord.currency,
        updatedAt: new Date().toISOString(),
        failureReason: status === "failed" ? data?.msg ?? null : null,
      };
    },

    parseWebhook(input) {
      const { parsedBody, rawString } = parseWebhookInputPayload(input, providerId);

      let signatureVerified = null;
      if (typeof credentials.webhookSecret === "string" && credentials.webhookSecret) {
        const sig =
          getHeaderCaseInsensitive(input.headers, "x-telebirr-signature") ||
          getHeaderCaseInsensitive(input.headers, "x-webhook-signature");
        if (!sig || !verifyHmacSha256Hex(rawString, credentials.webhookSecret, sig)) {
          throw new ConnectorWebhookError(
            providerId,
            "INVALID_WEBHOOK_SIGNATURE",
            "Telebirr webhook signature verification failed."
          );
        }
        signatureVerified = true;
      }

      const refId = parsedBody.merch_order_id ?? parsedBody.referenceId;
      const txId = parsedBody.payment_order_id ?? parsedBody.trans_id ?? parsedBody.transactionId;
      if (!refId && !txId) {
        throw new ConnectorWebhookError(
          providerId,
          "INVALID_WEBHOOK_PAYLOAD",
          "Telebirr webhook payload missing merch_order_id or payment_order_id."
        );
      }

      const status = mapTelebirrStatus(parsedBody.trade_status ?? parsedBody.order_status);
      return {
        providerId,
        countryCode,
        eventType: status === "succeeded" ? "payment.succeeded" : `payment.${status}`,
        transactionId: txId ? String(txId) : null,
        referenceId: refId ? String(refId) : null,
        providerReceiptNumber: txId ? String(txId) : null,
        status,
        amount:
          parsedBody.total_amount !== undefined
            ? Number(parsedBody.total_amount)
            : undefined,
        currency: parsedBody.trans_currency || providerRecord.currency,
        signatureVerified,
        failureReason: status === "failed" ? parsedBody.msg ?? null : null,
        rawPayload: parsedBody,
      };
    },
  };
}
