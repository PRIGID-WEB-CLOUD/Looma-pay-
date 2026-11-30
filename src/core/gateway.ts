// LOOMA PAY — Standard Payment Gateway Utilities (Stripe/Paystack-Compatible)
// Pure, decoupled validation, amount parsing, callback URL building, HMAC signing, and SSRF guards.

import crypto from 'crypto';
import { CurrencyCode, isSupportedCurrency, parseDisplayAmountToMinor } from './money';

export type GatewayPaymentStatus = 'paid' | 'pending' | 'failed' | 'refunded';

const FORBIDDEN_METADATA_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_METADATA_KEYS = 25;
const MAX_METADATA_BYTES = 4096;

/**
 * Parses gateway payment amounts into exact integer minor units (BigInt):
 * - Integer numbers (e.g. 25000) or integer strings ("25000") follow Stripe/Paystack minor-unit convention.
 * - Explicit decimal strings ("250.00") or `amountDisplay` are parsed via exact integer string splitting.
 * - Floating-point numbers (e.g. 250.5) are rejected to enforce zero float math in financial records.
 */
export function parseGatewayAmountToMinor(input: {
  amount?: unknown;
  amountMinor?: unknown;
  amountDisplay?: unknown;
  currency: CurrencyCode;
}): bigint {
  if (!isSupportedCurrency(input.currency)) {
    throw new Error(`Unsupported currency: ${String(input.currency)}`);
  }

  if (input.amountMinor !== undefined && input.amountMinor !== null && input.amountMinor !== '') {
    const raw = String(input.amountMinor).trim();
    if (!/^\d+$/.test(raw)) {
      throw new Error('amountMinor must be a positive integer string in minor units (e.g. "25000").');
    }
    const parsed = BigInt(raw);
    if (parsed <= 0n) {
      throw new Error('Payment amount must be greater than zero.');
    }
    return parsed;
  }

  if (typeof input.amountDisplay === 'string' && input.amountDisplay.trim()) {
    const parsed = parseDisplayAmountToMinor(input.amountDisplay, input.currency).amountMinor;
    if (parsed <= 0n) {
      throw new Error('Payment amount must be greater than zero.');
    }
    return parsed;
  }

  if (input.amount === undefined || input.amount === null || input.amount === '') {
    throw new Error('Payment amount is required (pass integer minor units like 25000 or decimal string like "250.00").');
  }

  if (typeof input.amount === 'number') {
    if (!Number.isFinite(input.amount) || !Number.isInteger(input.amount)) {
      throw new Error(
        'Numeric amount must be an integer in minor units (e.g. 25000 for 250.00). For decimal major units, pass a string like "250.00".'
      );
    }
    if (input.amount <= 0) {
      throw new Error('Payment amount must be greater than zero.');
    }
    return BigInt(input.amount);
  }

  if (typeof input.amount === 'string') {
    const trimmed = input.amount.trim();
    if (!trimmed) {
      throw new Error('Payment amount is required.');
    }
    if (trimmed.includes('.')) {
      const parsed = parseDisplayAmountToMinor(trimmed, input.currency).amountMinor;
      if (parsed <= 0n) {
        throw new Error('Payment amount must be greater than zero.');
      }
      return parsed;
    }
    if (!/^\d+$/.test(trimmed)) {
      throw new Error('Invalid payment amount format. Pass integer minor units (e.g. 25000) or decimal string (e.g. "250.00").');
    }
    const parsed = BigInt(trimmed);
    if (parsed <= 0n) {
      throw new Error('Payment amount must be greater than zero.');
    }
    return parsed;
  }

  throw new Error('Invalid payment amount type.');
}

/**
 * Validates a caller-supplied payment reference (URL-safe, 3–96 chars).
 */
export function sanitizeGatewayReference(raw?: unknown): string | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== 'string') {
    throw new Error('Payment reference must be a string.');
  }
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (trimmed.length < 3 || trimmed.length > 96 || !/^[A-Za-z0-9._:-]+$/.test(trimmed)) {
    throw new Error(
      'Payment reference must be 3–96 characters and contain only letters, numbers, ".", "_", ":", or "-".'
    );
  }
  return trimmed;
}

/**
 * Validates customer email for gateway payment initialization.
 */
export function sanitizeGatewayEmail(raw?: unknown): string | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== 'string') {
    throw new Error('Customer email must be a string.');
  }
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return undefined;
  if (trimmed.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    throw new Error('Provide a valid customer email address.');
  }
  return trimmed;
}

/**
 * Sanitizes merchant metadata JSON object, preventing prototype pollution and oversized payloads.
 */
export function sanitizeGatewayMetadata(raw?: unknown): Record<string, unknown> | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Metadata must be a plain JSON object.');
  }
  const entries = Object.entries(raw as Record<string, unknown>);
  if (entries.length > MAX_METADATA_KEYS) {
    throw new Error(`Metadata supports at most ${MAX_METADATA_KEYS} top-level keys.`);
  }
  const clean: Record<string, unknown> = Object.create(null);
  for (const [key, val] of entries) {
    if (FORBIDDEN_METADATA_KEYS.has(key)) continue;
    if (key.length > 64) {
      throw new Error('Metadata keys must be 64 characters or fewer.');
    }
    if (
      val === null ||
      typeof val === 'string' ||
      typeof val === 'number' ||
      typeof val === 'boolean'
    ) {
      clean[key] = typeof val === 'string' ? val.slice(0, 500) : val;
    } else if (typeof val === 'object') {
      // Shallow JSON clone stripping any prototype keys
      clean[key] = JSON.parse(
        JSON.stringify(val, (k, v) => (FORBIDDEN_METADATA_KEYS.has(k) ? undefined : v))
      );
    }
  }
  const serialized = JSON.stringify(clean);
  if (Buffer.byteLength(serialized, 'utf8') > MAX_METADATA_BYTES) {
    throw new Error(`Metadata payload exceeds the ${MAX_METADATA_BYTES}-byte limit.`);
  }
  return JSON.parse(serialized) as Record<string, unknown>;
}

/**
 * Safely appends `?reference=<reference>` (or `&reference=<reference>`) to a validated callback URL.
 */
export function appendReferenceToCallbackUrl(
  callbackUrl: string | undefined,
  reference: string
): string | undefined {
  if (!callbackUrl || !callbackUrl.trim()) return undefined;
  const trimmed = callbackUrl.trim();
  if (/[\s\u0000-\u001F]/.test(trimmed) || trimmed.length > 512) {
    throw new Error('Callback URL must be a valid https:// URL (max 512 characters).');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Callback URL must be a valid https:// URL.');
  }
  const isLocalHttp =
    parsed.protocol === 'http:' && (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
  if (parsed.protocol !== 'https:' && !isLocalHttp) {
    throw new Error('Callback URL must use https:// (or http://localhost for local testing).');
  }
  parsed.searchParams.set('reference', reference);
  return parsed.toString();
}

/**
 * Maps internal PaymentIntent statuses to standard gateway statuses (`paid`, `pending`, `failed`, or `refunded`).
 */
export function mapIntentStatusToGatewayStatus(
  intentStatus: string,
  isRefunded = false
): GatewayPaymentStatus {
  if (isRefunded) return 'refunded';
  switch (intentStatus) {
    case 'SUCCEEDED':
      return 'paid';
    case 'CREATED':
    case 'REQUIRES_ACTION':
    case 'PROCESSING':
      return 'pending';
    case 'FAILED':
    case 'CANCELLED':
    case 'EXPIRED':
    default:
      return 'failed';
  }
}

/**
 * Checks whether an IPv4 address falls inside loopback, private, link-local, or unspecified ranges.
 */
function isPrivateOrReservedIpv4(hostname: string): boolean {
  const match = hostname.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!match) return false;
  const octets = match.slice(1).map((n) => Number(n));
  if (octets.some((o) => o < 0 || o > 255)) return true;
  const [a, b] = octets;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  return false;
}

/**
 * Strict SSRF protection for outbound webhook POST delivery.
 * Permits only public `https://` destinations and blocks loopback, private, and cloud metadata hosts.
 */
export function assertSafeOutboundWebhookUrl(rawUrl: string): URL {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    throw new Error('Webhook URL is required.');
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Webhook URL is invalid.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('Outbound webhook delivery requires an https:// URL.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Webhook URL must not include embedded credentials.');
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === '::1' ||
    host === '::' ||
    host.startsWith('fc') ||
    host.startsWith('fd') ||
    host.startsWith('fe80:') ||
    host.startsWith('::ffff:') ||
    isPrivateOrReservedIpv4(host)
  ) {
    throw new Error('Outbound webhook delivery to loopback, private, or internal hosts is blocked.');
  }

  return parsed;
}

/**
 * Computes standard raw-body HMAC-SHA256 hex digest (Paystack/standard webhook convention).
 */
export function signRawWebhookBodyHmacSha256(payloadJson: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(payloadJson).digest('hex');
}

/**
 * Timing-safe verification for raw-body HMAC-SHA256 hex digest.
 */
export function verifyRawWebhookBodyHmacSha256(
  payloadJson: string,
  signatureHex: string,
  secret: string
): boolean {
  if (!signatureHex || !/^[a-fA-F0-9]{64}$/.test(signatureHex.trim())) {
    return false;
  }
  const expected = signRawWebhookBodyHmacSha256(payloadJson, secret);
  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(signatureHex.trim().toLowerCase(), 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
