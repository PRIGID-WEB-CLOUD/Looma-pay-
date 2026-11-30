// LOOMA PAY — PostgreSQL Connection Pool & Drizzle ORM Client
// Supports both standard Node.js process.env.DATABASE_URL and Cloudflare Workers Hyperdrive / Secrets.
// When neither is configured, returns null so local dev & unit tests run in memory.

import { drizzle, NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _loomaPgPool: Pool | undefined;
  var _loomaPgConnectionString: string | undefined;
  var _loomaRuntimeDatabaseUrl: string | undefined;
}

export function setRuntimeDatabaseUrl(url?: string | null): void {
  const clean = (url || '').trim();
  const next = clean.length > 0 ? clean : undefined;
  if (global._loomaRuntimeDatabaseUrl !== next) {
    global._loomaRuntimeDatabaseUrl = next;
    if (global._loomaPgPool && global._loomaPgConnectionString !== next) {
      const oldPool = global._loomaPgPool;
      global._loomaPgPool = undefined;
      global._loomaPgConnectionString = undefined;
      void oldPool.end().catch(() => {});
    }
  }
}

export function getActiveDatabaseUrl(): string | null {
  const runtime = (global._loomaRuntimeDatabaseUrl || '').trim();
  if (runtime.length > 0) return runtime;
  const envUrl = (process.env.DATABASE_URL || '').trim();
  return envUrl.length > 0 ? envUrl : null;
}

export function isDatabaseConfigured(): boolean {
  return getActiveDatabaseUrl() !== null;
}

function resolveSslConfig(connectionString: string): boolean | { rejectUnauthorized: boolean } {
  const explicitSsl = (process.env.DATABASE_SSL || '').trim().toLowerCase();
  if (explicitSsl === 'false' || explicitSsl === 'disable') {
    return false;
  }
  if (explicitSsl === 'true' || explicitSsl === 'require') {
    return { rejectUnauthorized: false };
  }
  try {
    const parsed = new URL(connectionString);
    const sslMode = (parsed.searchParams.get('sslmode') || '').toLowerCase();
    if (sslMode === 'disable') return false;
    const host = parsed.hostname.toLowerCase();
    // Local TCP & Cloudflare Hyperdrive proxy handles TLS upstream
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.endsWith('.hyperdrive.local')
    ) {
      return false;
    }
    return { rejectUnauthorized: false };
  } catch {
    return false;
  }
}

export function getPgPool(): Pool | null {
  const connectionString = getActiveDatabaseUrl();
  if (!connectionString) {
    return null;
  }
  if (!global._loomaPgPool || global._loomaPgConnectionString !== connectionString) {
    global._loomaPgConnectionString = connectionString;
    global._loomaPgPool = new Pool({
      connectionString,
      ssl: resolveSslConfig(connectionString),
      max: 5,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 15_000,
    });
    global._loomaPgPool.on('error', (err) => {
      console.error('Unexpected PostgreSQL idle client error:', err.message);
    });
  }
  return global._loomaPgPool;
}

export function getDb(): NodePgDatabase<typeof schema> | null {
  const pool = getPgPool();
  if (!pool) return null;
  return drizzle(pool, { schema });
}

export async function closePgPool(): Promise<void> {
  if (global._loomaPgPool) {
    const pool = global._loomaPgPool;
    global._loomaPgPool = undefined;
    global._loomaPgConnectionString = undefined;
    await pool.end();
  }
}
