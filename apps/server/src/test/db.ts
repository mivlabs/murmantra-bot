import { sql } from 'drizzle-orm';
import { createDb } from '../db/client';
import { withDbRetry } from './retry';
import { currentSchema, testDbUrl } from './schemas';

/**
 * Тестовая БД (DATABASE_URL_TEST), схема текущего воркера Vitest. Миграции применяет
 * global-setup.ts один раз на прогон. reset() очищает все таблицы схемы одним запросом.
 * Использование: const t = await setupTestDb(); beforeEach(t.reset); afterAll(t.close).
 */
export async function setupTestDb() {
  const url = testDbUrl();
  const schema = currentSchema();

  // Первый запрос к удалённой БД иногда рвётся (ECONNRESET): повторяем с новым пулом.
  // Ошибки SQL не повторяются (withDbRetry смотрит только на сетевые коды).
  const { handle, rows } = await withDbRetry(async () => {
    const h = createDb(url, { searchPath: `${schema}, public` });
    try {
      const r = await h.db.execute<{ tablename: string }>(
        sql`select tablename from pg_tables where schemaname = ${schema} order by 1`,
      );
      return { handle: h, rows: r };
    } catch (err) {
      await h.close().catch(() => {});
      throw err;
    }
  });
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
