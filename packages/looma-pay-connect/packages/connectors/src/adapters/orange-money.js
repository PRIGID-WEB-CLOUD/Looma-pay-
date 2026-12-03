import {
  assertAllowlistedBaseUrl,
  assertCurrency,
  assertHttpsUrl,
  assertPositiveAmount,
  assertReferenceId,
  ConnectorConfigurationError,
  ConnectorUnsupportedOperationError,
  ConnectorValidationError,
  ConnectorWebhookError,
  parseWebhookInputPayload,
  performJsonRequest,
  requireConfigString,
} from "../errors.js";

const ORANGE_ALLOWED_ORIGINS = ["https://api.orange.com"];

function mapOrangeStatus(rawStatus) {
  const s = String(rawStatus || "").toUpperCase();
  if (s === "SUCCESS" || s === "SUCCEEDED") return "succeeded";
  if (s === "FAILED") return "failed";
  if (s === "EXPIRED") return "expired";
  return "pending";
}

export function createOrangeMoneyConnector(providerRecord, config = {}, options = {}) {
  if (!providerRecord || typeof providerRecord.id !== "string" || typeof providerRecord.country !== "string") {
    throw new ConnectorConfigurationError("unknown", "Valid directory providerRecord is required.");
  }

  const providerId = providerRecord.id;
  const countryCode = providerRecord.country;
  const environment = config.environment === "production" ? "production" : "sandbox";

  const baseUrl = config.baseUrl
    ? assertAllowlistedBaseUrl(config.baseUrl, ORANGE_ALLOWED_ORIGINS, providerId)
    : "https://api.orange.com";

  const credentials = config.credentials || {};
  const clientId = requireConfigString(credentials.clientId, "credentials.clientId", providerId);
  const clientSecret = requireConfigString(credentials.clientSecret, "credentials.clientSecret", providerId);
  const merchantKey = requireConfigString(credentials.merchantKey, "credentials.merchantKey", providerId);

  // Derive path slug dynamically from environment / directory country code unless caller specifies countrySlug
  const envSlug =
    environment === "sandbox"
      ? "dev"
      : (typeof credentials.countrySlug === "string" && credentials.countrySlug.trim()
          ? credentials.countrySlug.trim().toLowerCase()
          : countryCode.toLowerCase());

  const fetchImpl = options.fetch ?? globalThis.fetch;
  let tokenCache = null;

  async function getAccessToken() {
    const now = Date.now();
    if (tokenCache && tokenCache.expiresAt > now + 30_000) {
      return tokenCache.accessToken;
    }

    const basic = Buffer.from(`${clientId}:${clientSecret}`, "utf8").toString("base64");
    const { data } = await performJsonRequest({
      fetchImpl,
      providerId,
      url: `${baseUrl}/oauth/v3/token`,
      method: "POST",
      headers: {
        Authorization: `Basic ${basic}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: "grant_type=client_credentials",
    });

    if (!data?.access_token) {
      throw new ConnectorConfigurationError(
        providerId,
        "Orange Money OAuth response did not include access_token."
      );
    }

    const expiresInMs = (Number(data.expires_in) || 7776000) * 1000;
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
    supportedOperations: ["collect", "transaction_status"],

    async collect(input) {
      const referenceId = assertReferenceId(input?.referenceId, providerId);
      const amount = assertPositiveAmount(input?.amount, providerId);
      const currency = assertCurrency(input?.currency, providerRecord, providerId);

      const returnUrl = assertHttpsUrl(
        input?.successUrl ?? credentials.returnUrl,
        "successUrl",
        providerId,
        { required: true }
      );
      const cancelUrl = assertHttpsUrl(
        input?.errorUrl ?? credentials.cancelUrl ?? returnUrl,
        "errorUrl",
        providerId,
        { required: true }
      );
      const notifUrl = assertHttpsUrl(
        input?.callbackUrl ?? credentials.notifUrl,
        "callbackUrl",
        providerId,
        { required: true }
      );

      const token = await getAccessToken();

      const { data } = await performJsonRequest({
        fetchImpl,
        providerId,
        url: `${baseUrl}/orange-money-webpay/${envSlug}/v1/webpayment`,
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          merchant_key: merchantKey,
          currency: environment === "sandbox" && credentials.useSandboxCurrency ? "OUV" : currency,
          order_id: referenceId,
          amount,
          return_url: returnUrl,
          cancel_url: cancelUrl,
          notif_url: notifUrl,
          lang: input?.metadata?.lang || "fr",
          reference: input?.description || referenceId,
        }),
      });

      return {
        providerId,
        countryCode,
        referenceId,
        providerTransactionId: data?.pay_token ?? null,
        status: "pending",
        amount,
        currency,
        createdAt: new Date().toISOString(),
        rawStatus: data?.message || "INITIATED",
        checkoutUrl: data?.payment_url ?? null,
      };
    },

    async disburse() {
      throw new ConnectorUnsupportedOperationError(providerId, "disburse");
    },

    async getTransactionStatus(transactionId, statusOptions = {}) {
      const payToken = assertReferenceId(transactionId, providerId);
      const orderId = statusOptions?.orderId;
      const amount = statusOptions?.amount;

      if (typeof orderId !== "string" || !orderId.trim()) {
        throw new ConnectorValidationError(
          providerId,
          "Orange Money WebPay transactionstatus requires options.orderId alongside pay_token.",
          "orderId"
        );
      }
      if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) {
        throw new ConnectorValidationError(
          providerId,
          "Orange Money WebPay transactionstatus requires positive numeric options.amount.",
          "amount"
        );
      }

      const token = await getAccessToken();

      const { data } = await performJsonRequest({
        fetchImpl,
        providerId,
        url: `${baseUrl}/orange-money-webpay/${envSlug}/v1/transactionstatus`,
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          order_id: orderId.trim(),
          amount,
          pay_token: payToken,
        }),
      });

      return {
        providerId,
        countryCode,
        transactionId: data?.txnid ? String(data.txnid) : payToken,
        referenceId: data?.order_id ? String(data.order_id) : orderId.trim(),
        status: mapOrangeStatus(data?.status),
        amount,
        currency: providerRecord.currency,
        updatedAt: new Date().toISOString(),
        failureReason: null,
      };
    },

    async getBalance() {
      throw new ConnectorUnsupportedOperationError(providerId, "balance_inquiry");
    },

    parseWebhook(input) {
      const { parsedBody } = parseWebhookInputPayload(input, providerId);

      if (!parsedBody.status && !parsedBody.txnid && !parsedBody.order_id) {
        throw new ConnectorWebhookError(
          providerId,
          "INVALID_WEBHOOK_PAYLOAD",
          "Orange Money webhook payload missing status, txnid, or order_id."
        );
      }

      let signatureVerified = null;
      if (typeof credentials.expectedNotifToken === "string" && credentials.expectedNotifToken) {
        if (parsedBody.notif_token !== credentials.expectedNotifToken) {
          throw new ConnectorWebhookError(
            providerId,
            "INVALID_WEBHOOK_SIGNATURE",
            "Orange Money notif_token verification failed."
          );
        }
        signatureVerified = true;
      }

      const status = mapOrangeStatus(parsedBody.status);

      return {
        providerId,
        countryCode,
        eventType: `webpay.${status}`,
        transactionId: parsedBody.txnid ? String(parsedBody.txnid) : null,
        referenceId: parsedBody.order_id ? String(parsedBody.order_id) : null,
        providerReceiptNumber: parsedBody.txnid ? String(parsedBody.txnid) : null,
        status,
        currency: providerRecord.currency,
        signatureVerified,
        failureReason: null,
        rawPayload: parsedBody,
      };
    },
  };
}
