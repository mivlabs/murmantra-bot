import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../config';
import { createDb } from './client';

export const migrationsFolder = fileURLToPath(new URL('./migrations', import.meta.url));

export async function runMigrations(url: string): Promise<void> {
  const { db, close } = createDb(url);
  try {
    await migrate(db, { migrationsFolder });
  } finally {
    await close();
  }
}

// Запуск как скрипт: `pnpm -F server db:migrate` (pre-deploy на Railway).
// В бандле tsup эта точка входа лежит в dist/db/migrate.js, папка migrations копируется рядом (см. tsup.config.ts).
if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const config = loadConfig();
  runMigrations(config.DATABASE_URL).then(
    () => console.log('Миграции применены'),
    (err: unknown) => {
      console.error('Ошибка миграции:', err);
      process.exit(1);
    },
  );
}
