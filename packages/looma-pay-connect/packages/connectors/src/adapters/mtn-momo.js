import crypto from "node:crypto";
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

const MTN_ALLOWED_ORIGINS = [
  "https://sandbox.momodeveloper.mtn.com",
  "https://proxy.momoapi.mtn.com",
];

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function mapMtnStatus(rawStatus) {
  const normalized = String(rawStatus || "").toUpperCase();
  if (normalized === "SUCCESSFUL") return "succeeded";
  if (normalized === "FAILED") return "failed";
  if (normalized === "REJECTED") return "cancelled";
  if (normalized === "TIMEOUT" || normalized === "EXPIRED") return "expired";
  return "pending";
}

function resolveProductCreds(credentials, product, providerId) {
  const nested = credentials?.[product] && typeof credentials[product] === "object"
    ? credentials[product]
    : null;

  if (product === "collection") {
    const subscriptionKey = requireConfigString(
      nested?.subscriptionKey ?? credentials?.subscriptionKey,
      "credentials.subscriptionKey",
      providerId
    );
    const apiUser = requireConfigString(
      nested?.apiUser ?? credentials?.apiUser,
      "credentials.apiUser",
      providerId
    );
    const apiKey = requireConfigString(
      nested?.apiKey ?? credentials?.apiKey,
      "credentials.apiKey",
      providerId
    );
    return { subscriptionKey, apiUser, apiKey };
  }

  const subscriptionKey = requireConfigString(
    nested?.subscriptionKey ?? credentials?.disbursementSubscriptionKey,
    "credentials.disbursement.subscriptionKey",
    providerId
  );
  const apiUser = requireConfigString(
    nested?.apiUser ?? credentials?.disbursementApiUser,
    "credentials.disbursement.apiUser",
    providerId
  );
  const apiKey = requireConfigString(
    nested?.apiKey ?? credentials?.disbursementApiKey,
    "credentials.disbursement.apiKey",
    providerId
  );
  return { subscriptionKey, apiUser, apiKey };
}

export function createMtnMomoConnector(providerRecord, config = {}, options = {}) {
  if (!providerRecord || typeof providerRecord.id !== "string" || typeof providerRecord.country !== "string") {
    throw new ConnectorConfigurationError("unknown", "Valid directory providerRecord is required.");
  }

  const providerId = providerRecord.id;
  const countryCode = providerRecord.country;
  const environment = config.environment === "production" ? "production" : "sandbox";

  const defaultOrigin =
    environment === "production"
      ? "https://proxy.momoapi.mtn.com"
      : "https://sandbox.momodeveloper.mtn.com";

  const baseUrl = config.baseUrl
    ? assertAllowlistedBaseUrl(config.baseUrl, MTN_ALLOWED_ORIGINS, providerId)
    : defaultOrigin;

  const credentials = config.credentials || {};
  // Validate collection credentials upfront
  resolveProductCreds(credentials, "collection", providerId);

  const targetEnvironment =
    typeof credentials.targetEnvironment === "string" && credentials.targetEnvironment.trim()
      ? credentials.targetEnvironment.trim()
      : environment === "sandbox"
        ? "sandbox"
        : null;

  if (!targetEnvironment) {
    throw new ConnectorConfigurationError(
      providerId,
      `Missing credentials.targetEnvironment for MTN MoMo production '${providerId}' (e.g. 'mtnghana', 'mtnuganda').`
    );
  }

  const fetchImpl = options.fetch ?? globalThis.fetch;
  const tokenCache = new Map();

  async function getAccessToken(product) {
    const now = Date.now();
    const cached = tokenCache.get(product);
    if (cached && cached.expiresAt > now + 30_000) {
      return cached;
    }

    const creds = resolveProductCreds(credentials, product, providerId);
    const basic = Buffer.from(`${creds.apiUser}:${creds.apiKey}`, "utf8").toString("base64");

    const { data } = await performJsonRequest({
      fetchImpl,
      providerId,
      url: `${baseUrl}/${product}/token/`,
      method: "POST",
      headers: {
        Authorization: `Basic ${basic}`,
        "Ocp-Apim-Subscription-Key": creds.subscriptionKey,
      },
    });

    const accessToken = data?.access_token;
    if (!accessToken) {
      throw new ConnectorConfigurationError(
        providerId,
        `MTN MoMo '${product}' token response did not contain access_token.`
      );
    }

    const expiresInMs = (Number(data.expires_in) || 3600) * 1000;
    const entry = {
      accessToken,
      subscriptionKey: creds.subscriptionKey,
      expiresAt: now + expiresInMs,
    };
    tokenCache.set(product, entry);
    return entry;
  }

  return {
    providerId,
    countryCode,
    integrationStatus: "connector_built",
    supportedOperations: Array.isArray(providerRecord.supported_operations)
      ? [...providerRecord.supported_operations]
      : ["collect", "disburse", "balance_inquiry", "transaction_status"],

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
      const callbackUrl = assertHttpsUrl(input?.callbackUrl, "callbackUrl", providerId);

      const mtnReferenceId = UUID_REGEX.test(referenceId) ? referenceId : crypto.randomUUID();
      const { accessToken, subscriptionKey } = await getAccessToken("collection");

      const headers = {
        Authorization: `Bearer ${accessToken}`,
        "X-Reference-Id": mtnReferenceId,
        "X-Target-Environment": targetEnvironment,
        "Ocp-Apim-Subscription-Key": subscriptionKey,
        "Content-Type": "application/json",
      };
      if (callbackUrl) {
        headers["X-Callback-Url"] = callbackUrl;
      }

      await performJsonRequest({
        fetchImpl,
        providerId,
        url: `${baseUrl}/collection/v1_0/requesttopay`,
        method: "POST",
        headers,
        body: JSON.stringify({
          amount: String(amount),
          currency,
          externalId: referenceId,
          payer: {
            partyIdType: "MSISDN",
            partyId: phone.digits,
          },
          payerMessage: input?.description || `Payment ${referenceId}`,
          payeeNote: input?.description || `Payment ${referenceId}`,
        }),
      });

      return {
        providerId,
        countryCode,
        referenceId,
        providerTransactionId: mtnReferenceId,
        status: "pending",
        amount,
        currency,
        createdAt: new Date().toISOString(),
        rawStatus: "PENDING",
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

      const mtnReferenceId = UUID_REGEX.test(referenceId) ? referenceId : crypto.randomUUID();
      const { accessToken, subscriptionKey } = await getAccessToken("disbursement");

      await performJsonRequest({
        fetchImpl,
        providerId,
        url: `${baseUrl}/disbursement/v1_0/transfer`,
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "X-Reference-Id": mtnReferenceId,
          "X-Target-Environment": targetEnvironment,
          "Ocp-Apim-Subscription-Key": subscriptionKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          amount: String(amount),
          currency,
          externalId: referenceId,
          payee: {
            partyIdType: "MSISDN",
            partyId: phone.digits,
          },
          payerMessage: input?.reason || `Payout ${referenceId}`,
          payeeNote: input?.reason || `Payout ${referenceId}`,
        }),
      });

      return {
        providerId,
        countryCode,
        referenceId,
        providerTransactionId: mtnReferenceId,
        status: "pending",
        amount,
        currency,
        createdAt: new Date().toISOString(),
        rawStatus: "PENDING",
      };
    },

    async getTransactionStatus(transactionId, statusOptions = {}) {
      const txId = assertReferenceId(transactionId, providerId);
      const product = statusOptions?.product === "disbursement" ? "disbursement" : "collection";
      const resource = product === "disbursement" ? "transfer" : "requesttopay";
      const { accessToken, subscriptionKey } = await getAccessToken(product);

      const { data } = await performJsonRequest({
        fetchImpl,
        providerId,
        url: `${baseUrl}/${product}/v1_0/${resource}/${encodeURIComponent(txId)}`,
        method: "GET",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "X-Target-Environment": targetEnvironment,
          "Ocp-Apim-Subscription-Key": subscriptionKey,
        },
      });

      return {
        providerId,
        countryCode,
        transactionId: txId,
        referenceId: data?.externalId ?? null,
        status: mapMtnStatus(data?.status),
        amount: data?.amount !== undefined ? Number(data.amount) : undefined,
        currency: data?.currency ?? providerRecord.currency,
        updatedAt: new Date().toISOString(),
        failureReason: data?.reason ?? null,
      };
    },

    async getBalance(balanceOptions = {}) {
      const product = balanceOptions?.product === "disbursement" ? "disbursement" : "collection";
      const { accessToken, subscriptionKey } = await getAccessToken(product);

      const { data } = await performJsonRequest({
        fetchImpl,
        providerId,
        url: `${baseUrl}/${product}/v1_0/account/balance`,
        method: "GET",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "X-Target-Environment": targetEnvironment,
          "Ocp-Apim-Subscription-Key": subscriptionKey,
        },
      });

      return {
        providerId,
        countryCode,
        availableBalance: Number(data?.availableBalance ?? 0),
        currency: data?.currency ?? providerRecord.currency,
        retrievedAt: new Date().toISOString(),
      };
    },

    parseWebhook(input) {
      const { parsedBody, rawString } = parseWebhookInputPayload(input, providerId);

      let signatureVerified = null;
      if (typeof credentials.webhookSecret === "string" && credentials.webhookSecret) {
        const sigHeader =
          getHeaderCaseInsensitive(input.headers, "x-momo-signature") ||
          getHeaderCaseInsensitive(input.headers, "x-callback-signature");
        if (!sigHeader || !verifyHmacSha256Hex(rawString, credentials.webhookSecret, sigHeader)) {
          throw new ConnectorWebhookError(
            providerId,
            "INVALID_WEBHOOK_SIGNATURE",
            `Invalid or missing MTN MoMo webhook signature for '${providerId}'.`
          );
        }
        signatureVerified = true;
      }

      if (!parsedBody.status && !parsedBody.financialTransactionId && !parsedBody.externalId) {
        throw new ConnectorWebhookError(
          providerId,
          "INVALID_WEBHOOK_PAYLOAD",
          "MTN MoMo webhook payload missing status, externalId, or financialTransactionId."
        );
      }

      const status = mapMtnStatus(parsedBody.status);
      const isDisbursement = Boolean(parsedBody.payee && !parsedBody.payer);

      return {
        providerId,
        countryCode,
        eventType: isDisbursement
          ? `disbursement.${status}`
          : `collection.${status}`,
        transactionId: parsedBody.financialTransactionId
          ? String(parsedBody.financialTransactionId)
          : parsedBody.referenceId
            ? String(parsedBody.referenceId)
            : null,
        referenceId: parsedBody.externalId ? String(parsedBody.externalId) : null,
        providerReceiptNumber: parsedBody.financialTransactionId
          ? String(parsedBody.financialTransactionId)
          : null,
        status,
        amount: parsedBody.amount !== undefined ? Number(parsedBody.amount) : undefined,
        currency: parsedBody.currency ?? providerRecord.currency,
        signatureVerified,
        failureReason: parsedBody.reason ? String(parsedBody.reason) : null,
        rawPayload: parsedBody,
      };
    },
  };
}
