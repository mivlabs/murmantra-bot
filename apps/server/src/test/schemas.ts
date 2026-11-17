import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { loadConfig } from '../config';
import { createDb } from '../db/client';
import { migrationsFolder } from '../db/migrate';
import { withDbRetry } from './retry';

/**
 * Изоляция интеграционных тестов. База одна (DATABASE_URL_TEST), но у каждого воркера Vitest
 * своя схема `test_<VITEST_POOL_ID>`: файлы идут параллельно и не видят данных друг друга.
 * Внутри файла тесты по-прежнему последовательные и чистят свою схему через reset().
 */

/** Сколько файлов идёт параллельно. Каждому воркеру своя схема. */
export const TEST_WORKERS = 4;

export const schemaFor = (poolId: number) => `test_${poolId}`;

export function testDbUrl(): string {
  const config = loadConfig();
  const url = config.DATABASE_URL_TEST;
  if (!url) throw new Error('DATABASE_URL_TEST не задан: интеграционным тестам нужна отдельная БД');
  if (url === config.DATABASE_URL) {
    throw new Error('DATABASE_URL_TEST совпадает с DATABASE_URL: тесты очищают таблицы');
  }
  return url;
}

/** Схема текущего воркера. Вне Vitest (или при одном воркере) это test_1. */
export function currentSchema(): string {
  const id = loadConfig().VITEST_POOL_ID ?? 1;
  if (id > TEST_WORKERS) throw new Error(`VITEST_POOL_ID=${id}: ждём 1..${TEST_WORKERS}`);
  return schemaFor(id);
}

/**
 * Копия папки миграций, где `"public".` заменено на схему воркера. Drizzle-kit пишет схему
 * явно только в FK и типах, остальное создаётся по search_path. Других отличий от прод-миграций нет.
 */
function migrationsFor(schema: string): { dir: string; cleanup: () => void } {
  const dir = mkdtempSync(join(tmpdir(), `ezokot-${schema}-`));
  cpSync(migrationsFolder, dir, { recursive: true });
  for (const f of readdirSync(dir)) {
    if (!f.endsWith('.sql')) continue;
    const p = join(dir, f);
    writeFileSync(p, readFileSync(p, 'utf8').replaceAll('"public".', `"${schema}".`));
  }
  return { dir, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

/**
 * Применяет миграции в схему (создаёт её при необходимости). Журнал миграций лежит в отдельной
 * схеме `<schema>_migrations`, чтобы reset() его не очищал.
 */
export async function migrateSchema(url: string, schema: string): Promise<void> {
  // Сетевой сбой (ECONNRESET к Railway) повторяем целиком с новым соединением: миграции
  // идемпотентны (журнал в <schema>_migrations), ошибки SQL пробрасываются сразу.
  await withDbRetry(() => migrateSchemaOnce(url, schema));
}

async function migrateSchemaOnce(url: string, schema: string): Promise<void> {
  const { db, close } = createDb(url, { searchPath: `${schema}, public` });
  const m = migrationsFor(schema);
  try {
    // Расширения общие на базу: держим их в public, чтобы были видны из любой схемы.
    await db.execute(sql`create extension if not exists pg_trgm schema public`);
    await db.execute(sql`create extension if not exists pgcrypto schema public`);
    await db.execute(sql.raw(`create schema if not exists "${schema}"`));
    await migrate(db, { migrationsFolder: m.dir, migrationsSchema: `${schema}_migrations` });
  } finally {
    m.cleanup();
    await close();
  }
}
