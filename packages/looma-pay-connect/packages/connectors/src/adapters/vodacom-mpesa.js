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

const VODACOM_MPESA_ALLOWED_ORIGINS = [
  "https://openapi.m-pesa.com",
  "https://apisandbox.m-pesa.com",
];

const MARKET_BY_COUNTRY = {
  CD: "vodacomDRC",
  EG: "vodafoneEG",
  GH: "vodafoneGHA",
  LS: "vodacomLES",
  MZ: "vodacomMOZ",
  TZ: "vodacomTZN",
};

function mapVodacomResponseCode(code) {
  const c = String(code ?? "").trim();
  if (c === "INS-0") return "succeeded";
  if (c === "INS-9" || c === "INS-2006") return "expired";
  if (c === "INS-10" || c === "INS-2051") return "processing";
  return "failed";
}

export function createVodacomMpesaConnector(providerRecord, config = {}, options = {}) {
  if (!providerRecord || typeof providerRecord.id !== "string" || typeof providerRecord.country !== "string") {
    throw new ConnectorConfigurationError("unknown", "Valid directory providerRecord is required.");
  }

  const providerId = providerRecord.id;
  const countryCode = providerRecord.country;
  const environment = config.environment === "production" ? "production" : "sandbox";
  const baseUrl = config.baseUrl
    ? assertAllowlistedBaseUrl(config.baseUrl, VODACOM_MPESA_ALLOWED_ORIGINS, providerId)
    : "https://openapi.m-pesa.com";

  const credentials = config.credentials || {};
  const apiKey = requireConfigString(credentials.apiKey, "credentials.apiKey", providerId);
  const serviceProviderCode = requireConfigString(
    String(credentials.serviceProviderCode ?? ""),
    "credentials.serviceProviderCode",
    providerId
  );
  const market =
    typeof credentials.market === "string" && credentials.market.trim()
      ? credentials.market.trim()
      : MARKET_BY_COUNTRY[countryCode] || `vodacom${countryCode}`;

  const envSegment = environment === "production" ? "openapi" : "sandbox";
  const originHeader =
    typeof credentials.origin === "string" && credentials.origin.trim()
      ? credentials.origin.trim()
      : "*";

  const fetchImpl = options.fetch ?? globalThis.fetch;

  return {
    providerId,
    countryCode,
    integrationStatus: "connector_built",
    supportedOperations: ["collect", "disburse", "transaction_status"],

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

      const { data } = await performJsonRequest({
        fetchImpl,
        providerId,
        url: `${baseUrl}/${envSegment}/ipg/v2/${encodeURIComponent(market)}/c2bPayment/singleStage/`,
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Origin: originHeader,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          input_Amount: String(amount),
          input_Country: countryCode,
          input_Currency: currency,
          input_CustomerMSISDN: phone.digits,
          input_ServiceProviderCode: serviceProviderCode,
          input_ThirdPartyConversationID: referenceId,
          input_TransactionReference: referenceId,
          input_PurchasedItemsDesc:
            typeof input?.description === "string" && input.description.trim()
              ? input.description.trim()
              : `Payment ${referenceId}`,
        }),
      });

      const responseCode = data?.output_ResponseCode;
      return {
        providerId,
        countryCode,
        referenceId,
        providerTransactionId:
          data?.output_TransactionID ?? data?.output_ConversationID ?? null,
        status: responseCode ? mapVodacomResponseCode(responseCode) : "processing",
        amount,
        currency,
        createdAt: new Date().toISOString(),
        rawStatus: responseCode || data?.output_ResponseDesc || "INS-0",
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

      const { data } = await performJsonRequest({
        fetchImpl,
        providerId,
        url: `${baseUrl}/${envSegment}/ipg/v2/${encodeURIComponent(market)}/b2cPayment/`,
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Origin: originHeader,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          input_Amount: String(amount),
          input_Country: countryCode,
          input_Currency: currency,
          input_CustomerMSISDN: phone.digits,
          input_ServiceProviderCode: serviceProviderCode,
          input_ThirdPartyConversationID: referenceId,
          input_TransactionReference: referenceId,
          input_PaymentItemsDesc:
            typeof input?.reason === "string" && input.reason.trim()
              ? input.reason.trim()
              : `Payout ${referenceId}`,
        }),
      });

      const responseCode = data?.output_ResponseCode;
      return {
        providerId,
        countryCode,
        referenceId,
        providerTransactionId:
          data?.output_TransactionID ?? data?.output_ConversationID ?? null,
        status: responseCode ? mapVodacomResponseCode(responseCode) : "processing",
        amount,
        currency,
        createdAt: new Date().toISOString(),
        rawStatus: responseCode || data?.output_ResponseDesc || "INS-0",
      };
    },

    async getTransactionStatus(transactionId) {
      const txId = assertReferenceId(transactionId, providerId);

      const { data } = await performJsonRequest({
        fetchImpl,
        providerId,
        url: `${baseUrl}/${envSegment}/ipg/v2/${encodeURIComponent(market)}/queryTransactionStatus/?input_QueryReference=${encodeURIComponent(txId)}&input_ServiceProviderCode=${encodeURIComponent(serviceProviderCode)}&input_ThirdPartyConversationID=${encodeURIComponent(txId)}&input_Country=${encodeURIComponent(countryCode)}`,
        method: "GET",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Origin: originHeader,
        },
      });

      const responseCode = data?.output_ResponseTransactionStatus || data?.output_ResponseCode;
      return {
        providerId,
        countryCode,
        transactionId: data?.output_TransactionID || txId,
        referenceId: data?.output_ThirdPartyConversationID ?? txId,
        status: mapVodacomResponseCode(responseCode),
        currency: providerRecord.currency,
        updatedAt: new Date().toISOString(),
        failureReason:
          mapVodacomResponseCode(responseCode) === "failed"
            ? data?.output_ResponseDesc ?? null
            : null,
      };
    },

    parseWebhook(input) {
      const { parsedBody, rawString } = parseWebhookInputPayload(input, providerId);

      let signatureVerified = null;
      if (typeof credentials.webhookSecret === "string" && credentials.webhookSecret) {
        const sig =
          getHeaderCaseInsensitive(input.headers, "x-mpesa-signature") ||
          getHeaderCaseInsensitive(input.headers, "x-webhook-signature");
        if (!sig || !verifyHmacSha256Hex(rawString, credentials.webhookSecret, sig)) {
          throw new ConnectorWebhookError(
            providerId,
            "INVALID_WEBHOOK_SIGNATURE",
            "Vodacom M-Pesa webhook signature verification failed."
          );
        }
        signatureVerified = true;
      }

      const code =
        parsedBody.input_ResultCode ??
        parsedBody.output_ResponseCode ??
        parsedBody.resultCode;
      const txId =
        parsedBody.input_TransactionID ??
        parsedBody.output_TransactionID ??
        parsedBody.transactionId;
      const refId =
        parsedBody.input_ThirdPartyConversationID ??
        parsedBody.output_ThirdPartyConversationID ??
        parsedBody.referenceId;

      if (!txId && !refId) {
        throw new ConnectorWebhookError(
          providerId,
          "INVALID_WEBHOOK_PAYLOAD",
          "Vodacom M-Pesa webhook payload missing transaction or conversation identifier."
        );
      }

      const status = mapVodacomResponseCode(code);
      return {
        providerId,
        countryCode,
        eventType: status === "succeeded" ? "payment.succeeded" : "payment.failed",
        transactionId: txId ? String(txId) : null,
        referenceId: refId ? String(refId) : null,
        providerReceiptNumber: txId ? String(txId) : null,
        status,
        amount:
          parsedBody.input_Amount !== undefined
            ? Number(parsedBody.input_Amount)
            : undefined,
        currency: parsedBody.input_Currency || providerRecord.currency,
        signatureVerified,
        failureReason:
          status === "failed"
            ? parsedBody.input_ResultDesc ?? parsedBody.output_ResponseDesc ?? null
            : null,
        rawPayload: parsedBody,
      };
    },
  };
}
