import { defineConfig } from 'drizzle-kit';

// Используется только для `drizzle-kit generate`; миграции применяет src/db/migrate.ts.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './src/db/migrations',
});
