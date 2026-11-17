import { migrateSchema, schemaFor, TEST_WORKERS, testDbUrl } from './schemas';
import './setup-env';

/** Один раз на прогон: миграции во все схемы воркеров (а не в каждом файле заново). */
export default async function setup(): Promise<void> {
  const url = testDbUrl();
  // Первая схема отдельно: она же создаёт общие расширения, дальше без гонки за CREATE EXTENSION.
  await migrateSchema(url, schemaFor(1));
  await Promise.all(
    Array.from({ length: TEST_WORKERS - 1 }, (_, i) => migrateSchema(url, schemaFor(i + 2))),
  );
}
