import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    setupFiles: ['./src/test/setup-env.ts'],
    // файлы делят одну тестовую БД и чистят её между тестами
    fileParallelism: false,
  },
});
