import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../config';
import { createLogger, type Logger } from '../logger';
import { loadCitiesSeed, readCitiesSeed } from '../modules/cities/cities';
import { createDb } from './client';

export const migrationsFolder = fileURLToPath(new URL('./migrations', import.meta.url));
/** Сид справочника городов: рядом с этим файлом и в исходниках, и в `dist/db` (tsup копирует). */
export const citiesSeedFile = fileURLToPath(new URL('./seed/cities.json.gz', import.meta.url));

export async function runMigrations(url: string, logger: Logger): Promise<void> {
  const { db, close } = createDb(url);
  try {
    await migrate(db, { migrationsFolder });
    // Справочник городов статичный: upsert сида на каждом деплое, идемпотентно. Усечённый сид
    // (меньше половины таблицы) роняет миграцию и ничего не удаляет (CitiesSeedTruncatedError).
    const res = await loadCitiesSeed(db, await readCitiesSeed(citiesSeedFile));
    logger.info(
      { upserted: res.upserted, remapped: res.remapped, deleted: res.deleted, kept: res.kept },
      'cities seed loaded',
    );
  } finally {
    await close();
  }
}

// Запуск как скрипт: `pnpm -F server db:migrate` (pre-deploy на Railway).
// В бандле tsup эта точка входа лежит в dist/db/migrate.js, папка migrations копируется рядом (см. tsup.config.ts).
if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const config = loadConfig();
  const logger = createLogger(config);
  runMigrations(config.DATABASE_URL, logger).then(
    () => logger.info('migrations applied'),
    (err: unknown) => {
      logger.error({ err }, 'migration failed');
      // Без process.exit: транспорт pino (pino-pretty в dev) успеет дописать ошибку.
      process.exitCode = 1;
    },
  );
}
