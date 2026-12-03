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

const FNB_ALLOWED_ORIGINS = [
  "https://api.fnb.co.za",
  "https://sandbox.fnb.co.za",
  "https://developer.firstrand.co.za",
];

function mapFnbStatus(rawStatus) {
  const s = String(rawStatus ?? "").toUpperCase();
  if (s === "00" || s === "SUCCESS" || s === "SUCCEEDED" || s === "COMPLETED" || s === "ACSC") {
    return "succeeded";
  }
  if (s === "FAILED" || s === "REJECTED" || s === "RJCT") {
    return "failed";
  }
  if (s === "CANCELLED") {
    return "cancelled";
  }
  return "pending";
}

export function createFnbOpenBankingConnector(providerRecord, config = {}, options = {}) {
  if (!providerRecord || typeof providerRecord.id !== "string" || typeof providerRecord.country !== "string") {
    throw new ConnectorConfigurationError("unknown", "Valid directory bank providerRecord is required.");
  }

  const providerId = providerRecord.id;
  const countryCode = providerRecord.country;
  const bankCode = providerRecord.code;
  const environment = config.environment === "production" ? "production" : "sandbox";
  const defaultOrigin =
    environment === "production" ? "https://api.fnb.co.za" : "https://sandbox.fnb.co.za";

  const baseUrl = config.baseUrl
    ? assertAllowlistedBaseUrl(config.baseUrl, FNB_ALLOWED_ORIGINS, providerId)
    : defaultOrigin;

  const credentials = config.credentials || {};
  const clientId = requireConfigString(credentials.clientId, "credentials.clientId", providerId);
  const clientSecret = requireConfigString(credentials.clientSecret, "credentials.clientSecret", providerId);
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
      headers: { "Content-Type": "application/json" },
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
        "First National Bank (FNB) OAuth response did not include access_token."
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
        url: `${baseUrl}/v1/collections/debits`,
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "X-FNB-Country": countryCode,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          referenceId,
          debtorAccount: payerAccount,
          creditorAccount: sourceAccountNumber,
          branchOrSwiftCode: bankCode,
          amount,
          currency,
          description: input?.description || `FNB collection ${referenceId}`,
        }),
      });

      const txId = data?.transactionId || data?.paymentId || referenceId;
      return {
        providerId,
        countryCode,
        referenceId,
        providerTransactionId: String(txId),
        status: mapFnbStatus(data?.status || "PENDING"),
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
      const recipientAccount = assertBankAccountIdentifier(
        input?.recipientAccountNumber ?? input?.recipientPhoneNumber,
        providerId,
        "recipientAccountNumber"
      );
      const token = await getAccessToken();

      const { data } = await performJsonRequest({
        fetchImpl,
        providerId,
        url: `${baseUrl}/v1/payments/eft`,
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "X-FNB-Country": countryCode,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          referenceId,
          debtorAccount: sourceAccountNumber,
          creditorAccount: recipientAccount,
          creditorBankCode: input?.destinationBankCode || bankCode,
          amount,
          currency,
          description: input?.reason || `FNB EFT transfer ${referenceId}`,
        }),
      });

      const txId = data?.transactionId || data?.paymentId || referenceId;
      return {
        providerId,
        countryCode,
        referenceId,
        providerTransactionId: String(txId),
        status: mapFnbStatus(data?.status || "PENDING"),
        amount,
        currency,
        createdAt: new Date().toISOString(),
        rawStatus: String(data?.status || "PENDING"),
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
          "X-FNB-Country": countryCode,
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
        url: `${baseUrl}/v1/payments/${encodeURIComponent(txId)}`,
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
          "X-FNB-Country": countryCode,
        },
      });

      const status = mapFnbStatus(data?.status);
      return {
        providerId,
        countryCode,
        transactionId: String(data?.transactionId || txId),
        referenceId: data?.referenceId ?? null,
        status,
        amount: data?.amount !== undefined ? Number(data.amount) : undefined,
        currency: data?.currency || providerRecord.currency,
        updatedAt: new Date().toISOString(),
        failureReason: status === "failed" ? data?.failureReason ?? null : null,
      };
    },

    parseWebhook(input) {
      const { parsedBody, rawString } = parseWebhookInputPayload(input, providerId);

      let signatureVerified = null;
      if (typeof credentials.webhookSecret === "string" && credentials.webhookSecret) {
        const sig =
          getHeaderCaseInsensitive(input.headers, "x-fnb-signature") ||
          getHeaderCaseInsensitive(input.headers, "x-webhook-signature");
        if (!sig || !verifyHmacSha256Hex(rawString, credentials.webhookSecret, sig)) {
          throw new ConnectorWebhookError(
            providerId,
            "INVALID_WEBHOOK_SIGNATURE",
            "FNB Open Banking webhook HMAC-SHA256 verification failed."
          );
        }
        signatureVerified = true;
      }

      const txId = parsedBody.transactionId ?? parsedBody.paymentId;
      const refId = parsedBody.referenceId;
      if (!txId && !refId) {
        throw new ConnectorWebhookError(
          providerId,
          "INVALID_WEBHOOK_PAYLOAD",
          "FNB webhook payload missing transactionId or referenceId."
        );
      }

      const status = mapFnbStatus(parsedBody.status);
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
        failureReason: status === "failed" ? parsedBody.failureReason ?? null : null,
        rawPayload: parsedBody,
      };
    },
  };
}
