import {
  assertAllowlistedBaseUrl,
  assertBankAccountIdentifier,
  assertCurrency,
  assertPositiveAmount,
  assertReferenceId,
  ConnectorConfigurationError,
  ConnectorWebhookError,
  getHeaderCaseInsensitive,
  parseWebhookInputPayload,
  performJsonRequest,
  requireConfigString,
  verifyHmacSha256Hex,
} from "../errors.js";

const ACCESS_BANK_ALLOWED_ORIGINS = [
  "https://developer.accessbankplc.com",
  "https://api.accessbankplc.com",
  "https://sandbox.accessbankplc.com",
];

function mapAccessStatus(rawStatus) {
  const s = String(rawStatus ?? "").toUpperCase();
  if (s === "00" || s === "SUCCESS" || s === "SUCCEEDED" || s === "COMPLETED") return "succeeded";
  if (s === "FAILED" || s === "DECLINED" || s === "REJECTED") return "failed";
  if (s === "CANCELLED") return "cancelled";
  return "pending";
}

export function createAccessOpenBankingConnector(providerRecord, config = {}, options = {}) {
  if (!providerRecord || typeof providerRecord.id !== "string" || typeof providerRecord.country !== "string") {
    throw new ConnectorConfigurationError("unknown", "Valid directory bank providerRecord is required.");
  }

  const providerId = providerRecord.id;
  const countryCode = providerRecord.country;
  const bankCode = providerRecord.code;
  const environment = config.environment === "production" ? "production" : "sandbox";
  const defaultOrigin =
    environment === "production"
      ? "https://api.accessbankplc.com"
      : "https://sandbox.accessbankplc.com";

  const baseUrl = config.baseUrl
    ? assertAllowlistedBaseUrl(config.baseUrl, ACCESS_BANK_ALLOWED_ORIGINS, providerId)
    : defaultOrigin;

  const credentials = config.credentials || {};
  const clientId = requireConfigString(credentials.clientId, "credentials.clientId", providerId);
  const clientSecret = requireConfigString(credentials.clientSecret, "credentials.clientSecret", providerId);
  const subscriptionKey = requireConfigString(
    credentials.subscriptionKey,
    "credentials.subscriptionKey",
    providerId
  );
  const sourceAccountNumber = requireConfigString(
    credentials.sourceAccountNumber,
    "credentials.sourceAccountNumber",
    providerId
  );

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
      url: `${baseUrl}/oauth2/token`,
      method: "POST",
      headers: {
        "Ocp-Apim-Subscription-Key": subscriptionKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: "client_credentials",
      }),
    });

    const token = data?.access_token || data?.token;
    if (!token) {
      throw new ConnectorConfigurationError(
        providerId,
        "Access Bank Open Banking OAuth response did not include access_token."
      );
    }

    tokenCache = {
      accessToken: token,
      expiresAt: now + (Number(data.expires_in) || 3600) * 1000,
    };
    return tokenCache.accessToken;
  }

  return {
    providerId,
    countryCode,
    bankCode,
    integrationStatus: "connector_built",
    supportedOperations: ["collect", "disburse", "balance_inquiry", "transaction_status"],

    async collect(input) {
      const referenceId = assertReferenceId(input?.referenceId, providerId);
      const amount = assertPositiveAmount(input?.amount, providerId);
      const currency = assertCurrency(input?.currency, providerRecord, providerId);
      const payerAccount = assertBankAccountIdentifier(
        input?.payerAccountNumber ?? input?.payerPhoneNumber,
        providerId,
        "payerAccountNumber"
      );
      const token = await getAccessToken();

      const { data } = await performJsonRequest({
        fetchImpl,
        providerId,
        url: `${baseUrl}/v1/payments/direct-debit`,
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Ocp-Apim-Subscription-Key": subscriptionKey,
          "X-Country-Code": countryCode,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          referenceId,
          debitAccountNumber: payerAccount,
          creditAccountNumber: sourceAccountNumber,
          bankCode,
          amount,
          currency,
          narration: input?.description || `Access Bank collection ${referenceId}`,
        }),
      });

      const txId = data?.transactionId || data?.paymentReference || referenceId;
      return {
        providerId,
        countryCode,
        referenceId,
        providerTransactionId: String(txId),
        status: mapAccessStatus(data?.status || data?.responseCode || "PENDING"),
        amount,
        currency,
        createdAt: new Date().toISOString(),
        rawStatus: String(data?.status || data?.responseCode || "PENDING"),
      };
    },

    async disburse(input) {
      const referenceId = assertReferenceId(input?.referenceId, providerId);
      const amount = assertPositiveAmount(input?.amount, providerId);
      const currency = assertCurrency(input?.currency, providerRecord, providerId);
      const recipientAccount = assertBankAccountIdentifier(
        input?.recipientAccountNumber ?? input?.recipientPhoneNumber,
        providerId,
        "recipientAccountNumber"
      );
      const token = await getAccessToken();

      const { data } = await performJsonRequest({
        fetchImpl,
        providerId,
        url: `${baseUrl}/v1/payments/funds-transfer`,
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Ocp-Apim-Subscription-Key": subscriptionKey,
          "X-Country-Code": countryCode,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          referenceId,
          debitAccountNumber: sourceAccountNumber,
          creditAccountNumber: recipientAccount,
          destinationBankCode: input?.destinationBankCode || bankCode,
          amount,
          currency,
          narration: input?.reason || `Access Bank payout ${referenceId}`,
        }),
      });

      const txId = data?.transactionId || data?.paymentReference || referenceId;
      return {
        providerId,
        countryCode,
        referenceId,
        providerTransactionId: String(txId),
        status: mapAccessStatus(data?.status || data?.responseCode || "PENDING"),
        amount,
        currency,
        createdAt: new Date().toISOString(),
        rawStatus: String(data?.status || data?.responseCode || "PENDING"),
      };
    },

    async getBalance() {
      const token = await getAccessToken();
      const { data } = await performJsonRequest({
        fetchImpl,
        providerId,
        url: `${baseUrl}/v1/accounts/${encodeURIComponent(sourceAccountNumber)}/balance`,
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
          "Ocp-Apim-Subscription-Key": subscriptionKey,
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
      const token = await getAccessToken();

      const { data } = await performJsonRequest({
        fetchImpl,
        providerId,
        url: `${baseUrl}/v1/payments/status/${encodeURIComponent(txId)}`,
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
          "Ocp-Apim-Subscription-Key": subscriptionKey,
          "X-Country-Code": countryCode,
        },
      });

      const status = mapAccessStatus(data?.status || data?.responseCode);
      return {
        providerId,
        countryCode,
        transactionId: String(data?.transactionId || txId),
        referenceId: data?.referenceId ?? null,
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
          getHeaderCaseInsensitive(input.headers, "x-access-signature") ||
          getHeaderCaseInsensitive(input.headers, "x-webhook-signature");
        if (!sig || !verifyHmacSha256Hex(rawString, credentials.webhookSecret, sig)) {
          throw new ConnectorWebhookError(
            providerId,
            "INVALID_WEBHOOK_SIGNATURE",
            "Access Bank Open Banking webhook HMAC-SHA256 verification failed."
          );
        }
        signatureVerified = true;
      }

      const txId = parsedBody.transactionId ?? parsedBody.paymentReference;
      const refId = parsedBody.referenceId;
      if (!txId && !refId) {
        throw new ConnectorWebhookError(
          providerId,
          "INVALID_WEBHOOK_PAYLOAD",
          "Access Bank webhook payload missing transactionId or referenceId."
        );
      }

      const status = mapAccessStatus(parsedBody.status ?? parsedBody.responseCode);
      return {
        providerId,
        countryCode,
        eventType: status === "succeeded" ? "bank_transfer.succeeded" : `bank_transfer.${status}`,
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
