import { Hono } from 'hono';
import type { Db } from './db/client';
import { onError, onNotFound } from './errors';
import type { Logger } from './logger';
import { requestMiddleware } from './middleware/request';
import { apiRoutes } from './routes/api';
import { healthRoutes } from './routes/health';
import { staticRoutes } from './routes/static';
import type { AppEnv } from './types';

export type AppDeps = {
  db: Db;
  logger: Logger;
  /** Папка собранного фронта; если не существует, статика не раздаётся. */
  webDist?: string;
};

export function createApp({ db, logger, webDist }: AppDeps) {
  const app = new Hono<AppEnv>();
  app.use('*', requestMiddleware(logger));
  app.onError(onError);
  app.notFound(onNotFound);

  app.route('/', healthRoutes(db));
  app.route('/api', apiRoutes());
  if (webDist) app.route('/', staticRoutes(webDist));
  return app;
}
