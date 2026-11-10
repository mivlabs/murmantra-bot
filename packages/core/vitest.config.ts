import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    coverage: {
      provider: 'v8',
      include: ['src/tarot/**/*.ts', 'src/matrix/**/*.ts', 'src/catalog/**/*.ts'],
      exclude: ['src/**/*.test.ts', 'src/tarot/index.ts', 'src/matrix/index.ts'],
      thresholds: { lines: 95, statements: 95, functions: 95, branches: 95 },
    },
  },
});
