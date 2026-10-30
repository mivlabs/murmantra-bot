import { serveStatic } from '@hono/node-server/serve-static';
import { existsSync } from 'node:fs';
import { relative } from 'node:path';
import { Hono } from 'hono';
import type { AppEnv } from '../types';

/** Раздача собранного фронта с SPA-фоллбэком. Если папки нет, роутов не добавляется. */
export function staticRoutes(webDist: string) {
  const app = new Hono<AppEnv>();
  if (!existsSync(webDist)) return app;

  // serveStatic принимает root относительно cwd
  const root = relative(process.cwd(), webDist) || '.';
  const isApiPath = (path: string) => path === '/api' || path.startsWith('/api/');

  app.use('*', async (c, next) => (isApiPath(c.req.path) ? next() : serveStatic({ root })(c, next)));
  app.get('*', async (c, next) =>
    isApiPath(c.req.path) ? next() : serveStatic({ root, path: 'index.html' })(c, next),
  );
  return app;
}
