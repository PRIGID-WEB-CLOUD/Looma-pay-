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

const ECOBANK_ALLOWED_ORIGINS = [
  "https://developer.ecobank.com",
  "https://api.ecobank.com",
  "https://sandbox.ecobank.com",
];

function mapEcobankStatus(rawStatus) {
  const s = String(rawStatus ?? "").toUpperCase();
  if (s === "00" || s === "000" || s === "SUCCESS" || s === "SUCCEEDED" || s === "COMPLETED") {
    return "succeeded";
  }
  if (s === "FAILED" || s === "DECLINED" || s === "REJECTED" || s === "99") {
    return "failed";
  }
  if (s === "CANCELLED") {
    return "cancelled";
  }
  return "pending";
}

export function createEcobankOpenBankingConnector(providerRecord, config = {}, options = {}) {
  if (!providerRecord || typeof providerRecord.id !== "string" || typeof providerRecord.country !== "string") {
    throw new ConnectorConfigurationError("unknown", "Valid directory bank providerRecord is required.");
  }

  const providerId = providerRecord.id;
  const countryCode = providerRecord.country;
  const bankCode = providerRecord.code;
  const environment = config.environment === "production" ? "production" : "sandbox";
  const defaultOrigin =
    environment === "production" ? "https://api.ecobank.com" : "https://sandbox.ecobank.com";

  const baseUrl = config.baseUrl
    ? assertAllowlistedBaseUrl(config.baseUrl, ECOBANK_ALLOWED_ORIGINS, providerId)
    : defaultOrigin;

  const credentials = config.credentials || {};
  const clientId = requireConfigString(credentials.clientId, "credentials.clientId", providerId);
  const clientSecret = requireConfigString(credentials.clientSecret, "credentials.clientSecret", providerId);
  const affiliateCode =
    typeof credentials.affiliateCode === "string" && credentials.affiliateCode.trim()
      ? credentials.affiliateCode.trim()
      : `E${countryCode}`;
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
      url: `${baseUrl}/corporateapi/merchant/token`,
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        userId: clientId,
        password: clientSecret,
      }),
    });

    const token = data?.token || data?.access_token;
    if (!token) {
      throw new ConnectorConfigurationError(
        providerId,
        "Ecobank Open Banking auth response did not include token."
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
        url: `${baseUrl}/corporateapi/merchant/directdebit`,
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "X-Affiliate-Code": affiliateCode,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          requestId: referenceId,
          affiliateCode,
          debitAccountNo: payerAccount,
          creditAccountNo: sourceAccountNumber,
          bankCode,
          amount,
          currency,
          narration: input?.description || `Bank collection ${referenceId}`,
        }),
      });

      const txId = data?.transactionRef || data?.transactionId || referenceId;
      return {
        providerId,
        countryCode,
        referenceId,
        providerTransactionId: String(txId),
        status: mapEcobankStatus(data?.responseCode || data?.status || "PENDING"),
        amount,
        currency,
        createdAt: new Date().toISOString(),
        rawStatus: String(data?.responseCode || data?.status || "PENDING"),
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
        url: `${baseUrl}/corporateapi/merchant/interbankpayment`,
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "X-Affiliate-Code": affiliateCode,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          requestId: referenceId,
          affiliateCode,
          sourceAccountNo: sourceAccountNumber,
          destinationAccountNo: recipientAccount,
          destinationBankCode: input?.destinationBankCode || bankCode,
          beneficiaryName: input?.recipientName || undefined,
          amount,
          currency,
          narration: input?.reason || `Bank payout ${referenceId}`,
        }),
      });

      const txId = data?.transactionRef || data?.transactionId || referenceId;
      return {
        providerId,
        countryCode,
        referenceId,
        providerTransactionId: String(txId),
        status: mapEcobankStatus(data?.responseCode || data?.status || "PENDING"),
        amount,
        currency,
        createdAt: new Date().toISOString(),
        rawStatus: String(data?.responseCode || data?.status || "PENDING"),
      };
    },

    async getBalance() {
      const token = await getAccessToken();
      const { data } = await performJsonRequest({
        fetchImpl,
        providerId,
        url: `${baseUrl}/corporateapi/merchant/accountbalance`,
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "X-Affiliate-Code": affiliateCode,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          affiliateCode,
          accountNo: sourceAccountNumber,
        }),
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
        url: `${baseUrl}/corporateapi/merchant/txstatus/${encodeURIComponent(txId)}`,
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
          "X-Affiliate-Code": affiliateCode,
        },
      });

      const status = mapEcobankStatus(data?.responseCode || data?.status);
      return {
        providerId,
        countryCode,
        transactionId: String(data?.transactionRef || data?.transactionId || txId),
        referenceId: data?.requestId ?? null,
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
          getHeaderCaseInsensitive(input.headers, "x-ecobank-signature") ||
          getHeaderCaseInsensitive(input.headers, "x-webhook-signature");
        if (!sig || !verifyHmacSha256Hex(rawString, credentials.webhookSecret, sig)) {
          throw new ConnectorWebhookError(
            providerId,
            "INVALID_WEBHOOK_SIGNATURE",
            "Ecobank Open Banking webhook HMAC-SHA256 verification failed."
          );
        }
        signatureVerified = true;
      }

      const txId = parsedBody.transactionRef ?? parsedBody.transactionId;
      const refId = parsedBody.requestId ?? parsedBody.referenceId;
      if (!txId && !refId) {
        throw new ConnectorWebhookError(
          providerId,
          "INVALID_WEBHOOK_PAYLOAD",
          "Ecobank webhook payload missing transactionRef or requestId."
        );
      }

      const status = mapEcobankStatus(parsedBody.responseCode ?? parsedBody.status);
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
