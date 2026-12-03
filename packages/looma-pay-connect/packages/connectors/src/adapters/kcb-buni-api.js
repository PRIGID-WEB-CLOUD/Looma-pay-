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

const KCB_BUNI_ALLOWED_ORIGINS = [
  "https://buni.kcbgroup.com",
  "https://api.buni.kcbgroup.com",
  "https://sandbox.buni.kcbgroup.com",
];

function mapKcbStatus(rawStatus) {
  const s = String(rawStatus ?? "").toUpperCase();
  if (s === "0" || s === "00" || s === "SUCCESS" || s === "SUCCEEDED" || s === "COMPLETED") {
    return "succeeded";
  }
  if (s === "FAILED" || s === "DECLINED" || s === "REJECTED") {
    return "failed";
  }
  if (s === "CANCELLED") {
    return "cancelled";
  }
  return "pending";
}

export function createKcbBuniConnector(providerRecord, config = {}, options = {}) {
  if (!providerRecord || typeof providerRecord.id !== "string" || typeof providerRecord.country !== "string") {
    throw new ConnectorConfigurationError("unknown", "Valid directory bank providerRecord is required.");
  }

  const providerId = providerRecord.id;
  const countryCode = providerRecord.country;
  const bankCode = providerRecord.code;
  const environment = config.environment === "production" ? "production" : "sandbox";
  const defaultOrigin =
    environment === "production"
      ? "https://api.buni.kcbgroup.com"
      : "https://sandbox.buni.kcbgroup.com";

  const baseUrl = config.baseUrl
    ? assertAllowlistedBaseUrl(config.baseUrl, KCB_BUNI_ALLOWED_ORIGINS, providerId)
    : defaultOrigin;

  const credentials = config.credentials || {};
  const consumerKey = requireConfigString(credentials.consumerKey, "credentials.consumerKey", providerId);
  const consumerSecret = requireConfigString(
    credentials.consumerSecret,
    "credentials.consumerSecret",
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

    const basic = Buffer.from(`${consumerKey}:${consumerSecret}`, "utf8").toString("base64");
    const { data } = await performJsonRequest({
      fetchImpl,
      providerId,
      url: `${baseUrl}/token?grant_type=client_credentials`,
      method: "POST",
      headers: {
        Authorization: `Basic ${basic}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: "grant_type=client_credentials",
    });

    const token = data?.access_token || data?.token;
    if (!token) {
      throw new ConnectorConfigurationError(
        providerId,
        "KCB Buni OAuth response did not include access_token."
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
        url: `${baseUrl}/ipn/1.0.0/debit`,
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          transactionReference: referenceId,
          debitAccountNumber: payerAccount,
          creditAccountNumber: sourceAccountNumber,
          bankCode,
          countryCode,
          amount,
          currency,
          narration: input?.description || `KCB Buni collection ${referenceId}`,
        }),
      });

      const txId = data?.transactionId || data?.ftReference || referenceId;
      return {
        providerId,
        countryCode,
        referenceId,
        providerTransactionId: String(txId),
        status: mapKcbStatus(data?.status || data?.responseCode || "PENDING"),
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
        url: `${baseUrl}/funds-transfer/1.0.0/transfer`,
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          transactionReference: referenceId,
          debitAccountNumber: sourceAccountNumber,
          creditAccountNumber: recipientAccount,
          beneficiaryBankCode: input?.destinationBankCode || bankCode,
          countryCode,
          amount,
          currency,
          paymentDetails: input?.reason || `KCB Buni payout ${referenceId}`,
        }),
      });

      const txId = data?.transactionId || data?.ftReference || referenceId;
      return {
        providerId,
        countryCode,
        referenceId,
        providerTransactionId: String(txId),
        status: mapKcbStatus(data?.status || data?.responseCode || "PENDING"),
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
        url: `${baseUrl}/account/1.0.0/balance/${encodeURIComponent(sourceAccountNumber)}`,
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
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
        url: `${baseUrl}/funds-transfer/1.0.0/status/${encodeURIComponent(txId)}`,
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      const status = mapKcbStatus(data?.status || data?.responseCode);
      return {
        providerId,
        countryCode,
        transactionId: String(data?.transactionId || txId),
        referenceId: data?.transactionReference ?? null,
        status,
        amount: data?.amount !== undefined ? Number(data.amount) : undefined,
        currency: data?.currency || providerRecord.currency,
        updatedAt: new Date().toISOString(),
        failureReason: status === "failed" ? data?.responseDesc ?? null : null,
      };
    },

    parseWebhook(input) {
      const { parsedBody, rawString } = parseWebhookInputPayload(input, providerId);

      let signatureVerified = null;
      if (typeof credentials.webhookSecret === "string" && credentials.webhookSecret) {
        const sig =
          getHeaderCaseInsensitive(input.headers, "x-kcb-signature") ||
          getHeaderCaseInsensitive(input.headers, "x-webhook-signature");
        if (!sig || !verifyHmacSha256Hex(rawString, credentials.webhookSecret, sig)) {
          throw new ConnectorWebhookError(
            providerId,
            "INVALID_WEBHOOK_SIGNATURE",
            "KCB Buni webhook HMAC-SHA256 verification failed."
          );
        }
        signatureVerified = true;
      }

      const txId = parsedBody.transactionId ?? parsedBody.ftReference;
      const refId = parsedBody.transactionReference ?? parsedBody.referenceId;
      if (!txId && !refId) {
        throw new ConnectorWebhookError(
          providerId,
          "INVALID_WEBHOOK_PAYLOAD",
          "KCB Buni webhook payload missing transactionId or transactionReference."
        );
      }

      const status = mapKcbStatus(parsedBody.status ?? parsedBody.responseCode);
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
        failureReason: status === "failed" ? parsedBody.responseDesc ?? null : null,
        rawPayload: parsedBody,
      };
    },
  };
}
