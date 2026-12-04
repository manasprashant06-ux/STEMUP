import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import pg from 'pg';
import { env } from '../config/env.js';

export interface QueryResult<T = Record<string, unknown>> {
  rows: T[];
  rowCount: number;
}

export interface DbClient {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<QueryResult<T>>;
}

export interface DbAdapter extends DbClient {
  exec(sql: string): Promise<void>;
  withTransaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T>;
  close(): Promise<void>;
  driver: 'pg' | 'pglite';
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const schemaPath = path.join(__dirname, 'schema.sql');

export async function createDbAdapter(options?: { pgliteDir?: string; databaseUrl?: string }): Promise<DbAdapter> {
  // An explicit pgliteDir (e.g. 'memory://' in tests) always wins over DATABASE_URL from .env,
  // so local test runs never touch the real demo/production database.
  const databaseUrl = options?.databaseUrl ?? (options?.pgliteDir ? '' : env.databaseUrl);

  if (databaseUrl) {
    const pool = new pg.Pool({ connectionString: databaseUrl });
    return {
      driver: 'pg',
      async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<QueryResult<T>> {
        const res = await pool.query(sql, params);
        return { rows: res.rows as T[], rowCount: res.rowCount ?? res.rows.length };
      },
      async exec(sql: string): Promise<void> {
        await pool.query(sql);
      },
      async withTransaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T> {
        const maxAttempts = 5;
        for (let attempt = 1; attempt <= maxAttempts; attempt++) {
          const client = await pool.connect();
          try {
            await client.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
            // Advisory lock ensures deterministic single-room serialization across nodes
            await client.query('SELECT pg_advisory_xact_lock(1)');
            const txClient: DbClient = {
              async query<R = Record<string, unknown>>(sql: string, params: unknown[] = []) {
                const res = await client.query(sql, params);
                return { rows: res.rows as R[], rowCount: res.rowCount ?? res.rows.length };
              },
            };
            const result = await fn(txClient);
            await client.query('COMMIT');
            return result;
          } catch (err: unknown) {
            await client.query('ROLLBACK').catch(() => undefined);
            const pgCode = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code: unknown }).code) : '';
            if (pgCode === '40001' && attempt < maxAttempts) {
              continue;
            }
            throw err;
          } finally {
            client.release();
          }
        }
        throw new Error('Transaction exceeded max retry attempts');
      },
      async close(): Promise<void> {
        await pool.end();
      },
    };
  }

  const pgliteDir = options?.pgliteDir ?? env.pgliteDir;
  if (pgliteDir !== 'memory://') {
    fs.mkdirSync(path.dirname(path.resolve(pgliteDir)), { recursive: true });
  }
  const pgliteOptions = { extensions: { btree_gist } };
  const pglite =
    pgliteDir === 'memory://' ? new PGlite(pgliteOptions) : new PGlite(pgliteDir, pgliteOptions);
  await pglite.waitReady;

  // Serialize transactional writes in-process so concurrent Promise.all requests
  // queue cleanly just like PostgreSQL row/advisory locks.
  let txQueue: Promise<unknown> = Promise.resolve();

  return {
    driver: 'pglite',
    async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<QueryResult<T>> {
      const res = await pglite.query<T>(sql, params);
      return { rows: res.rows, rowCount: res.rows.length > 0 ? res.rows.length : (res.affectedRows ?? 0) };
    },
    async exec(sql: string): Promise<void> {
      await pglite.exec(sql);
    },
    async withTransaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T> {
      const run = txQueue.then(async () => {
        return pglite.transaction(async (tx) => {
          const txClient: DbClient = {
            async query<R = Record<string, unknown>>(sql: string, params: unknown[] = []) {
              const res = await tx.query<R>(sql, params);
              return { rows: res.rows, rowCount: res.rows.length > 0 ? res.rows.length : (res.affectedRows ?? 0) };
            },
          };
          return fn(txClient);
        });
      });
      txQueue = run.catch(() => undefined);
      return run;
    },
    async close(): Promise<void> {
      await pglite.close();
    },
  };
}

export async function runMigrations(db: DbAdapter): Promise<void> {
  const ddl = fs.readFileSync(schemaPath, 'utf8');
  await db.exec(ddl);
}
