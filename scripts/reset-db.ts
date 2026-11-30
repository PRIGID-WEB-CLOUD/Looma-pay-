// CLI runner: `npm run db:reset`
// Drops every table in the PostgreSQL public schema and recreates all Looma Pay tables from scratch.

import { loomaPayPlatform } from '../src/core/platform.ts';
import { flushAndClosePostgres } from '../src/db/persistence.ts';
import { dropAllPublicTablesAndRecreate } from '../src/db/reset.ts';

async function main() {
  try {
    const result = await dropAllPublicTablesAndRecreate(loomaPayPlatform);
    console.log(
      `[LOOMA PAY DB RESET] Dropped ${result.droppedTables.length} table(s); recreated ${result.recreatedTables.length} table(s).`
    );
    console.log('[LOOMA PAY DB RESET] Tables:', result.recreatedTables.join(', '));
  } finally {
    await flushAndClosePostgres();
  }
}

main().catch((err) => {
  console.error('[LOOMA PAY DB RESET] Failed:', err?.message || err);
  process.exit(1);
});
