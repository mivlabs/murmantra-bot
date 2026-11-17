import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    coverage: {
      provider: 'v8',
      include: [
        'src/tarot/**/*.ts',
        'src/matrix/**/*.ts',
        'src/catalog/**/*.ts',
        'src/astro/**/*.ts',
        'src/horary/**/*.ts',
      ],
      exclude: [
        'src/**/*.test.ts',
        // Тестовые помощники (синтетические карты хорара): не код пакета.
        'src/**/test-support/**',
        'src/tarot/index.ts',
        'src/matrix/index.ts',
        'src/astro/index.ts',
      ],
      thresholds: { lines: 95, statements: 95, functions: 95, branches: 95 },
    },
  },
});
