import { sql } from 'drizzle-orm';
import { loadConfig } from '../config';
import { createDb } from '../db/client';
import { runMigrations } from '../db/migrate';

/**
 * Тестовая БД (DATABASE_URL_TEST): применяет миграции и даёт reset() для очистки таблиц.
 * Использование: const t = await setupTestDb(); beforeEach(t.reset); afterAll(t.close).
 */
export async function setupTestDb() {
  const config = loadConfig();
  const url = config.DATABASE_URL_TEST;
  if (!url) throw new Error('DATABASE_URL_TEST не задан: интеграционным тестам нужна отдельная БД');
  if (url === config.DATABASE_URL) {
    throw new Error('DATABASE_URL_TEST совпадает с DATABASE_URL: тесты очищают таблицы');
  }
  await runMigrations(url);
  const handle = createDb(url);

  async function reset() {
    const rows = await handle.db.execute<{ tablename: string }>(
      sql`select tablename from pg_tables where schemaname = 'public'`,
    );
    if (rows.length === 0) return;
    const names = rows.map((r) => `"${r.tablename}"`).join(', ');
    await handle.db.execute(sql.raw(`truncate table ${names} restart identity cascade`));
  }

  return { ...handle, url, reset };
}
