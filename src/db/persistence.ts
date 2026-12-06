// LOOMA PAY — PostgreSQL Persistence Coordinator
// Hydrates LoomaPayPlatformService from PostgreSQL on startup/isolate boot when DATABASE_URL or Hyperdrive is configured,
// keeps multi-isolate Cloudflare Worker state synchronized via updated_at checks, and atomically persists state after writes.

import crypto from 'crypto';
import { getPgPool, isDatabaseConfigured, closePgPool } from './index.ts';
import {
  commitRelationalLedgerAndSnapshot,
  hydrateLedgerFromRelational,
  resetRelationalLedgerTracking,
} from './relationalLedger.ts';
import { LoomaPayPlatformService, type SerializedPlatformState } from '../core/platform.ts';
import { isProductionEnv } from '../core/crypto.ts';
import {
  ADMIN_ROLE_PERMISSIONS,
  BUSINESS_ROLE_PERMISSIONS,
  hydrateAccessPolicies,
  type PermissionAction,
} from '../core/compliance.ts';
import { cardIssuingService, type SerializedCardIssuingState } from '../core/issuing.ts';
import { loomaTaxService, type SerializedLoomaTaxState } from '../core/loomaTax.ts';
import {
  settlementAccountsService,
  type SerializedSettlementAccountsState,
} from '../core/settlementAccounts.ts';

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

  const defaults: { roleCode: string; domain: string; permissions: PermissionAction[] }[] = [
    ...Object.entries(BUSINESS_ROLE_PERMISSIONS).map(([roleCode, permissions]) => ({
      roleCode,
      domain: 'BUSINESS',
      permissions,
    })),
    ...Object.entries(ADMIN_ROLE_PERMISSIONS)
      .filter(([roleCode]) => roleCode !== 'NONE')
      .map(([roleCode, permissions]) => ({
        roleCode,
        domain:
          roleCode === 'ADMIN_FINANCE'
            ? 'ADMIN_FINANCE'
            : roleCode === 'ADMIN_COMPLIANCE'
            ? 'ADMIN_COMPLIANCE'
            : 'ADMIN_OPS',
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

export function assertProductionDatabaseRequirement(
  env: Record<string, string | undefined> = process.env
): void {
  if (isProductionEnv(env) && !isDatabaseConfigured()) {
    throw new Error(
      'PostgreSQL (DATABASE_URL or Cloudflare Hyperdrive) is mandatory in production. Silent in-memory financial persistence fallback is prohibited.'
    );
  }
}

export async function checkDatabaseHealth(): Promise<{
  ok: boolean;
  backend: 'postgres' | 'memory';
  configured: boolean;
  ready: boolean;
  latencyMs?: number;
  error?: string;
}> {
  const configured = isDatabaseConfigured();
  if (!configured) {
    if (isProductionEnv()) {
      return {
        ok: false,
        backend: 'memory',
        configured: false,
        ready: false,
        error: 'PostgreSQL is mandatory in production.',
      };
    }
    return { ok: true, backend: 'memory', configured: false, ready: true };
  }
  const pool = getPgPool();
  if (!pool) {
    return { ok: false, backend: 'postgres', configured: true, ready: false, error: 'Pool unavailable.' };
  }
  const started = Date.now();
  try {
    await pool.query('SELECT 1 AS ok');
    return {
      ok: persistenceReady,
      backend: 'postgres',
      configured: true,
      ready: persistenceReady,
      latencyMs: Date.now() - started,
      ...(persistenceError ? { error: persistenceError } : {}),
    };
  } catch (err: any) {
    return {
      ok: false,
      backend: 'postgres',
      configured: true,
      ready: false,
      latencyMs: Date.now() - started,
      error: err?.message || 'Database health query failed.',
    };
  }
}

export function getPersistenceStatus(): {
  backend: 'postgres' | 'memory';
  configured: boolean;
  ready: boolean;
  error?: string;
} {
  const configured = isDatabaseConfigured();
  const prod = isProductionEnv();
  return {
    backend: configured ? 'postgres' : 'memory',
    configured,
    ready: configured ? persistenceReady : !prod,
    ...(persistenceError
      ? { error: persistenceError }
      : prod && !configured
        ? { error: 'PostgreSQL is mandatory in production.' }
        : {}),
  };
}

export function resetPersistenceTracking(): void {
  persistenceReady = false;
  persistenceError = null;
  lastSyncedUpdatedAtMs = 0;
  resetRelationalLedgerTracking();
}

export async function initPostgresPersistence(
  platform: LoomaPayPlatformService,
  options?: { env?: Record<string, string | undefined> }
): Promise<{ backend: 'postgres' | 'memory'; hydrated: boolean }> {
  const runtimeEnv = options?.env ?? process.env;
  assertProductionDatabaseRequirement(runtimeEnv);

  if (!isDatabaseConfigured()) {
    persistenceReady = true;
    persistenceError = null;
    return { backend: 'memory', hydrated: false };
  }

  const pool = getPgPool();
  if (!pool) {
    persistenceReady = false;
    persistenceError = 'PostgreSQL connection pool could not be initialized.';
    throw new Error(persistenceError);
  }

  try {
    // Verify live database connectivity on startup before accepting financial traffic.
    await pool.query('SELECT 1');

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
      const stateJson = existing.rows[0].state_json as SerializedPlatformState & {
        cardIssuing?: SerializedCardIssuingState;
        loomaTax?: SerializedLoomaTaxState;
        settlementAccounts?: SerializedSettlementAccountsState;
      };
      platform.hydrateState(stateJson);
      cardIssuingService.hydrateState(stateJson.cardIssuing);
      loomaTaxService.hydrateState(stateJson.loomaTax);
      settlementAccountsService.hydrateState(stateJson.settlementAccounts);
      // Relational PostgreSQL tables are the authoritative ledger source of truth
      const rel = await hydrateLedgerFromRelational(platform);
      if (!rel.hydrated && (platform.ledger.listAccounts().length > 0 || platform.ledger.listJournalEntries().length > 0)) {
        const committed = await commitRelationalLedgerAndSnapshot(platform);
        lastSyncedUpdatedAtMs = committed.updatedAtMs;
      } else {
        lastSyncedUpdatedAtMs = new Date(existing.rows[0].updated_at).getTime() || Date.now();
      }
      persistenceReady = true;
      persistenceError = null;
      return { backend: 'postgres', hydrated: true };
    }

    const committed = await commitRelationalLedgerAndSnapshot(platform);
    lastSyncedUpdatedAtMs = committed.updatedAtMs;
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
    const stateJson = row.rows[0].state_json as SerializedPlatformState & {
      cardIssuing?: SerializedCardIssuingState;
      loomaTax?: SerializedLoomaTaxState;
      settlementAccounts?: SerializedSettlementAccountsState;
    };
    platform.hydrateState(stateJson);
    cardIssuingService.hydrateState(stateJson.cardIssuing);
    loomaTaxService.hydrateState(stateJson.loomaTax);
    settlementAccountsService.hydrateState(stateJson.settlementAccounts);
    await hydrateLedgerFromRelational(platform);
    lastSyncedUpdatedAtMs = new Date(row.rows[0].updated_at).getTime() || remoteMs;
    return true;
  }
  return false;
}

export function commitPlatformState(platform: LoomaPayPlatformService): Promise<void> {
  if (!isDatabaseConfigured() || !persistenceReady) {
    return Promise.resolve();
  }
  const pool = getPgPool();
  if (!pool) return Promise.resolve();

  const txRun = writeQueue
    .catch(() => {
      // Keep queue alive after a prior rollback
    })
    .then(async () => {
      const committed = await commitRelationalLedgerAndSnapshot(platform);
      lastSyncedUpdatedAtMs = committed.updatedAtMs;
    });

  writeQueue = txRun.catch(() => {});
  return txRun;
}

export function persistPlatformState(platform: LoomaPayPlatformService): Promise<void> {
  return commitPlatformState(platform);
}

export async function flushAndClosePostgres(): Promise<void> {
  try {
    await writeQueue;
  } finally {
    await closePgPool();
  }
}
