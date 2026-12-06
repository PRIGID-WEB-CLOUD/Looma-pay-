// LOOMA PAY — Cloudflare Workers Entrypoint (Express + Hyperdrive / Postgres + Static Assets)

import { httpServerHandler } from 'cloudflare:node';
import { createLoomaPayApp } from './app.ts';
import { loomaPayPlatform } from './core/platform.ts';
import { setCloudflareWorkerMode, setRuntimeDatabaseUrl } from './db/index.ts';
import {
  initPostgresPersistence,
  syncStateFromPostgresIfNewer,
} from './db/persistence.ts';

setCloudflareWorkerMode(true);

const WORKER_PORT = 3000;
const app = createLoomaPayApp({ autoPersist: true });
app.listen(WORKER_PORT);

const nodeHandler = httpServerHandler({ port: WORKER_PORT });

let initPromise: Promise<void> | null = null;
let configuredDbUrl: string | undefined;

function applyWorkerEnv(env: LoomaPayWorkerEnv): void {
  setCloudflareWorkerMode(true);
  const dbUrl = (env.HYPERDRIVE?.connectionString || env.DATABASE_URL || '').trim();
  if (dbUrl) {
    setRuntimeDatabaseUrl(dbUrl);
    if (configuredDbUrl !== dbUrl) {
      configuredDbUrl = dbUrl;
      initPromise = null;
    }
  }
  if (env.DATABASE_SSL) process.env.DATABASE_SSL = env.DATABASE_SSL;
  if (env.APP_ENV) process.env.APP_ENV = env.APP_ENV;
  if (env.PUBLIC_APP_URL) process.env.PUBLIC_APP_URL = env.PUBLIC_APP_URL;
  if (env.SESSION_SIGNING_SECRET) process.env.SESSION_SIGNING_SECRET = env.SESSION_SIGNING_SECRET;
  if (env.WEBHOOK_SIGNING_SECRET) process.env.WEBHOOK_SIGNING_SECRET = env.WEBHOOK_SIGNING_SECRET;
  if (env.BRANDFETCH_CLIENT_ID) process.env.BRANDFETCH_CLIENT_ID = env.BRANDFETCH_CLIENT_ID;
  for (const [key, val] of Object.entries(env as unknown as Record<string, unknown>)) {
    if (
      (key.startsWith('LOOMA_CONNECT_') ||
        key.startsWith('LOOMA_ENCRYPTION_') ||
        key.startsWith('LOOMA_TAX_') ||
        key.startsWith('LOOMA_SETTLEMENT_') ||
        key.startsWith('LOOMA_ADMIN_')) &&
      typeof val === 'string' &&
      val.trim()
    ) {
      process.env[key] = val.trim();
    }
  }
}

async function ensureWorkerPersistence(env: LoomaPayWorkerEnv): Promise<void> {
  applyWorkerEnv(env);
  if (!initPromise) {
    initPromise = initPostgresPersistence(loomaPayPlatform).then(() => {});
  }
  try {
    await initPromise;
  } catch (err) {
    initPromise = null;
    throw err;
  }
  await syncStateFromPostgresIfNewer(loomaPayPlatform);
}

export default {
  async fetch(
    request: Request,
    env: LoomaPayWorkerEnv,
    ctx: ExecutionContext
  ): Promise<Response> {
    try {
      await ensureWorkerPersistence(env);
      return await nodeHandler.fetch(request, env, ctx);
    } catch (err: any) {
      console.error('[LOOMA PAY WORKER FATAL]', err?.stack || err?.message || err);
      return new Response(
        JSON.stringify({
          error: err?.message || 'Internal server error in Looma Pay worker.',
        }),
        {
          status: 500,
          headers: {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': '*',
          },
        }
      );
    }
  },
};
