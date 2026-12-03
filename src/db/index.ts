// LOOMA PAY — PostgreSQL Connection Pool & Drizzle ORM Client
// Supports both standard Node.js process.env.DATABASE_URL and Cloudflare Workers Hyperdrive / Secrets.
// When neither is configured, returns null so local dev & unit tests run in memory.

import { drizzle, NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Client, Pool } from 'pg';
import { neon, neonConfig, type NeonQueryFunction } from '@neondatabase/serverless';
import * as schema from './schema.ts';

declare global {
  var _loomaPgPool: Pool | undefined;
  var _loomaNeonHttpClient:
    | {
        query: (queryTextOrConfig: any, values?: any[]) => Promise<any>;
        end: () => Promise<void>;
        on: () => any;
        removeListener: () => any;
      }
    | undefined;
  var _loomaNeonSqlRaw: NeonQueryFunction<false, true> | undefined;
  var _loomaPgConnectionString: string | undefined;
  var _loomaRuntimeDatabaseUrl: string | undefined;
  var _loomaCloudflareWorkerMode: boolean | undefined;
}

export interface SqlStatement {
  text: string;
  values?: unknown[];
}

export function setCloudflareWorkerMode(enabled: boolean): void {
  global._loomaCloudflareWorkerMode = enabled;
}

function isCloudflareWorkerRuntime(): boolean {
  if (global._loomaCloudflareWorkerMode) return true;
  return typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers';
}

function normalizePgConnectionString(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.searchParams.has('sslmode') && !parsed.searchParams.has('uselibpqcompat')) {
      parsed.searchParams.set('uselibpqcompat', 'true');
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

export function setRuntimeDatabaseUrl(url?: string | null): void {
  const clean = (url || '').trim();
  const next = clean.length > 0 ? normalizePgConnectionString(clean) : undefined;
  if (global._loomaRuntimeDatabaseUrl !== next) {
    global._loomaRuntimeDatabaseUrl = next;
    if (global._loomaPgPool && global._loomaPgConnectionString !== next) {
      const oldPool = global._loomaPgPool;
      global._loomaPgPool = undefined;
      global._loomaPgConnectionString = undefined;
      void oldPool.end().catch(() => {});
    }
    if (global._loomaNeonHttpClient) {
      global._loomaNeonHttpClient = undefined;
      global._loomaNeonSqlRaw = undefined;
    }
  }
}

export function getActiveDatabaseUrl(): string | null {
  const runtime = (global._loomaRuntimeDatabaseUrl || '').trim();
  if (runtime.length > 0) return runtime;
  const envUrl = (process.env.DATABASE_URL || '').trim();
  return envUrl.length > 0 ? normalizePgConnectionString(envUrl) : null;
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

  // In Cloudflare Workers, use Neon stateless HTTP query client over HTTPS fetch.
  // Persistent WebSocket/TCP sockets belong to a single request execution context in Cloudflare Workers
  // and throw "Cannot perform I/O on behalf of a different request" on subsequent requests.
  // Neon's HTTP client executes stateless fetch() calls with zero cross-request socket lifecycle conflicts.
  if (isCloudflareWorkerRuntime()) {
    if (!global._loomaNeonHttpClient || global._loomaPgConnectionString !== connectionString) {
      neonConfig.poolQueryViaFetch = true;
      neonConfig.fetchConnectionCache = false;
      global._loomaPgConnectionString = connectionString;
      const sql = neon(connectionString, { fullResults: true });
      global._loomaNeonSqlRaw = sql;
      const httpPool = {
        async query(queryTextOrConfig: any, values?: any[]) {
          if (typeof queryTextOrConfig === 'string') {
            return await sql.query(queryTextOrConfig, values || []);
          }
          const text = queryTextOrConfig.text || queryTextOrConfig.query;
          const vals = queryTextOrConfig.values || values || [];
          return await sql.query(text, vals);
        },
        async end() {},
        on() {
          return httpPool;
        },
        removeListener() {
          return httpPool;
        },
      };
      global._loomaNeonHttpClient = httpPool;
    }
    return global._loomaNeonHttpClient as unknown as Pool;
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

export async function runAtomicSqlTransaction(statements: SqlStatement[]): Promise<any[]> {
  if (statements.length === 0) return [];
  const pool = getPgPool();
  if (!pool) {
    throw new Error('PostgreSQL connection pool is unavailable.');
  }

  if (isCloudflareWorkerRuntime() && global._loomaNeonSqlRaw) {
    const sql = global._loomaNeonSqlRaw;
    return await sql.transaction((tx: any) =>
      statements.map((stmt) => tx.query(stmt.text, (stmt.values ?? []) as any[]))
    );
  }

  const client = await (pool as Pool).connect();
  try {
    await client.query('BEGIN');
    const results: any[] = [];
    for (const stmt of statements) {
      results.push(await client.query(stmt.text, stmt.values ?? []));
    }
    await client.query('COMMIT');
    return results;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Ignore secondary rollback error
    }
    throw err;
  } finally {
    client.release();
  }
}

export function getDb(): NodePgDatabase<typeof schema> | null {
  const pool = getPgPool();
  if (!pool) return null;
  return drizzle(pool, { schema });
}

export async function closePgPool(): Promise<void> {
  if (global._loomaNeonHttpClient) {
    global._loomaNeonHttpClient = undefined;
    global._loomaNeonSqlRaw = undefined;
    global._loomaPgConnectionString = undefined;
  }
  if (global._loomaPgPool) {
    const pool = global._loomaPgPool;
    global._loomaPgPool = undefined;
    global._loomaPgConnectionString = undefined;
    await pool.end();
  }
}
