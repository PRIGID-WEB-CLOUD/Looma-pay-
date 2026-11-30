// LOOMA PAY — PostgreSQL Persistence Coordinator
// Hydrates LoomaPayPlatformService from PostgreSQL on startup/isolate boot when DATABASE_URL or Hyperdrive is configured,
// keeps multi-isolate Cloudflare Worker state synchronized via updated_at checks, and atomically persists state after writes.

import crypto from 'crypto';
import { getPgPool, isDatabaseConfigured, closePgPool } from './index.ts';
import { LoomaPayPlatformService, type SerializedPlatformState } from '../core/platform.ts';
import {
  ADMIN_ROLE_PERMISSIONS,
  BUSINESS_ROLE_PERMISSIONS,
  hydrateAccessPolicies,
  type PermissionAction,
} from '../core/compliance.ts';

const STATE_ROW_ID = 'primary';

let persistenceReady = false;
let persistenceError: string | null = null;
let lastSyncedUpdatedAtMs = 0;
let writeQueue: Promise<void> = Promise.resolve();

function deterministicPolicyUuid(roleCode: string): string {
  const hash = crypto.createHash('sha256').update(`looma_access_policy:${roleCode}`).digest('hex');
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

async function syncAccessPoliciesWithPostgres(pool: NonNullable<ReturnType<typeof getPgPool>>): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS access_policies (
      id UUID PRIMARY KEY,
      role_code VARCHAR(64) NOT NULL UNIQUE,
      domain VARCHAR(32) NOT NULL,
      permissions JSONB NOT NULL,
      can_modify_posted_balances BOOLEAN NOT NULL DEFAULT FALSE,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  const existing = await pool.query<{
    role_code: string;
    domain: string;
    permissions: PermissionAction[];
  }>(`SELECT role_code, domain, permissions FROM access_policies`);

  const existingRoles = new Set(existing.rows.map((r) => r.role_code));

  const defaults: { roleCode: string; domain: 'BUSINESS' | 'ADMIN'; permissions: PermissionAction[] }[] = [
    ...Object.entries(BUSINESS_ROLE_PERMISSIONS).map(([roleCode, permissions]) => ({
      roleCode,
      domain: 'BUSINESS' as const,
      permissions,
    })),
    ...Object.entries(ADMIN_ROLE_PERMISSIONS)
      .filter(([roleCode]) => roleCode !== 'NONE')
      .map(([roleCode, permissions]) => ({
        roleCode,
        domain: 'ADMIN' as const,
        permissions,
      })),
  ];

  for (const policy of defaults) {
    if (!existingRoles.has(policy.roleCode)) {
      await pool.query(
        `INSERT INTO access_policies (id, role_code, domain, permissions, can_modify_posted_balances, updated_at)
         VALUES ($1, $2, $3, $4::jsonb, FALSE, NOW())`,
        [deterministicPolicyUuid(policy.roleCode), policy.roleCode, policy.domain, JSON.stringify(policy.permissions)]
      );
    }
  }

  const stored = await pool.query<{
    role_code: string;
    domain: string;
    permissions: PermissionAction[];
  }>(`SELECT role_code, domain, permissions FROM access_policies`);

  if (stored.rows.length > 0) {
    hydrateAccessPolicies(
      stored.rows.map((r) => ({
        roleCode: r.role_code,
        domain: r.domain,
        permissions: r.permissions,
      }))
    );
  }
}

export function getPersistenceStatus(): {
  backend: 'postgres' | 'memory';
  configured: boolean;
  ready: boolean;
  error?: string;
} {
  const configured = isDatabaseConfigured();
  return {
    backend: configured ? 'postgres' : 'memory',
    configured,
    ready: configured ? persistenceReady : true,
    ...(persistenceError ? { error: persistenceError } : {}),
  };
}

export function resetPersistenceTracking(): void {
  persistenceReady = false;
  persistenceError = null;
  lastSyncedUpdatedAtMs = 0;
}

export async function initPostgresPersistence(
  platform: LoomaPayPlatformService
): Promise<{ backend: 'postgres' | 'memory'; hydrated: boolean }> {
  if (!isDatabaseConfigured()) {
    persistenceReady = true;
    persistenceError = null;
    return { backend: 'memory', hydrated: false };
  }

  const pool = getPgPool();
  if (!pool) {
    persistenceReady = true;
    return { backend: 'memory', hydrated: false };
  }

  try {
    try {
      await syncAccessPoliciesWithPostgres(pool);
    } catch (policyErr: any) {
      console.warn('[LOOMA PAY] Notice syncing access_policies table:', policyErr?.message || policyErr);
    }

    await pool.query(`
      CREATE TABLE IF NOT EXISTS looma_runtime_state (
        id TEXT PRIMARY KEY,
        schema_version INTEGER NOT NULL DEFAULT 1,
        state_json JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const existing = await pool.query<{
      schema_version: number;
      state_json: SerializedPlatformState;
      updated_at: Date | string;
    }>(
      `SELECT schema_version, state_json, updated_at FROM looma_runtime_state WHERE id = $1 LIMIT 1`,
      [STATE_ROW_ID]
    );

    if (existing.rows.length > 0 && existing.rows[0]?.state_json) {
      platform.hydrateState(existing.rows[0].state_json);
      lastSyncedUpdatedAtMs = new Date(existing.rows[0].updated_at).getTime() || Date.now();
      persistenceReady = true;
      persistenceError = null;
      return { backend: 'postgres', hydrated: true };
    }

    const initialState = platform.exportState();
    const inserted = await pool.query<{ updated_at: Date | string }>(
      `INSERT INTO looma_runtime_state (id, schema_version, state_json, updated_at)
       VALUES ($1, $2, $3::jsonb, NOW())
       ON CONFLICT (id) DO UPDATE
         SET schema_version = EXCLUDED.schema_version,
             state_json = EXCLUDED.state_json,
             updated_at = NOW()
       RETURNING updated_at`,
      [STATE_ROW_ID, initialState.schemaVersion, JSON.stringify(initialState)]
    );

    lastSyncedUpdatedAtMs = inserted.rows[0]?.updated_at
      ? new Date(inserted.rows[0].updated_at).getTime()
      : Date.now();
    persistenceReady = true;
    persistenceError = null;
    return { backend: 'postgres', hydrated: false };
  } catch (err: any) {
    persistenceReady = false;
    persistenceError = err?.message || 'PostgreSQL initialization failed';
    throw new Error(`PostgreSQL persistence initialization failed: ${persistenceError}`);
  }
}

export async function syncStateFromPostgresIfNewer(
  platform: LoomaPayPlatformService
): Promise<boolean> {
  if (!isDatabaseConfigured() || !persistenceReady) return false;
  const pool = getPgPool();
  if (!pool) return false;

  const meta = await pool.query<{ updated_at: Date | string }>(
    `SELECT updated_at FROM looma_runtime_state WHERE id = $1 LIMIT 1`,
    [STATE_ROW_ID]
  );
  if (meta.rows.length === 0) return false;
  const remoteMs = new Date(meta.rows[0].updated_at).getTime();
  if (remoteMs <= lastSyncedUpdatedAtMs) return false;

  const row = await pool.query<{
    state_json: SerializedPlatformState;
    updated_at: Date | string;
  }>(`SELECT state_json, updated_at FROM looma_runtime_state WHERE id = $1 LIMIT 1`, [STATE_ROW_ID]);
  if (row.rows.length > 0 && row.rows[0]?.state_json) {
    platform.hydrateState(row.rows[0].state_json);
    lastSyncedUpdatedAtMs = new Date(row.rows[0].updated_at).getTime() || remoteMs;
    return true;
  }
  return false;
}

export function persistPlatformState(platform: LoomaPayPlatformService): Promise<void> {
  if (!isDatabaseConfigured() || !persistenceReady) {
    return Promise.resolve();
  }
  const pool = getPgPool();
  if (!pool) return Promise.resolve();

  const snapshot = platform.exportState();
  const payload = JSON.stringify(snapshot);

  writeQueue = writeQueue
    .catch(() => {
      // Keep queue alive even if a prior write errored
    })
    .then(async () => {
      const saved = await pool.query<{ updated_at: Date | string }>(
        `INSERT INTO looma_runtime_state (id, schema_version, state_json, updated_at)
         VALUES ($1, $2, $3::jsonb, NOW())
         ON CONFLICT (id) DO UPDATE
           SET schema_version = EXCLUDED.schema_version,
               state_json = EXCLUDED.state_json,
               updated_at = NOW()
         RETURNING updated_at`,
        [STATE_ROW_ID, snapshot.schemaVersion, payload]
      );
      if (saved.rows[0]?.updated_at) {
        lastSyncedUpdatedAtMs = new Date(saved.rows[0].updated_at).getTime();
      }
    });

  return writeQueue;
}

export async function flushAndClosePostgres(): Promise<void> {
  try {
    await writeQueue;
  } finally {
    await closePgPool();
  }
}
