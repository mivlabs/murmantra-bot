import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';

export type Db = ReturnType<typeof createDb>['db'];
/** Транзакция Drizzle: то, что приходит в колбэк `db.transaction(...)`. */
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
/** Функциям, которым всё равно, в транзакции они или нет. */
export type DbOrTx = Db | Tx;

export interface DbOptions {
  /** search_path соединения. Нужен тестам: у каждого воркера Vitest своя схема. */
  searchPath?: string;
}

export function createDb(url: string, opts: DbOptions = {}) {
  const sql = postgres(url, {
    max: 10,
    onnotice: () => {},
    ...(opts.searchPath ? { connection: { search_path: opts.searchPath } } : {}),
  });
  const db = drizzle(sql, { schema });
  return { db, sql, close: () => sql.end({ timeout: 5 }) };
}
