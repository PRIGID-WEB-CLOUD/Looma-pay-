// LOOMA PAY — OAuth 2.0 & Stripe Connect-Style Merchant Authorization Primitives
// Pure, decoupled validation, PKCE S256 verification, redirect URI confinement, and token hashing.

import crypto from 'crypto';

export type OAuthConnectScope =
  | 'account:read'
  | 'payments:write'
  | 'payments:read'
  | 'refunds:write'
  | 'payouts:read'
  | 'webhooks:write';

export const OAUTH_CONNECT_SCOPES: {
  id: OAuthConnectScope;
  label: string;
  description: string;
}[] = [
  {
    id: 'account:read',
    label: 'Read merchant profile & payout readiness',
    description: 'View your business name, Connect merchant ID (lp_acct_...), currencies, and KYB status.',
  },
  {
    id: 'payments:write',
    label: 'Initialize hosted checkout payments',
    description: 'Create hosted checkout sessions and accept payments into your merchant balance.',
  },
  {
    id: 'payments:read',
    label: 'Verify payment status & transactions',
    description: 'Read authoritative payment statuses (paid, pending, failed, refunded) and transaction IDs.',
  },
  {
    id: 'refunds:write',
    label: 'Issue customer refunds',
    description: 'Process double-entry refunds for settled payments made through this platform.',
  },
  {
    id: 'payouts:read',
    label: 'View settlement & payout status',
    description: 'Check payout readiness and settlement summaries for your merchant accounts.',
  },
  {
    id: 'webhooks:write',
    label: 'Receive signed webhook notifications',
    description: 'Subscribe to HMAC-SHA256 signed payment and refund webhook events.',
  },
];

const VALID_SCOPE_SET = new Set<string>(OAUTH_CONNECT_SCOPES.map((s) => s.id));

export const DEFAULT_CONNECT_SCOPES: OAuthConnectScope[] = [
  'account:read',
  'payments:write',
  'payments:read',
  'refunds:write',
];

/**
 * Derives a deterministic Stripe Connect-style merchant account identifier (`lp_acct_...`)
 * from an internal business ID.
 */
export function formatConnectMerchantId(businessId: string): string {
  const clean = businessId.trim();
  const digest = crypto.createHash('sha256').update(`looma_connect:${clean}`).digest('hex').slice(0, 14);
  return `lp_acct_${digest}`;
}

/**
 * Validates and normalizes an OAuth 2.0 redirect URI per RFC 6749 Section 3.1.2:
 * - Must be an absolute https:// URL (or http://localhost / http://127.0.0.1 for local testing).
 * - Must NOT contain a fragment (#), embedded credentials, or control characters.
 */
export function sanitizeOAuthRedirectUri(raw: unknown): string {
  if (typeof raw !== 'string' || !raw.trim()) {
    throw new Error('Redirect URI is required.');
  }
  const trimmed = raw.trim();
  if (/[\s\u0000-\u001F]/.test(trimmed) || trimmed.length > 512) {
    throw new Error('Redirect URI must be a valid URL without whitespace (max 512 characters).');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Redirect URI must be a valid absolute URL.');
  }
  if (parsed.hash) {
    throw new Error('OAuth redirect URI must not contain a URL fragment (#).');
  }
  if (parsed.username || parsed.password) {
    throw new Error('OAuth redirect URI must not contain embedded credentials.');
  }
  const isLocalHttp =
    parsed.protocol === 'http:' &&
    (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
  if (parsed.protocol !== 'https:' && !isLocalHttp) {
    throw new Error('OAuth redirect URI must use https:// (or http://localhost for local testing).');
  }
  return parsed.toString();
}

/**
 * Parses space- or comma-separated scopes and verifies each requested scope is valid
 * and permitted by the OAuth client's allowed scopes.
 * Also supports standard OAuth Connect shorthand scopes:
 * - "read_write" -> expands to all allowed read/write scopes (or DEFAULT_CONNECT_SCOPES)
 * - "read_only"  -> expands to read-only scopes (account:read, payments:read)
 */
export function parseAndValidateOAuthScopes(
  rawScope: string | string[] | undefined,
  allowedScopes?: OAuthConnectScope[]
): OAuthConnectScope[] {
  const parts = Array.isArray(rawScope)
    ? rawScope.flatMap((s) => String(s).split(/[\s,]+/))
    : typeof rawScope === 'string'
    ? rawScope.split(/[\s,]+/)
    : [];

  const expanded: string[] = [];
  for (const raw of parts) {
    const token = raw.trim();
    if (!token) continue;
    if (token === 'read_write') {
      const target =
        allowedScopes && allowedScopes.length > 0 ? allowedScopes : DEFAULT_CONNECT_SCOPES;
      expanded.push(...target);
    } else if (token === 'read_only') {
      const readScopes: OAuthConnectScope[] = ['account:read', 'payments:read'];
      const target =
        allowedScopes && allowedScopes.length > 0
          ? readScopes.filter((s) => allowedScopes.includes(s))
          : readScopes;
      expanded.push(...(target.length > 0 ? target : readScopes));
    } else {
      expanded.push(token);
    }
  }

  const cleaned = Array.from(new Set(expanded));
  const requested: OAuthConnectScope[] =
    cleaned.length > 0
      ? (cleaned as OAuthConnectScope[])
      : allowedScopes && allowedScopes.length > 0
      ? [...allowedScopes]
      : [...DEFAULT_CONNECT_SCOPES];

  for (const sc of requested) {
    if (!VALID_SCOPE_SET.has(sc)) {
      throw new Error(`Unsupported OAuth scope: "${sc}".`);
    }
    if (allowedScopes && !allowedScopes.includes(sc)) {
      throw new Error(`OAuth client is not permitted to request scope "${sc}".`);
    }
  }
  return requested;
}

/**
 * Computes RFC 7636 PKCE S256 code_challenge from a code_verifier.
 */
export function computePkceS256Challenge(codeVerifier: string): string {
  return crypto
    .createHash('sha256')
    .update(codeVerifier)
    .digest('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

/**
 * Timing-safe verification of PKCE S256 code_verifier against stored code_challenge.
 */
export function verifyPkceS256(codeVerifier: string, codeChallenge: string): boolean {
  if (
    typeof codeVerifier !== 'string' ||
    codeVerifier.length < 43 ||
    codeVerifier.length > 128 ||
    !/^[A-Za-z0-9._~-]+$/.test(codeVerifier)
  ) {
    return false;
  }
  if (typeof codeChallenge !== 'string' || !codeChallenge.trim()) {
    return false;
  }
  const computed = computePkceS256Challenge(codeVerifier);
  const a = Buffer.from(computed, 'utf8');
  const b = Buffer.from(codeChallenge.trim(), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Builds the OAuth 2.0 callback redirect URL appending `code` or `error` plus `state`.
 */
export function buildOAuthCallbackUrl(
  registeredRedirectUri: string,
  params: {
    code?: string;
    state?: string;
    error?: string;
    errorDescription?: string;
  }
): string {
  const safe = sanitizeOAuthRedirectUri(registeredRedirectUri);
  const url = new URL(safe);
  if (params.code) {
    url.searchParams.set('code', params.code);
  }
  if (params.error) {
    url.searchParams.set('error', params.error);
    if (params.errorDescription) {
      url.searchParams.set('error_description', params.errorDescription);
    }
  }
  if (params.state && params.state.trim()) {
    url.searchParams.set('state', params.state.trim().slice(0, 256));
  }
  return url.toString();
}

/**
 * Hashes opaque OAuth secrets/codes/tokens with SHA-256 hex for safe server-side storage.
 */
export function hashOpaqueSecret(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

/**
 * Timing-safe comparison of a raw opaque secret/token against its stored SHA-256 hex hash.
 */
export function verifyOpaqueSecretHash(value: string, expectedHexHash: string): boolean {
  if (!value || !expectedHexHash || expectedHexHash.length !== 64) return false;
  const computed = hashOpaqueSecret(value);
  const a = Buffer.from(computed, 'hex');
  const b = Buffer.from(expectedHexHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Parses HTTP Basic Authentication header (`Authorization: Basic base64(client_id:client_secret)`).
 */
export function parseBasicAuthCredentials(
  authHeader?: string
): { clientId: string; clientSecret: string } | null {
  if (!authHeader || !authHeader.startsWith('Basic ')) return null;
  try {
    const decoded = Buffer.from(authHeader.slice(6).trim(), 'base64').toString('utf8');
    const sep = decoded.indexOf(':');
    if (sep <= 0) return null;
    const clientId = decodeURIComponent(decoded.slice(0, sep));
    const clientSecret = decodeURIComponent(decoded.slice(sep + 1));
    if (!clientId || !clientSecret) return null;
    return { clientId, clientSecret };
  } catch {
    return null;
  }
}
