import { defineConfig } from 'vitest/config';
import { TEST_WORKERS } from './src/test/schemas';

export default defineConfig({
  test: {
    setupFiles: ['./src/test/setup-env.ts'],
    // миграции во все схемы воркеров один раз на прогон
    globalSetup: ['./src/test/global-setup.ts'],
    // файлы идут параллельно, у каждого воркера своя схема в тестовой БД (src/test/schemas.ts)
    fileParallelism: true,
    maxWorkers: TEST_WORKERS,
    minWorkers: 1,
    // тестовая БД может быть удалённой (Railway): запросы идут с сетевой задержкой
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
