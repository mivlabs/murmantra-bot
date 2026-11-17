import { cpSync } from 'node:fs';
import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts', 'src/db/migrate.ts'],
  format: ['esm'],
  target: 'node22',
  platform: 'node',
  clean: true,
  // каждая точка входа самодостаточна: migrate.ts ищет папку migrations рядом с собой
  splitting: false,
  // workspace-пакеты отдают TS-исходники, поэтому вшиваем их в бандл
  noExternal: [/^@ezokot\//],
  onSuccess: async () => {
    cpSync('src/db/migrations', 'dist/db/migrations', { recursive: true });
    cpSync('src/db/seed', 'dist/db/seed', { recursive: true });
    cpSync('src/bot/texts', 'dist/texts', { recursive: true });
  },
});
