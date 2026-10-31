import { Hono } from 'hono';
import type { AuthConfig } from './auth/middleware';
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
  /** BOT_TOKEN и dev-пользователь; без токена авторизация отдаёт 503. */
  auth?: AuthConfig;
};

export function createApp({ db, logger, webDist, auth = {} }: AppDeps) {
  const app = new Hono<AppEnv>();
  app.use('*', requestMiddleware(logger));
  app.onError(onError);
  app.notFound(onNotFound);

  app.route('/', healthRoutes(db));
  app.route('/api', apiRoutes({ db, auth }));
  if (webDist) app.route('/', staticRoutes(webDist));
  return app;
}
