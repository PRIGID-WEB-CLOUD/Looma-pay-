// LOOMA PAY — Cloudflare Workers Entrypoint (Express + Hyperdrive / Postgres + Static Assets)

import { httpServerHandler } from 'cloudflare:node';
import { createLoomaPayApp } from './app.ts';
import { loomaPayPlatform } from './core/platform.ts';
import { setRuntimeDatabaseUrl } from './db/index.ts';
import {
  initPostgresPersistence,
  persistPlatformState,
  syncStateFromPostgresIfNewer,
} from './db/persistence.ts';

const WORKER_PORT = 3000;
const app = createLoomaPayApp({ autoPersist: false });
app.listen(WORKER_PORT);

const nodeHandler = httpServerHandler({ port: WORKER_PORT });

let initPromise: Promise<void> | null = null;
let configuredDbUrl: string | undefined;

function applyWorkerEnv(env: LoomaPayWorkerEnv): void {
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
}

async function ensureWorkerPersistence(env: LoomaPayWorkerEnv): Promise<void> {
  applyWorkerEnv(env);
  if (!initPromise) {
    initPromise = initPostgresPersistence(loomaPayPlatform).then(() => {});
  }
  await initPromise;
  await syncStateFromPostgresIfNewer(loomaPayPlatform);
}

export default {
  async fetch(
    request: Request,
    env: LoomaPayWorkerEnv,
    ctx: ExecutionContext
  ): Promise<Response> {
    await ensureWorkerPersistence(env);
    const response = await nodeHandler.fetch(request, env, ctx);
    const method = request.method.toUpperCase();
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) && response.status < 500) {
      ctx.waitUntil(
        persistPlatformState(loomaPayPlatform).catch((err) => {
          console.error('[LOOMA PAY WORKER] Persist error:', err?.message || err);
        })
      );
    }
    return response;
  },
};
