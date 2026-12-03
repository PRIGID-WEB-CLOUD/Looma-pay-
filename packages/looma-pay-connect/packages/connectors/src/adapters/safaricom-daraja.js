import {
  assertAllowlistedBaseUrl,
  assertCurrency,
  assertHttpsUrl,
  assertPositiveAmount,
  assertReferenceId,
  ConnectorConfigurationError,
  ConnectorRequestError,
  ConnectorUnsupportedOperationError,
  ConnectorWebhookError,
  normalizePhoneForProvider,
  parseWebhookInputPayload,
  performJsonRequest,
  requireConfigString,
} from "../errors.js";

const DARAJA_ALLOWED_ORIGINS = [
  "https://sandbox.safaricom.co.ke",
  "https://api.safaricom.co.ke",
  "https://apisandbox.safaricom.et",
  "https://api.safaricom.et",
];

function formatDarajaTimestamp(date = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return (
    String(date.getUTCFullYear()) +
    pad(date.getUTCMonth() + 1) +
    pad(date.getUTCDate()) +
    pad(date.getUTCHours()) +
    pad(date.getUTCMinutes()) +
    pad(date.getUTCSeconds())
  );
}

function mapDarajaResultCode(code) {
  const str = String(code ?? "").trim();
  if (str === "0") return "succeeded";
  if (str === "1032") return "cancelled";
  if (str === "1037") return "expired";
  if (str === "4999") return "processing";
  return "failed";
}

function extractNameValueItems(items) {
  const map = new Map();
  if (!Array.isArray(items)) return map;
  for (const item of items) {
    if (item && typeof item.Name === "string") {
      map.set(item.Name, item.Value);
    } else if (item && typeof item.Key === "string") {
      map.set(item.Key, item.Value);
    }
  }
  return map;
}

export function createSafaricomDarajaConnector(providerRecord, config = {}, options = {}) {
  if (!providerRecord || typeof providerRecord.id !== "string" || typeof providerRecord.country !== "string") {
    throw new ConnectorConfigurationError("unknown", "Valid directory providerRecord is required.");
  }

  const providerId = providerRecord.id;
  const countryCode = providerRecord.country;
  const environment = config.environment === "production" ? "production" : "sandbox";

  const defaultOrigin =
    countryCode === "ET"
      ? environment === "production"
        ? "https://api.safaricom.et"
        : "https://apisandbox.safaricom.et"
      : environment === "production"
      ? "https://api.safaricom.co.ke"
      : "https://sandbox.safaricom.co.ke";

  const baseUrl = config.baseUrl
    ? assertAllowlistedBaseUrl(config.baseUrl, DARAJA_ALLOWED_ORIGINS, providerId)
    : defaultOrigin;

  const credentials = config.credentials || {};
  const consumerKey = requireConfigString(credentials.consumerKey, "credentials.consumerKey", providerId);
  const consumerSecret = requireConfigString(credentials.consumerSecret, "credentials.consumerSecret", providerId);
  const shortCode = requireConfigString(String(credentials.shortCode ?? ""), "credentials.shortCode", providerId);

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
      url: `${baseUrl}/oauth/v1/generate?grant_type=client_credentials`,
      method: "GET",
      headers: {
        Authorization: `Basic ${basic}`,
      },
    });

    if (!data?.access_token) {
      throw new ConnectorConfigurationError(
        providerId,
        "Safaricom Daraja OAuth response did not include access_token."
      );
    }

    const expiresInMs = (Number(data.expires_in) || 3599) * 1000;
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

      const passkey = requireConfigString(credentials.passkey, "credentials.passkey", providerId);
      const callbackUrl = assertHttpsUrl(
        input?.callbackUrl ?? credentials.callbackUrl,
        "callbackUrl",
        providerId,
        { required: true }
      );

      const timestamp = formatDarajaTimestamp();
      const password = Buffer.from(`${shortCode}${passkey}${timestamp}`, "utf8").toString("base64");
      const token = await getAccessToken();

      const { data } = await performJsonRequest({
        fetchImpl,
        providerId,
        url: `${baseUrl}/mpesa/stkpush/v1/processrequest`,
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          BusinessShortCode: shortCode,
          Password: password,
          Timestamp: timestamp,
          TransactionType: credentials.transactionType || "CustomerPayBillOnline",
          Amount: Math.round(amount),
          PartyA: phone.digits,
          PartyB: shortCode,
          PhoneNumber: phone.digits,
          CallBackURL: callbackUrl,
          AccountReference: referenceId.slice(0, 12),
          TransactionDesc: (input?.description || referenceId).slice(0, 13),
        }),
      });

      if (String(data?.ResponseCode ?? "") !== "0") {
        throw new ConnectorRequestError(
          providerId,
          `Daraja STK Push rejected: ${data?.ResponseDescription || "Unknown error"}`,
          { providerCode: String(data?.ResponseCode ?? ""), responseBody: data }
        );
      }

      return {
        providerId,
        countryCode,
        referenceId,
        providerTransactionId: data.CheckoutRequestID ?? null,
        status: "pending",
        amount,
        currency,
        createdAt: new Date().toISOString(),
        rawStatus: data.ResponseDescription || "Accepted",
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

      const initiatorName = requireConfigString(
        credentials.initiatorName,
        "credentials.initiatorName",
        providerId
      );
      const securityCredential = requireConfigString(
        credentials.securityCredential,
        "credentials.securityCredential",
        providerId
      );
      const resultUrl = assertHttpsUrl(
        input?.callbackUrl ?? credentials.resultUrl,
        "credentials.resultUrl",
        providerId,
        { required: true }
      );
      const timeoutUrl = assertHttpsUrl(
        credentials.timeoutUrl ?? resultUrl,
        "credentials.timeoutUrl",
        providerId,
        { required: true }
      );

      const token = await getAccessToken();

      const { data } = await performJsonRequest({
        fetchImpl,
        providerId,
        url: `${baseUrl}/mpesa/b2c/v3/paymentrequest`,
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          OriginatorConversationID: referenceId,
          InitiatorName: initiatorName,
          SecurityCredential: securityCredential,
          CommandID: credentials.commandId || "BusinessPayment",
          Amount: Math.round(amount),
          PartyA: shortCode,
          PartyB: phone.digits,
          Remarks: input?.reason || `Payout ${referenceId}`,
          QueueTimeOutURL: timeoutUrl,
          ResultURL: resultUrl,
          Occasion: input?.metadata?.occasion || referenceId,
        }),
      });

      if (String(data?.ResponseCode ?? "") !== "0") {
        throw new ConnectorRequestError(
          providerId,
          `Daraja B2C payout rejected: ${data?.ResponseDescription || "Unknown error"}`,
          { providerCode: String(data?.ResponseCode ?? ""), responseBody: data }
        );
      }

      return {
        providerId,
        countryCode,
        referenceId,
        providerTransactionId: data.ConversationID ?? null,
        status: "pending",
        amount,
        currency,
        createdAt: new Date().toISOString(),
        rawStatus: data.ResponseDescription || "Accepted",
      };
    },

    async getTransactionStatus(transactionId) {
      const txId = assertReferenceId(transactionId, providerId);
      const passkey = requireConfigString(credentials.passkey, "credentials.passkey", providerId);
      const timestamp = formatDarajaTimestamp();
      const password = Buffer.from(`${shortCode}${passkey}${timestamp}`, "utf8").toString("base64");
      const token = await getAccessToken();

      const { data } = await performJsonRequest({
        fetchImpl,
        providerId,
        url: `${baseUrl}/mpesa/stkpushquery/v1/query`,
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          BusinessShortCode: shortCode,
          Password: password,
          Timestamp: timestamp,
          CheckoutRequestID: txId,
        }),
      });

      const status = data?.ResultCode !== undefined ? mapDarajaResultCode(data.ResultCode) : "pending";

      return {
        providerId,
        countryCode,
        transactionId: data?.CheckoutRequestID || txId,
        referenceId: data?.MerchantRequestID ?? null,
        status,
        currency: providerRecord.currency,
        updatedAt: new Date().toISOString(),
        failureReason: status === "succeeded" ? null : (data?.ResultDesc ?? null),
      };
    },

    async getBalance() {
      throw new ConnectorUnsupportedOperationError(providerId, "balance_inquiry");
    },

    parseWebhook(input) {
      const { parsedBody } = parseWebhookInputPayload(input, providerId);

      // Case 1: STK Push Callback
      if (parsedBody?.Body?.stkCallback) {
        const cb = parsedBody.Body.stkCallback;
        const meta = extractNameValueItems(cb.CallbackMetadata?.Item);
        const status = mapDarajaResultCode(cb.ResultCode);
        const receipt = meta.get("MpesaReceiptNumber") ? String(meta.get("MpesaReceiptNumber")) : null;
        const amount = meta.get("Amount") !== undefined ? Number(meta.get("Amount")) : undefined;

        return {
          providerId,
          countryCode,
          eventType: `stk_push.${status}`,
          transactionId: cb.CheckoutRequestID ? String(cb.CheckoutRequestID) : null,
          referenceId: cb.MerchantRequestID ? String(cb.MerchantRequestID) : null,
          providerReceiptNumber: receipt,
          status,
          amount,
          currency: providerRecord.currency,
          signatureVerified: null,
          failureReason: status === "succeeded" ? null : (cb.ResultDesc ? String(cb.ResultDesc) : null),
          rawPayload: parsedBody,
        };
      }

      // Case 2: B2C Result Callback
      if (parsedBody?.Result) {
        const r = parsedBody.Result;
        const params = extractNameValueItems(r.ResultParameters?.ResultParameter);
        const status = mapDarajaResultCode(r.ResultCode);
        const receipt = params.get("TransactionReceipt") ?? r.TransactionID ?? null;
        const amount = params.get("TransactionAmount") !== undefined
          ? Number(params.get("TransactionAmount"))
          : undefined;

        return {
          providerId,
          countryCode,
          eventType: `b2c.${status}`,
          transactionId: r.ConversationID ? String(r.ConversationID) : null,
          referenceId: r.OriginatorConversationID ? String(r.OriginatorConversationID) : null,
          providerReceiptNumber: receipt ? String(receipt) : null,
          status,
          amount,
          currency: providerRecord.currency,
          signatureVerified: null,
          failureReason: status === "succeeded" ? null : (r.ResultDesc ? String(r.ResultDesc) : null),
          rawPayload: parsedBody,
        };
      }

      throw new ConnectorWebhookError(
        providerId,
        "INVALID_WEBHOOK_PAYLOAD",
        "Safaricom Daraja webhook payload missing Body.stkCallback or Result object."
      );
    },
  };
}
