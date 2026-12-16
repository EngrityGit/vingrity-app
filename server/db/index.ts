import 'dotenv/config';
import { Pool, PoolClient, QueryResultRow, types } from 'pg';

/**
 * PostgreSQL (Neon) access layer.
 *  - One shared pool. With Neon use the pooled connection string (host contains "-pooler").
 *  - Connection problems (Neon waking from sleep, dropped idle connections) are retried with back-off.
 *  - SQL is written with ? placeholders and converted to $1, $2…
 */

// Return dates as plain "YYYY-MM-DD", and counts / numerics as numbers
types.setTypeParser(1082, v => v);
types.setTypeParser(20, v => parseInt(v, 10));
types.setTypeParser(1700, v => parseFloat(v));

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('\nDATABASE_URL is not set. Copy .env.example to .env and paste your Neon connection string.\n');
  throw new Error('DATABASE_URL is not set');
}

const local = /@(localhost|127\.0\.0\.1)(:|\/)/.test(url);
export const pool = new Pool({
  connectionString: url,
  ssl: local || /sslmode=disable/.test(url) ? undefined : { rejectUnauthorized: true },
  max: Number(process.env.DB_POOL_MAX || 8),
  idleTimeoutMillis: 10_000,          // drop idle connections before Neon suspends them
  connectionTimeoutMillis: 15_000,    // a sleeping Neon compute can take a few seconds to wake
  keepAlive: true,
});
// An idle client erroring must never crash the server
pool.on('error', err => console.error('[db] idle client error:', err.message));

const TRANSIENT_CODES = new Set(['ECONNRESET', 'ETIMEDOUT', 'ECONNREFUSED', 'EPIPE', 'ENOTFOUND', 'EAI_AGAIN', '57P01', '57P02', '57P03', '08000', '08001', '08003', '08004', '08006', '53300']);
export function isTransient(err: any): boolean {
  return TRANSIENT_CODES.has(err?.code) || /Connection terminated|timeout exceeded when trying to connect|Client has encountered a connection error|the database system is (starting up|shutting down)/i.test(err?.message || '');
}
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

async function acquire(): Promise<PoolClient> {
  let lastErr: any;
  for (let attempt = 0; attempt < 4; attempt++) {
    try { return await pool.connect(); } catch (err) {
      lastErr = err;
      if (!isTransient(err) || attempt === 3) break;
      await sleep(300 * 2 ** attempt);
    }
  }
  throw lastErr;
}

/** Convert ? placeholders to $1, $2… (question marks inside quoted strings are left alone) */
export function toPg(sql: string): string {
  let n = 0, out = '', quote = false;
  for (const ch of sql) {
    if (ch === "'") quote = !quote;
    out += ch === '?' && !quote ? `$${++n}` : ch;
  }
  return out;
}

type Params = unknown[];
interface Queryable {
  get<T = any>(sql: string, params?: Params): Promise<T | undefined>;
  all<T = any>(sql: string, params?: Params): Promise<T[]>;
  run(sql: string, params?: Params): Promise<{ rowCount: number }>;
}

function makeQueryable(exec: (sql: string, params: Params) => Promise<{ rows: QueryResultRow[]; rowCount: number | null }>): Queryable {
  return {
    async get(sql, params = []) { return (await exec(sql, params)).rows[0] as any; },
    async all(sql, params = []) { return (await exec(sql, params)).rows as any[]; },
    async run(sql, params = []) { const r = await exec(sql, params); return { rowCount: r.rowCount ?? 0 }; },
  };
}

/** Reads are retried on connection trouble; writes are only retried while connecting (never after a statement may have run). */
async function execPool(sql: string, params: Params) {
  const text = toPg(sql);
  const readOnly = /^\s*(select|with)\b/i.test(sql) && !/\b(insert|update|delete)\b/i.test(sql);
  const attempts = readOnly ? 4 : 1;
  let lastErr: any;
  for (let i = 0; i < attempts; i++) {
    const client = await acquire();
    try {
      const r = await client.query(text, params as any[]);
      client.release();
      return r;
    } catch (err) {
      lastErr = err;
      client.release(isTransient(err) ? (err as Error) : undefined);
      if (!readOnly || !isTransient(err) || i === attempts - 1) throw err;
      await sleep(300 * 2 ** i);
    }
  }
  throw lastErr;
}

export const db: Queryable & { tx<T>(fn: (t: Queryable) => Promise<T>): Promise<T> } = {
  ...makeQueryable(execPool),
  async tx<T>(fn: (t: Queryable) => Promise<T>): Promise<T> {
    const client = await acquire();
    try {
      await client.query('BEGIN');
      const out = await fn(makeQueryable((sql, params) => client.query(toPg(sql), params as any[])));
      await client.query('COMMIT');
      client.release();
      return out;
    } catch (err) {
      try { await client.query('ROLLBACK'); } catch { /* connection already gone */ }
      client.release(err as Error);
      throw err;
    }
  },
};

export async function closeDb() { await pool.end(); }

export async function initDatabase() {
  const { runMigrations } = await import('./migrate');
  if (process.env.AUTO_MIGRATE !== 'false') await runMigrations();
  const { seedAdminIfEmpty, seedLibraryOnce } = await import('./seed');
  await seedAdminIfEmpty();
  await seedLibraryOnce();
  console.log('Database ready');
}
