import fs from 'fs';
import path from 'path';
import { pool, closeDb } from './index';

/**
 * Applies every file in db/migrations (in name order) that has not been applied yet.
 * Run manually:   npm run db:migrate
 * Also runs when the server starts, unless AUTO_MIGRATE=false.
 */
export async function runMigrations(): Promise<string[]> {
  const dir = path.join(process.cwd(), 'db', 'migrations');
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith('.sql')).sort() : [];
  const client = await pool.connect();
  const applied: string[] = [];
  try {
    await client.query('SELECT pg_advisory_lock(727274)');   // one migrator at a time (several serverless instances may start together)
    await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())');
    const done = new Set((await client.query('SELECT name FROM schema_migrations')).rows.map(r => r.name));
    for (const file of files) {
      if (done.has(file)) continue;
      const sql = fs.readFileSync(path.join(dir, file), 'utf8');
      try {
        await client.query('BEGIN');
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
        await client.query('COMMIT');
        applied.push(file);
        console.log(`[migrate] applied ${file}`);
      } catch (err) {
        await client.query('ROLLBACK');
        throw new Error(`Migration ${file} failed: ${(err as Error).message}`);
      }
    }
    if (!applied.length) console.log('[migrate] database is up to date');
  } finally {
    try { await client.query('SELECT pg_advisory_unlock(727274)'); } catch { /* ignore */ }
    client.release();
  }
  return applied;
}

if (require.main === module) {
  runMigrations().then(() => closeDb()).catch(err => { console.error(err.message); process.exit(1); });
}
