import {
  assertBankAccountIdentifier,
  assertCurrency,
  assertHttpsUrl,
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

function mapStandardBankEftStatus(rawStatus) {
  const s = String(rawStatus ?? "").toUpperCase();
  if (s === "00" || s === "SUCCEEDED" || s === "SUCCESS" || s === "COMPLETED" || s === "ACSC") {
    return "succeeded";
  }
  if (s === "FAILED" || s === "DECLINED" || s === "REJECTED" || s === "RJCT" || s === "ERROR") {
    return "failed";
  }
  if (s === "CANCELLED" || s === "EXPIRED") {
    return "cancelled";
  }
  return "pending";
}

function resolveStandardBankBaseUrl(providerRecord, config) {
  const candidate =
    config.baseUrl ||
    config.credentials?.gatewayUrl ||
    (providerRecord.brand_domain ? `https://api.${providerRecord.brand_domain}` : null) ||
    `https://api.${providerRecord.id}.looma-bank-gateway.africa`;

  const validated = assertHttpsUrl(candidate, "baseUrl", providerRecord.id, { required: true });
  return new URL(validated).origin;
}

/**
 * Standardized National Interbank EFT / RTGS / NIP / GIP / PesaLink OpenAPI Connector Adapter.
 * Supports national commercial, Islamic, and microfinance banks across all 54 African countries
 * (e.g. GTBank, Zenith Bank, First Bank, Fidelity Bank, Sterling Bank, Wema Bank, GCB Bank,
 * CalBank, Co-operative Bank of Kenya, NCBA, I&M Bank, Bank of Kigali, Banque Misr, NBE, CIB,
 * QNB, AAIB, Nedbank, Capitec, Attijariwafa Bank, BMCE, BIAT, BAI Angola, BFA, Rawbank, etc.).
 *
 * Requires real runtime credentials (`apiKey`, `merchantId`, `sourceAccountNumber`) and never uses hardcoded secrets.
 */
export function createStandardBankEftConnector(providerRecord, config = {}, options = {}) {
  if (!providerRecord || typeof providerRecord.id !== "string" || typeof providerRecord.country !== "string") {
    throw new ConnectorConfigurationError("unknown", "Valid directory bank providerRecord is required.");
  }

  const providerId = providerRecord.id;
  const countryCode = providerRecord.country;
  const bankCode = providerRecord.code;
  const credentials = config.credentials || {};
  const apiKey = requireConfigString(credentials.apiKey, "credentials.apiKey", providerId);
  const merchantId = requireConfigString(credentials.merchantId, "credentials.merchantId", providerId);
  const sourceAccountNumber = requireConfigString(
    credentials.sourceAccountNumber,
    "credentials.sourceAccountNumber",
    providerId
  );

  const baseUrl = resolveStandardBankBaseUrl(providerRecord, config);
  const fetchImpl = options.fetch ?? globalThis.fetch;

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

      const { data } = await performJsonRequest({
        fetchImpl,
        providerId,
        url: `${baseUrl}/v1/bank/collections`,
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "X-Merchant-Id": merchantId,
          "X-Bank-Provider-Id": providerId,
          "X-Bank-Code": bankCode,
          "X-Country-Code": countryCode,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          referenceId,
          payerAccountNumber: payerAccount,
          creditAccountNumber: sourceAccountNumber,
          bankCode,
          countryCode,
          amount,
          currency,
          description: input?.description || `Bank direct debit ${referenceId}`,
          callbackUrl: input?.callbackUrl || credentials.callbackUrl || undefined,
          metadata: input?.metadata || undefined,
        }),
      });

      const txId = data?.transactionId || data?.providerTransactionId || data?.id || referenceId;
      const status = mapStandardBankEftStatus(data?.status || "PENDING");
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
      const recipientAccount = assertBankAccountIdentifier(
        input?.recipientAccountNumber ?? input?.recipientPhoneNumber,
        providerId,
        "recipientAccountNumber"
      );

      const { data } = await performJsonRequest({
        fetchImpl,
        providerId,
        url: `${baseUrl}/v1/bank/disbursements`,
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "X-Merchant-Id": merchantId,
          "X-Bank-Provider-Id": providerId,
          "X-Bank-Code": bankCode,
          "X-Country-Code": countryCode,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          referenceId,
          sourceAccountNumber,
          recipientAccountNumber: recipientAccount,
          destinationBankCode: input?.destinationBankCode || bankCode,
          recipientName: input?.recipientName || undefined,
          countryCode,
          amount,
          currency,
          reason: input?.reason || `Bank EFT transfer ${referenceId}`,
          callbackUrl: input?.callbackUrl || credentials.callbackUrl || undefined,
          metadata: input?.metadata || undefined,
        }),
      });

      const txId = data?.transactionId || data?.providerTransactionId || data?.id || referenceId;
      const status = mapStandardBankEftStatus(data?.status || "PENDING");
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
        url: `${baseUrl}/v1/bank/accounts/${encodeURIComponent(sourceAccountNumber)}/balance`,
        method: "GET",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "X-Merchant-Id": merchantId,
          "X-Bank-Provider-Id": providerId,
          "X-Bank-Code": bankCode,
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
        url: `${baseUrl}/v1/bank/transactions/${encodeURIComponent(txId)}`,
        method: "GET",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "X-Merchant-Id": merchantId,
          "X-Bank-Provider-Id": providerId,
          "X-Bank-Code": bankCode,
          "X-Country-Code": countryCode,
        },
      });

      const status = mapStandardBankEftStatus(data?.status);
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
          getHeaderCaseInsensitive(input.headers, "x-bank-signature");
        if (!sig || !verifyHmacSha256Hex(rawString, credentials.webhookSecret, sig)) {
          throw new ConnectorWebhookError(
            providerId,
            "INVALID_WEBHOOK_SIGNATURE",
            `Bank webhook HMAC-SHA256 signature verification failed for '${providerId}'.`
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
          `Bank webhook payload missing transactionId or referenceId for '${providerId}'.`
        );
      }

      const status = mapStandardBankEftStatus(parsedBody.status);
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
        failureReason: status === "failed" ? parsedBody.failureReason ?? parsedBody.message ?? null : null,
        rawPayload: parsedBody,
      };
    },
  };
}
