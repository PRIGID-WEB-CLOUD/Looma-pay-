import crypto from "node:crypto";
import {
  ConnectorNotImplementedError,
  ConnectorUnsupportedOperationError,
} from "../../js-sdk/src/connector.js";
import { resolveMobileMoneyByPhone } from "../../js-sdk/src/index.js";

export { ConnectorNotImplementedError, ConnectorUnsupportedOperationError };

export class ConnectorConfigurationError extends Error {
  constructor(providerId, message) {
    super(message);
    this.name = "ConnectorConfigurationError";
    this.code = "CONNECTOR_CONFIGURATION_ERROR";
    this.providerId = providerId;
  }
}

export class ConnectorValidationError extends Error {
  constructor(providerId, message, field = null) {
    super(message);
    this.name = "ConnectorValidationError";
    this.code = "CONNECTOR_VALIDATION_ERROR";
    this.providerId = providerId;
    this.field = field;
  }
}

export class ConnectorRequestError extends Error {
  constructor(providerId, message, { statusCode = null, providerCode = null, responseBody = null } = {}) {
    super(message);
    this.name = "ConnectorRequestError";
    this.code = "CONNECTOR_REQUEST_ERROR";
    this.providerId = providerId;
    this.statusCode = statusCode;
    this.providerCode = providerCode;
    this.responseBody = responseBody;
  }
}

export class ConnectorWebhookError extends Error {
  constructor(providerId, code, message) {
    super(message);
    this.name = "ConnectorWebhookError";
    this.code = code;
    this.providerId = providerId;
  }
}

export function requireConfigString(value, fieldName, providerId) {
  if (typeof value !== "string" || !value.trim()) {
    throw new ConnectorConfigurationError(
      providerId,
      `Missing required runtime credential or configuration field '${fieldName}' for provider '${providerId}'. ` +
        `Looma Pay must supply merchant credentials at connector instantiation.`
    );
  }
  return value.trim();
}

export function assertAllowlistedBaseUrl(urlString, allowedOrigins, providerId) {
  let parsed;
  try {
    parsed = new URL(urlString);
  } catch {
    throw new ConnectorConfigurationError(
      providerId,
      `Invalid baseUrl '${urlString}' for provider '${providerId}'.`
    );
  }

  if (parsed.protocol !== "https:") {
    throw new ConnectorConfigurationError(
      providerId,
      `baseUrl must use https:// for provider '${providerId}'.`
    );
  }

  if (!allowedOrigins.includes(parsed.origin)) {
    throw new ConnectorConfigurationError(
      providerId,
      `Untrusted baseUrl origin '${parsed.origin}' for provider '${providerId}'. ` +
        `Allowed official origins: ${allowedOrigins.join(", ")}`
    );
  }

  return parsed.origin;
}

export function assertPositiveAmount(amount, providerId) {
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) {
    throw new ConnectorValidationError(
      providerId,
      "Transaction amount must be a finite positive number.",
      "amount"
    );
  }
  return amount;
}

export function assertReferenceId(referenceId, providerId) {
  if (typeof referenceId !== "string" || !referenceId.trim()) {
    throw new ConnectorValidationError(
      providerId,
      "referenceId must be a non-empty string.",
      "referenceId"
    );
  }
  return referenceId.trim();
}

export function assertCurrency(requestedCurrency, providerRecord, providerId) {
  if (typeof requestedCurrency !== "string" || !/^[A-Z]{3}$/.test(requestedCurrency.trim().toUpperCase())) {
    throw new ConnectorValidationError(
      providerId,
      `Invalid ISO 4217 currency '${requestedCurrency}'.`,
      "currency"
    );
  }
  const normalized = requestedCurrency.trim().toUpperCase();
  if (providerRecord) {
    const allowed = Array.isArray(providerRecord.supported_currencies) && providerRecord.supported_currencies.length > 0
      ? providerRecord.supported_currencies
      : providerRecord.currency
        ? [providerRecord.currency]
        : [];
    if (allowed.length > 0 && !allowed.includes(normalized)) {
      throw new ConnectorValidationError(
        providerId,
        `Currency '${normalized}' is not supported by provider '${providerId}' (supported: ${allowed.join(", ")}).`,
        "currency"
      );
    }
  }
  return normalized;
}

export function assertHttpsUrl(url, fieldName, providerId, { required = false } = {}) {
  if (url === undefined || url === null || url === "") {
    if (required) {
      throw new ConnectorValidationError(
        providerId,
        `${fieldName} is required and must be a valid https:// URL.`,
        fieldName
      );
    }
    return null;
  }
  let parsed;
  try {
    parsed = new URL(String(url));
  } catch {
    throw new ConnectorValidationError(
      providerId,
      `${fieldName} must be a valid https:// URL.`,
      fieldName
    );
  }
  if (parsed.protocol !== "https:") {
    throw new ConnectorValidationError(
      providerId,
      `${fieldName} must use https://.`,
      fieldName
    );
  }
  return parsed.toString();
}

export function normalizePhoneForProvider(phone, countryCode, providerId, fieldName = "phoneNumber") {
  if (typeof phone !== "string" || !phone.trim()) {
    throw new ConnectorValidationError(
      providerId,
      `${fieldName} must be a non-empty phone number string.`,
      fieldName
    );
  }

  try {
    const resolved = resolveMobileMoneyByPhone(phone, countryCode || null);
    return {
      e164: resolved.normalized_phone,
      digits: resolved.normalized_phone.replace(/^\+/, ""),
      national: resolved.national_number,
    };
  } catch (err) {
    throw new ConnectorValidationError(
      providerId,
      err?.message || `Invalid ${fieldName} for country '${countryCode}'.`,
      fieldName
    );
  }
}

export function assertBankAccountIdentifier(accountOrIban, providerId, fieldName = "accountNumber") {
  if (typeof accountOrIban !== "string" || !accountOrIban.trim()) {
    throw new ConnectorValidationError(
      providerId,
      `${fieldName} must be a non-empty bank account number or IBAN.`,
      fieldName
    );
  }
  const normalized = accountOrIban.trim().replace(/[\s-]/g, "").toUpperCase();
  if (!/^[A-Z0-9]{6,34}$/.test(normalized)) {
    throw new ConnectorValidationError(
      providerId,
      `${fieldName} must be a valid 6-34 character alphanumeric bank account number or IBAN.`,
      fieldName
    );
  }
  return normalized;
}

export function getHeaderCaseInsensitive(headers, name) {
  if (!headers || typeof headers !== "object") return null;
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target && v !== undefined && v !== null) {
      return Array.isArray(v) ? String(v[0]) : String(v);
    }
  }
  return null;
}

export function verifyHmacSha256Hex(payloadString, secret, providedHex) {
  if (typeof payloadString !== "string" || typeof secret !== "string" || !secret) {
    return false;
  }
  if (typeof providedHex !== "string" || !/^[0-9a-fA-F]{64}$/.test(providedHex.trim())) {
    return false;
  }
  const expectedHex = crypto.createHmac("sha256", secret).update(payloadString, "utf8").digest("hex");
  const actualBuf = Buffer.from(providedHex.trim().toLowerCase(), "hex");
  const expectedBuf = Buffer.from(expectedHex, "hex");
  if (actualBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export function parseWebhookInputPayload(input, providerId) {
  if (!input || typeof input !== "object") {
    throw new ConnectorWebhookError(
      providerId,
      "INVALID_WEBHOOK_PAYLOAD",
      "Webhook input must be an object containing body or rawBody."
    );
  }

  let parsedBody = input.body;
  let rawString = typeof input.rawBody === "string" ? input.rawBody : null;

  if (parsedBody === undefined && rawString !== null) {
    try {
      parsedBody = JSON.parse(rawString);
    } catch {
      throw new ConnectorWebhookError(
        providerId,
        "INVALID_WEBHOOK_PAYLOAD",
        "Webhook rawBody is not valid JSON."
      );
    }
  }

  if (!parsedBody || typeof parsedBody !== "object") {
    throw new ConnectorWebhookError(
      providerId,
      "INVALID_WEBHOOK_PAYLOAD",
      "Webhook body must be a JSON object."
    );
  }

  if (rawString === null) {
    rawString = JSON.stringify(parsedBody);
  }

  return { parsedBody, rawString };
}

export async function performJsonRequest({
  fetchImpl = globalThis.fetch,
  providerId,
  url,
  method = "GET",
  headers = {},
  body = undefined,
  timeoutMs = 15000,
}) {
  if (typeof fetchImpl !== "function") {
    throw new ConnectorConfigurationError(
      providerId,
      "No fetch implementation available in runtime."
    );
  }

  let res;
  try {
    res = await fetchImpl(url, {
      method,
      headers,
      body,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    throw new ConnectorRequestError(
      providerId,
      `HTTP ${method} request to ${new URL(url).pathname} failed: ${err?.message || "Network error"}`
    );
  }

  const text = typeof res.text === "function" ? await res.text() : "";
  let parsed = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }

  if (!res.ok) {
    const providerCode =
      (parsed && typeof parsed === "object" && (parsed.code || parsed.errorCode || parsed.status?.code || parsed.error)) ||
      null;
    const providerMsg =
      (parsed &&
        typeof parsed === "object" &&
        (parsed.message || parsed.errorMessage || parsed.error_description || parsed.status?.message)) ||
      res.statusText ||
      "Request failed";

    throw new ConnectorRequestError(
      providerId,
      `Provider '${providerId}' HTTP ${res.status}: ${providerMsg}`,
      {
        statusCode: res.status,
        providerCode: providerCode ? String(providerCode) : null,
        responseBody: parsed,
      }
    );
  }

  return { status: res.status, headers: res.headers, data: parsed };
}
