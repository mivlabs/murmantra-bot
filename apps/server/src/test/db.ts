import { sql } from 'drizzle-orm';
import { createDb } from '../db/client';
import { currentSchema, testDbUrl } from './schemas';

/**
 * Тестовая БД (DATABASE_URL_TEST), схема текущего воркера Vitest. Миграции применяет
 * global-setup.ts один раз на прогон. reset() очищает все таблицы схемы одним запросом.
 * Использование: const t = await setupTestDb(); beforeEach(t.reset); afterAll(t.close).
 */
export async function setupTestDb() {
  const url = testDbUrl();
  const schema = currentSchema();
  const handle = createDb(url, { searchPath: `${schema}, public` });

  const rows = await handle.db.execute<{ tablename: string }>(
    sql`select tablename from pg_tables where schemaname = ${schema} order by 1`,
  );
  if (rows.length === 0) {
    throw new Error(`В схеме ${schema} нет таблиц: global-setup не применил миграции`);
  }
  // Список таблиц не меняется за прогон: считаем один раз, reset() остаётся одним round-trip.
  const truncate = sql.raw(
    `truncate table ${rows.map((r) => `"${schema}"."${r.tablename}"`).join(', ')} restart identity cascade`,
  );

  async function reset() {
    await handle.db.execute(truncate);
  }

  return { ...handle, url, schema, reset };
}
