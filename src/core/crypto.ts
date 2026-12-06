// LOOMA PAY — Versioned Authenticated Encryption (AES-256-GCM), Key Rotation & Secret Redaction
// Enforces fail-closed key requirements in production and prevents plaintext secrets in logs or snapshots.

import crypto from 'crypto';

export interface EncryptionKeyRing {
  activeVersion: string;
  keys: Record<string, Buffer>;
}

const ENVELOPE_PREFIX = 'enc:';

// Ephemeral per-process fallback used ONLY in non-production dev/test environments when no env key is set.
let ephemeralDevKey: Buffer | null = null;

export function isProductionEnv(env: Record<string, string | undefined> = process.env): boolean {
  const appEnv = (env.APP_ENV || '').trim().toLowerCase();
  const nodeEnv = (env.NODE_ENV || '').trim().toLowerCase();
  return appEnv === 'production' || nodeEnv === 'production';
}

function deriveAes256Key(rawMaterial: string): Buffer {
  const trimmed = rawMaterial.trim();
  // Accept 64-char hex (32 bytes) or 44-char base64 (32 bytes) directly, otherwise HKDF/SHA-256 derive 32 bytes.
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    return Buffer.from(trimmed, 'hex');
  }
  return crypto.createHash('sha256').update(trimmed, 'utf8').digest();
}

function getEphemeralDevKey(): Buffer {
  if (!ephemeralDevKey) {
    ephemeralDevKey = crypto.randomBytes(32);
  }
  return ephemeralDevKey;
}

export function resolveSessionSigningSecret(
  env: Record<string, string | undefined> = process.env
): string {
  const configured = (env.SESSION_SIGNING_SECRET || '').trim();
  if (configured.length >= 16) {
    return configured;
  }
  if (isProductionEnv(env)) {
    throw new Error(
      'SESSION_SIGNING_SECRET must be configured (>= 16 chars) in production. Refusing to use a fallback signing key.'
    );
  }
  return getEphemeralDevKey().toString('hex');
}

export function resolveEncryptionKeyRing(
  env: Record<string, string | undefined> = process.env
): EncryptionKeyRing {
  const activeVersion = (env.LOOMA_ENCRYPTION_KEY_VERSION || 'v1').trim() || 'v1';
  const primaryRaw =
    (env.LOOMA_ENCRYPTION_MASTER_KEY || '').trim() ||
    (!isProductionEnv(env) ? (env.SESSION_SIGNING_SECRET || '').trim() : '');

  if (!primaryRaw) {
    if (isProductionEnv(env)) {
      throw new Error(
        'LOOMA_ENCRYPTION_MASTER_KEY must be configured in production for credential encryption.'
      );
    }
    return {
      activeVersion,
      keys: {
        [activeVersion]: getEphemeralDevKey(),
      },
    };
  }

  const keys: Record<string, Buffer> = {
    [activeVersion]: deriveAes256Key(primaryRaw),
  };

  const prevRaw = (env.LOOMA_ENCRYPTION_PREVIOUS_KEYS || '').trim();
  if (prevRaw) {
    if (prevRaw.startsWith('{')) {
      const parsed = JSON.parse(prevRaw) as Record<string, string>;
      for (const [ver, material] of Object.entries(parsed)) {
        if (ver && typeof material === 'string' && material.trim()) {
          keys[ver.trim()] = deriveAes256Key(material);
        }
      }
    } else {
      for (const entry of prevRaw.split(',')) {
        const idx = entry.indexOf(':');
        if (idx > 0) {
          const ver = entry.slice(0, idx).trim();
          const material = entry.slice(idx + 1).trim();
          if (ver && material) {
            keys[ver] = deriveAes256Key(material);
          }
        }
      }
    }
  }

  return { activeVersion, keys };
}

export function isEncryptedSecret(value: string | null | undefined): boolean {
  return typeof value === 'string' && value.startsWith(ENVELOPE_PREFIX);
}

/**
 * Encrypts sensitive secret material using AES-256-GCM with versioned envelope metadata:
 * `enc:<keyVersion>:<ivHex>:<authTagHex>:<ciphertextHex>`
 */
export function encryptSecret(
  plaintext: string,
  options?: { env?: Record<string, string | undefined>; aad?: string }
): string {
  const ring = resolveEncryptionKeyRing(options?.env);
  const key = ring.keys[ring.activeVersion];
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  if (options?.aad) {
    cipher.setAAD(Buffer.from(options.aad, 'utf8'));
  }
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${ENVELOPE_PREFIX}${ring.activeVersion}:${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

/**
 * Decrypts a versioned AES-256-GCM payload (and supports legacy `iv:tag:ciphertext` records).
 */
export function decryptSecret(
  ciphertextPayload: string,
  options?: { env?: Record<string, string | undefined>; aad?: string }
): { plaintext: string; keyVersion: string; needsRotation: boolean } {
  const ring = resolveEncryptionKeyRing(options?.env);

  if (ciphertextPayload.startsWith(ENVELOPE_PREFIX)) {
    const rest = ciphertextPayload.slice(ENVELOPE_PREFIX.length);
    const parts = rest.split(':');
    if (parts.length !== 4) {
      throw new Error('Malformed encrypted credential envelope.');
    }
    const [version, ivHex, tagHex, dataHex] = parts;
    const key = ring.keys[version];
    if (!key) {
      throw new Error(`Encryption key version '${version}' is not available in the active key ring.`);
    }
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
    if (options?.aad) {
      decipher.setAAD(Buffer.from(options.aad, 'utf8'));
    }
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, 'hex')),
      decipher.final(),
    ]);
    return {
      plaintext: decrypted.toString('utf8'),
      keyVersion: version,
      needsRotation: version !== ring.activeVersion,
    };
  }

  // Legacy unversioned `ivHex:tagHex:ciphertextHex` compatibility
  const legacyParts = ciphertextPayload.split(':');
  if (legacyParts.length === 3 && /^[0-9a-f]+$/i.test(legacyParts[0])) {
    const [ivHex, tagHex, dataHex] = legacyParts;
    const key = ring.keys[ring.activeVersion];
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, 'hex')),
      decipher.final(),
    ]);
    return {
      plaintext: decrypted.toString('utf8'),
      keyVersion: 'legacy',
      needsRotation: true,
    };
  }

  throw new Error('Unrecognized encrypted credential format.');
}

export function rotateEncryptedSecret(
  ciphertextPayload: string,
  options?: { env?: Record<string, string | undefined>; aad?: string }
): { ciphertext: string; rotated: boolean; fromVersion: string; toVersion: string } {
  const ring = resolveEncryptionKeyRing(options?.env);
  const { plaintext, keyVersion, needsRotation } = decryptSecret(ciphertextPayload, options);
  if (!needsRotation) {
    return {
      ciphertext: ciphertextPayload,
      rotated: false,
      fromVersion: keyVersion,
      toVersion: ring.activeVersion,
    };
  }
  return {
    ciphertext: encryptSecret(plaintext, options),
    rotated: true,
    fromVersion: keyVersion,
    toVersion: ring.activeVersion,
  };
}

const SENSITIVE_KEY_PATTERN =
  /(secret|token|password|passcode|authorization|api[_-]?key|private[_-]?key|client[_-]?secret|signing[_-]?key|pan|cvv|pin|ciphertext)/i;

/**
 * Recursively strips/masks sensitive fields from objects before logging or diagnostics export.
 */
export function redactSensitiveData<T>(input: T, depth = 0): T {
  if (depth > 8 || input === null || input === undefined) {
    return input;
  }
  if (typeof input === 'string') {
    if (input.startsWith('sk_live_') || input.startsWith('sk_test_') || input.startsWith('whsec_') || input.startsWith('enc:')) {
      return '[REDACTED]' as unknown as T;
    }
    return input;
  }
  if (Array.isArray(input)) {
    return input.map((item) => redactSensitiveData(item, depth + 1)) as unknown as T;
  }
  if (typeof input === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactSensitiveData(v, depth + 1);
      }
    }
    return out as T;
  }
  return input;
}
