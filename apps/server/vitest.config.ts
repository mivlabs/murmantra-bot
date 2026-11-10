import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    setupFiles: ['./src/test/setup-env.ts'],
    // файлы делят одну тестовую БД и чистят её между тестами
    fileParallelism: false,
    // тестовая БД может быть удалённой (Railway): запросы идут с сетевой задержкой
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
