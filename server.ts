// LOOMA PAY — Node.js Server Entrypoint (AI Studio & Self-Hosted Node)
// Serves the shared Express API app (src/app.ts) plus Vite dev middleware or static dist on port 3000.

import express, { Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import { createLoomaPayApp } from './src/app.ts';
import { loomaPayPlatform } from './src/core/platform.ts';
import { initPostgresPersistence, flushAndClosePostgres } from './src/db/persistence.ts';

async function startServer() {
  try {
    const persistence = await initPostgresPersistence(loomaPayPlatform);
    console.log(
      `[LOOMA PAY] Storage backend: ${persistence.backend}${
        persistence.backend === 'postgres'
          ? persistence.hydrated
            ? ' (hydrated existing database state)'
            : ' (seeded initial database state)'
          : ''
      }`
    );
  } catch (err: any) {
    console.error('[LOOMA PAY] Failed to connect to DATABASE_URL:', err?.message || err);
    throw err;
  }

  const app = createLoomaPayApp({ autoPersist: true });
  const PORT = 3000;

  const distPath = path.resolve(process.cwd(), 'dist');
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(distPath);

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distPath));
    app.get('*all', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`[LOOMA PAY] Financial Infrastructure Platform listening on http://0.0.0.0:${PORT}`);
  });

  const handleShutdown = async () => {
    server.close(async () => {
      await flushAndClosePostgres();
      process.exit(0);
    });
  };
  process.once('SIGINT', () => void handleShutdown());
  process.once('SIGTERM', () => void handleShutdown());
}

startServer();
