declare module 'cloudflare:node' {
  export function httpServerHandler(options: { port: number }): {
    fetch(request: Request, env: unknown, ctx: ExecutionContext): Promise<Response>;
  };
}

interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

interface HyperdriveBinding {
  connectionString: string;
}

interface LoomaPayWorkerEnv {
  HYPERDRIVE?: HyperdriveBinding;
  DATABASE_URL?: string;
  DATABASE_SSL?: string;
  APP_ENV?: string;
  PUBLIC_APP_URL?: string;
  SESSION_SIGNING_SECRET?: string;
  WEBHOOK_SIGNING_SECRET?: string;
  LOOMA_ENCRYPTION_MASTER_KEY?: string;
  LOOMA_ENCRYPTION_KEY_VERSION?: string;
  LOOMA_ENCRYPTION_PREVIOUS_KEYS?: string;
  BRANDFETCH_CLIENT_ID?: string;
}
