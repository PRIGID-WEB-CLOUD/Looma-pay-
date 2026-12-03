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

const ABSA_ALLOWED_ORIGINS = [
  "https://developer.absa.africa",
  "https://api.absa.africa",
  "https://sandbox.absa.africa",
];

function mapAbsaStatus(rawStatus) {
  const s = String(rawStatus ?? "").toUpperCase();
  if (
    s === "00" ||
    s === "SUCCESS" ||
    s === "SUCCESSFUL" ||
    s === "SUCCEEDED" ||
    s === "COMPLETED" ||
    s === "ACSC"
  ) {
    return "succeeded";
  }
  if (s === "FAILED" || s === "REJECTED" || s === "RJCT") {
    return "failed";
  }
  if (s === "CANCELLED" || s === "CANC") {
    return "cancelled";
  }
  return "pending";
}

export function createAbsaOpenBankingConnector(providerRecord, config = {}, options = {}) {
  if (!providerRecord || typeof providerRecord.id !== "string" || typeof providerRecord.country !== "string") {
    throw new ConnectorConfigurationError("unknown", "Valid directory bank providerRecord is required.");
  }

  const providerId = providerRecord.id;
  const countryCode = providerRecord.country;
  const bankCode = providerRecord.code;
  const environment = config.environment === "production" ? "production" : "sandbox";
  const defaultOrigin =
    environment === "production" ? "https://api.absa.africa" : "https://sandbox.absa.africa";

  const baseUrl = config.baseUrl
    ? assertAllowlistedBaseUrl(config.baseUrl, ABSA_ALLOWED_ORIGINS, providerId)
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
        "Absa Open Banking OAuth response did not include access_token."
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
        url: `${baseUrl}/v1/${countryCode.toLowerCase()}/collections/debit-orders`,
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "X-Absa-Country": countryCode,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          referenceId,
          debtorAccount: payerAccount,
          creditorAccount: sourceAccountNumber,
          bankCode,
          amount,
          currency,
          remittanceInfo: input?.description || `Absa debit collection ${referenceId}`,
        }),
      });

      const txId = data?.transactionId || data?.paymentId || referenceId;
      return {
        providerId,
        countryCode,
        referenceId,
        providerTransactionId: String(txId),
        status: mapAbsaStatus(data?.status || "PENDING"),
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
        url: `${baseUrl}/v1/${countryCode.toLowerCase()}/payments/eft`,
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "X-Absa-Country": countryCode,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          referenceId,
          debtorAccount: sourceAccountNumber,
          creditorAccount: recipientAccount,
          creditorBankCode: input?.destinationBankCode || bankCode,
          amount,
          currency,
          remittanceInfo: input?.reason || `Absa EFT payout ${referenceId}`,
        }),
      });

      const txId = data?.transactionId || data?.paymentId || referenceId;
      return {
        providerId,
        countryCode,
        referenceId,
        providerTransactionId: String(txId),
        status: mapAbsaStatus(data?.status || "PENDING"),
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
        url: `${baseUrl}/v1/${countryCode.toLowerCase()}/accounts/${encodeURIComponent(sourceAccountNumber)}/balances`,
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
          "X-Absa-Country": countryCode,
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
        url: `${baseUrl}/v1/${countryCode.toLowerCase()}/payments/${encodeURIComponent(txId)}`,
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
          "X-Absa-Country": countryCode,
        },
      });

      const status = mapAbsaStatus(data?.status);
      return {
        providerId,
        countryCode,
        transactionId: String(data?.transactionId || data?.paymentId || txId),
        referenceId: data?.referenceId ?? null,
        status,
        amount: data?.amount !== undefined ? Number(data.amount) : undefined,
        currency: data?.currency || providerRecord.currency,
        updatedAt: new Date().toISOString(),
        failureReason: status === "failed" ? data?.statusReason ?? null : null,
      };
    },

    parseWebhook(input) {
      const { parsedBody, rawString } = parseWebhookInputPayload(input, providerId);

      let signatureVerified = null;
      if (typeof credentials.webhookSecret === "string" && credentials.webhookSecret) {
        const sig =
          getHeaderCaseInsensitive(input.headers, "x-absa-signature") ||
          getHeaderCaseInsensitive(input.headers, "x-webhook-signature");
        if (!sig || !verifyHmacSha256Hex(rawString, credentials.webhookSecret, sig)) {
          throw new ConnectorWebhookError(
            providerId,
            "INVALID_WEBHOOK_SIGNATURE",
            "Absa Open Banking webhook HMAC-SHA256 verification failed."
          );
        }
        signatureVerified = true;
      }

      const txId = parsedBody.transactionId ?? parsedBody.paymentId;
      const refId = parsedBody.referenceId ?? parsedBody.endToEndId;
      if (!txId && !refId) {
        throw new ConnectorWebhookError(
          providerId,
          "INVALID_WEBHOOK_PAYLOAD",
          "Absa Open Banking webhook payload missing transactionId or referenceId."
        );
      }

      const status = mapAbsaStatus(parsedBody.status);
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
        failureReason: status === "failed" ? parsedBody.statusReason ?? null : null,
        rawPayload: parsedBody,
      };
    },
  };
}
