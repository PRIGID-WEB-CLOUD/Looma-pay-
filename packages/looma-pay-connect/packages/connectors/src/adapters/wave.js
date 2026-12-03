import {
  assertAllowlistedBaseUrl,
  assertCurrency,
  assertHttpsUrl,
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

const WAVE_ALLOWED_ORIGINS = ["https://api.wave.com"];

function mapWaveCheckoutStatus(paymentStatus, checkoutStatus) {
  const p = String(paymentStatus || "").toLowerCase();
  const c = String(checkoutStatus || "").toLowerCase();
  if (p === "succeeded") return "succeeded";
  if (p === "cancelled") return "cancelled";
  if (c === "expired") return "expired";
  if (p === "processing") return "processing";
  return "pending";
}

function mapWavePayoutStatus(status) {
  const s = String(status || "").toLowerCase();
  if (s === "succeeded") return "succeeded";
  if (s === "failed") return "failed";
  if (s === "reversed") return "cancelled";
  if (s === "processing") return "processing";
  return "pending";
}

function verifyWaveSignatureHeader(headerValue, rawBody, webhookSecret, providerId) {
  if (!headerValue) {
    throw new ConnectorWebhookError(
      providerId,
      "INVALID_WEBHOOK_SIGNATURE",
      "Missing Wave-Signature header."
    );
  }
  const parts = String(headerValue)
    .split(",")
    .map((part) => part.trim().split("="));

  let timestamp = null;
  const signatures = [];
  for (const [k, v] of parts) {
    if (k === "t" && v) timestamp = v;
    if (k === "v1" && v) signatures.push(v);
  }

  if (!timestamp || signatures.length === 0) {
    throw new ConnectorWebhookError(
      providerId,
      "INVALID_WEBHOOK_SIGNATURE",
      "Malformed Wave-Signature header; expected 't=<timestamp>,v1=<signature>'."
    );
  }

  const signedPayload = `${timestamp}${rawBody}`;
  const valid = signatures.some((sig) => verifyHmacSha256Hex(signedPayload, webhookSecret, sig));
  if (!valid) {
    throw new ConnectorWebhookError(
      providerId,
      "INVALID_WEBHOOK_SIGNATURE",
      "Wave-Signature HMAC-SHA256 verification failed."
    );
  }
  return true;
}

export function createWaveConnector(providerRecord, config = {}, options = {}) {
  if (!providerRecord || typeof providerRecord.id !== "string" || typeof providerRecord.country !== "string") {
    throw new ConnectorConfigurationError("unknown", "Valid directory providerRecord is required.");
  }

  const providerId = providerRecord.id;
  const countryCode = providerRecord.country;
  const baseUrl = config.baseUrl
    ? assertAllowlistedBaseUrl(config.baseUrl, WAVE_ALLOWED_ORIGINS, providerId)
    : "https://api.wave.com";

  const credentials = config.credentials || {};
  const apiKey = requireConfigString(credentials.apiKey, "credentials.apiKey", providerId);
  const fetchImpl = options.fetch ?? globalThis.fetch;

  return {
    providerId,
    countryCode,
    integrationStatus: "connector_built",
    supportedOperations: ["collect", "disburse", "balance_inquiry", "transaction_status"],

    async collect(input) {
      const referenceId = assertReferenceId(input?.referenceId, providerId);
      const amount = assertPositiveAmount(input?.amount, providerId);
      const currency = assertCurrency(input?.currency, providerRecord, providerId);
      const successUrl = assertHttpsUrl(
        input?.successUrl ?? input?.callbackUrl,
        "successUrl",
        providerId,
        { required: true }
      );
      const errorUrl = assertHttpsUrl(
        input?.errorUrl ?? successUrl,
        "errorUrl",
        providerId,
        { required: true }
      );

      const { data } = await performJsonRequest({
        fetchImpl,
        providerId,
        url: `${baseUrl}/v1/checkout/sessions`,
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          amount: String(amount),
          currency,
          client_reference: referenceId,
          success_url: successUrl,
          error_url: errorUrl,
        }),
      });

      return {
        providerId,
        countryCode,
        referenceId,
        providerTransactionId: data?.id ?? null,
        status: mapWaveCheckoutStatus(data?.payment_status, data?.checkout_status),
        amount,
        currency,
        createdAt: data?.when_created || new Date().toISOString(),
        rawStatus: data?.payment_status || data?.checkout_status || "processing",
        checkoutUrl: data?.wave_launch_url ?? null,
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

      const payload = {
        currency,
        receive_amount: String(amount),
        mobile: phone.e164,
        client_reference: referenceId,
      };
      if (typeof input?.recipientName === "string" && input.recipientName.trim()) {
        payload.name = input.recipientName.trim();
      }
      if (typeof input?.reason === "string" && input.reason.trim()) {
        payload.payment_reason = input.reason.trim();
      }

      const { data } = await performJsonRequest({
        fetchImpl,
        providerId,
        url: `${baseUrl}/v1/payout`,
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          "Idempotency-Key": referenceId,
        },
        body: JSON.stringify(payload),
      });

      return {
        providerId,
        countryCode,
        referenceId,
        providerTransactionId: data?.id ?? null,
        status: mapWavePayoutStatus(data?.status),
        amount,
        currency,
        createdAt: data?.timestamp || new Date().toISOString(),
        rawStatus: data?.status || "processing",
      };
    },

    async getTransactionStatus(transactionId, statusOptions = {}) {
      const txId = assertReferenceId(transactionId, providerId);
      const isPayout =
        statusOptions?.product === "disbursement" ||
        (statusOptions?.product !== "collection" && txId.startsWith("pt-"));

      const endpoint = isPayout
        ? `${baseUrl}/v1/payout/${encodeURIComponent(txId)}`
        : `${baseUrl}/v1/checkout/sessions/${encodeURIComponent(txId)}`;

      const { data } = await performJsonRequest({
        fetchImpl,
        providerId,
        url: endpoint,
        method: "GET",
        headers: {
          Authorization: `Bearer ${apiKey}`,
        },
      });

      const status = isPayout
        ? mapWavePayoutStatus(data?.status)
        : mapWaveCheckoutStatus(data?.payment_status, data?.checkout_status);

      const rawAmount = isPayout ? data?.receive_amount : data?.amount;

      return {
        providerId,
        countryCode,
        transactionId: data?.id || txId,
        referenceId: data?.client_reference ?? null,
        status,
        amount: rawAmount !== undefined ? Number(rawAmount) : undefined,
        currency: data?.currency ?? providerRecord.currency,
        updatedAt: data?.when_completed || data?.timestamp || new Date().toISOString(),
        failureReason: data?.payout_error?.error_message ?? data?.last_payment_error?.message ?? null,
      };
    },

    async getBalance() {
      const { data } = await performJsonRequest({
        fetchImpl,
        providerId,
        url: `${baseUrl}/v1/balance`,
        method: "GET",
        headers: {
          Authorization: `Bearer ${apiKey}`,
        },
      });

      return {
        providerId,
        countryCode,
        availableBalance: Number(data?.amount ?? 0),
        currency: data?.currency ?? providerRecord.currency,
        retrievedAt: new Date().toISOString(),
      };
    },

    parseWebhook(input) {
      const { parsedBody, rawString } = parseWebhookInputPayload(input, providerId);

      let signatureVerified = null;
      if (typeof credentials.webhookSecret === "string" && credentials.webhookSecret) {
        const header = getHeaderCaseInsensitive(input.headers, "wave-signature");
        signatureVerified = verifyWaveSignatureHeader(
          header,
          rawString,
          credentials.webhookSecret,
          providerId
        );
      }

      const eventType = parsedBody.type ? String(parsedBody.type) : null;
      const data = parsedBody.data;
      if (!eventType || !data || typeof data !== "object") {
        throw new ConnectorWebhookError(
          providerId,
          "INVALID_WEBHOOK_PAYLOAD",
          "Wave webhook payload missing type or data object."
        );
      }

      const isPayout = eventType.startsWith("payout.");
      let status;
      if (eventType.endsWith(".completed")) {
        status = "succeeded";
      } else if (eventType.endsWith(".failed")) {
        status = "failed";
      } else if (isPayout) {
        status = mapWavePayoutStatus(data.status);
      } else {
        status = mapWaveCheckoutStatus(data.payment_status, data.checkout_status);
      }

      const rawAmount = isPayout ? data.receive_amount : data.amount;

      return {
        providerId,
        countryCode,
        eventType,
        transactionId: data.id ? String(data.id) : null,
        referenceId: data.client_reference ? String(data.client_reference) : null,
        providerReceiptNumber: data.transaction_id ? String(data.transaction_id) : (data.id ? String(data.id) : null),
        status,
        amount: rawAmount !== undefined ? Number(rawAmount) : undefined,
        currency: data.currency ?? providerRecord.currency,
        signatureVerified,
        failureReason: data.payout_error?.error_message ?? data.last_payment_error?.message ?? null,
        rawPayload: parsedBody,
      };
    },
  };
}
