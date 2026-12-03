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

const EQUITY_JENGA_ALLOWED_ORIGINS = [
  "https://api.finserve.africa",
  "https://uat.finserve.africa",
  "https://api.jengahq.io",
  "https://sandbox.jengahq.io",
];

function mapJengaStatus(rawStatus) {
  const s = String(rawStatus ?? "").toUpperCase();
  if (s === "00" || s === "SUCCESS" || s === "SUCCEEDED" || s === "COMPLETED") return "succeeded";
  if (s === "FAILED" || s === "DECLINED" || s === "REJECTED") return "failed";
  if (s === "CANCELLED") return "cancelled";
  return "pending";
}

export function createEquityJengaConnector(providerRecord, config = {}, options = {}) {
  if (!providerRecord || typeof providerRecord.id !== "string" || typeof providerRecord.country !== "string") {
    throw new ConnectorConfigurationError("unknown", "Valid directory bank providerRecord is required.");
  }

  const providerId = providerRecord.id;
  const countryCode = providerRecord.country;
  const bankCode = providerRecord.code;
  const environment = config.environment === "production" ? "production" : "sandbox";
  const defaultOrigin =
    environment === "production"
      ? "https://api.finserve.africa"
      : "https://uat.finserve.africa";

  const baseUrl = config.baseUrl
    ? assertAllowlistedBaseUrl(config.baseUrl, EQUITY_JENGA_ALLOWED_ORIGINS, providerId)
    : defaultOrigin;

  const credentials = config.credentials || {};
  const apiKey = requireConfigString(credentials.apiKey, "credentials.apiKey", providerId);
  const merchantCode = requireConfigString(credentials.merchantCode, "credentials.merchantCode", providerId);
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

    const { data } = await performJsonRequest({
      fetchImpl,
      providerId,
      url: `${baseUrl}/authentication/api/v3/authenticate/merchant`,
      method: "POST",
      headers: {
        "Api-Key": apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        merchantCode,
        consumerSecret,
      }),
    });

    const token = data?.accessToken || data?.access_token;
    if (!token) {
      throw new ConnectorConfigurationError(
        providerId,
        "Equity Bank Jenga API authentication response did not include accessToken."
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
        url: `${baseUrl}/v3-apis/transaction-api/v3.0/collections/account`,
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          source: {
            countryCode,
            accountNumber: payerAccount,
          },
          destination: {
            countryCode,
            accountNumber: sourceAccountNumber,
          },
          transfer: {
            type: "AccountCollection",
            amount: String(amount),
            currencyCode: currency,
            reference: referenceId,
            date: new Date().toISOString().slice(0, 10),
            description: input?.description || `Equity collection ${referenceId}`,
          },
        }),
      });

      const txId = data?.data?.transactionId || data?.transactionId || referenceId;
      return {
        providerId,
        countryCode,
        referenceId,
        providerTransactionId: String(txId),
        status: mapJengaStatus(data?.data?.status || data?.status || "PENDING"),
        amount,
        currency,
        createdAt: new Date().toISOString(),
        rawStatus: String(data?.data?.status || data?.status || "PENDING"),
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
        url: `${baseUrl}/v3-apis/transaction-api/v3.0/remittance/send`,
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          source: {
            countryCode,
            accountNumber: sourceAccountNumber,
          },
          destination: {
            type: "bank",
            countryCode,
            bankCode: input?.destinationBankCode || bankCode,
            accountNumber: recipientAccount,
          },
          transfer: {
            type: "EFT",
            amount: String(amount),
            currencyCode: currency,
            reference: referenceId,
            date: new Date().toISOString().slice(0, 10),
            description: input?.reason || `Equity payout ${referenceId}`,
          },
        }),
      });

      const txId = data?.data?.transactionId || data?.transactionId || referenceId;
      return {
        providerId,
        countryCode,
        referenceId,
        providerTransactionId: String(txId),
        status: mapJengaStatus(data?.data?.status || data?.status || "PENDING"),
        amount,
        currency,
        createdAt: new Date().toISOString(),
        rawStatus: String(data?.data?.status || data?.status || "PENDING"),
      };
    },

    async getBalance() {
      const token = await getAccessToken();
      const { data } = await performJsonRequest({
        fetchImpl,
        providerId,
        url: `${baseUrl}/v3-apis/account-api/v3.0/accounts/balances/${countryCode}/${encodeURIComponent(sourceAccountNumber)}`,
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      return {
        providerId,
        countryCode,
        availableBalance: Number(data?.data?.balances?.[0]?.amount ?? data?.availableBalance ?? 0),
        currency: data?.data?.currency || providerRecord.currency,
        asOf: new Date().toISOString(),
      };
    },

    async getTransactionStatus(transactionId) {
      const txId = assertReferenceId(transactionId, providerId);
      const token = await getAccessToken();

      const { data } = await performJsonRequest({
        fetchImpl,
        providerId,
        url: `${baseUrl}/v3-apis/transaction-api/v3.0/transactions/${encodeURIComponent(txId)}`,
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      const status = mapJengaStatus(data?.data?.status || data?.status);
      return {
        providerId,
        countryCode,
        transactionId: String(data?.data?.transactionId || txId),
        referenceId: data?.data?.reference ?? null,
        status,
        amount: data?.data?.amount !== undefined ? Number(data.data.amount) : undefined,
        currency: data?.data?.currency || providerRecord.currency,
        updatedAt: new Date().toISOString(),
        failureReason: status === "failed" ? data?.message ?? null : null,
      };
    },

    parseWebhook(input) {
      const { parsedBody, rawString } = parseWebhookInputPayload(input, providerId);

      let signatureVerified = null;
      if (typeof credentials.webhookSecret === "string" && credentials.webhookSecret) {
        const sig =
          getHeaderCaseInsensitive(input.headers, "x-jenga-signature") ||
          getHeaderCaseInsensitive(input.headers, "x-webhook-signature");
        if (!sig || !verifyHmacSha256Hex(rawString, credentials.webhookSecret, sig)) {
          throw new ConnectorWebhookError(
            providerId,
            "INVALID_WEBHOOK_SIGNATURE",
            "Equity Jenga API webhook HMAC-SHA256 verification failed."
          );
        }
        signatureVerified = true;
      }

      const txId = parsedBody.transactionId ?? parsedBody.data?.transactionId;
      const refId = parsedBody.reference ?? parsedBody.referenceId ?? parsedBody.data?.reference;
      if (!txId && !refId) {
        throw new ConnectorWebhookError(
          providerId,
          "INVALID_WEBHOOK_PAYLOAD",
          "Equity Jenga webhook payload missing transactionId or reference."
        );
      }

      const status = mapJengaStatus(parsedBody.status ?? parsedBody.data?.status);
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
        failureReason: status === "failed" ? parsedBody.message ?? null : null,
        rawPayload: parsedBody,
      };
    },
  };
}
