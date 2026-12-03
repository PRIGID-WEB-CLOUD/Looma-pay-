// LOOMA PAY — PostgreSQL Full Schema Drop & Recreate Utility
// Drops every table in the PostgreSQL public schema and recreates all Looma Pay
// Drizzle migration tables plus looma_runtime_state with freshly seeded state.

import fs from 'fs';
import path from 'path';
import { getPgPool, isDatabaseConfigured } from './index.ts';
import { initPostgresPersistence, resetPersistenceTracking } from './persistence.ts';
import { LoomaPayPlatformService } from '../core/platform.ts';

const MIGRATION_FILES = [
  '0001_initial_looma_pay_schema.sql',
  '0002_flexible_checkout_sessions.sql',
  '0003_branding_apikeys_products.sql',
  '0004_relational_ledger_persistence.sql',
];

export interface DatabaseResetResult {
  droppedTables: string[];
  recreatedTables: string[];
}

export async function dropAllPublicTablesAndRecreate(
  platform: LoomaPayPlatformService
): Promise<DatabaseResetResult> {
  if (!isDatabaseConfigured()) {
    throw new Error('DATABASE_URL is not configured. Set DATABASE_URL before resetting Postgres tables.');
  }
  const pool = getPgPool();
  if (!pool) {
    throw new Error('PostgreSQL connection pool is unavailable.');
  }

  const existing = await pool.query<{ tablename: string }>(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`
  );
  const droppedTables = existing.rows.map((r) => r.tablename);

  for (const tableName of droppedTables) {
    const safeIdentifier = tableName.replace(/"/g, '""');
    await pool.query(`DROP TABLE IF EXISTS "${safeIdentifier}" CASCADE`);
  }

  const drizzleDir = path.resolve(process.cwd(), 'drizzle');
  for (const filename of MIGRATION_FILES) {
    const filePath = path.join(drizzleDir, filename);
    if (!fs.existsSync(filePath)) {
      throw new Error(`Missing migration file: ${filePath}`);
    }
    const sql = fs.readFileSync(filePath, 'utf8');
    await pool.query(sql);
  }

  // Re-seed runtime state freshly from a clean platform instance
  const freshPlatform = new LoomaPayPlatformService();
  platform.hydrateState(freshPlatform.exportState());
  resetPersistenceTracking();
  await initPostgresPersistence(platform);

  const recreated = await pool.query<{ tablename: string }>(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`
  );

  return {
    droppedTables,
    recreatedTables: recreated.rows.map((r) => r.tablename),
  };
}
