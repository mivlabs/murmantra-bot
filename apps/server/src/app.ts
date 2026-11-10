import { webhookCallback, type Bot } from 'grammy';
import { Hono } from 'hono';
import type { AuthConfig } from './auth/middleware';
import type { Db } from './db/client';
import { onError, onNotFound } from './errors';
import type { Logger } from './logger';
import { requestMiddleware } from './middleware/request';
import { apiRoutes } from './routes/api';
import { healthRoutes } from './routes/health';
import { orderRoutes } from './routes/orders';
import { readingRoutes } from './routes/readings';
import { staticRoutes } from './routes/static';
import { createServices, type AppServices } from './services';
import type { AppEnv } from './types';

export type AppDeps = {
  db: Db;
  logger: Logger;
  /** Папка собранного фронта; если не существует, статика не раздаётся. */
  webDist?: string;
  /** BOT_TOKEN и dev-пользователь; без токена авторизация отдаёт 503. */
  auth?: AuthConfig;
  /** Бот и secret_token вебхука; без них /bot/webhook отвечает 503. */
  botWebhook?: { bot: Bot; secret?: string };
  /** LLM, шина, runner. Без них: LLM не настроен (платное падает с возвратом, бесплатное на шаблонах). */
  services?: AppServices;
};

export function createApp({ db, logger, webDist, auth = {}, botWebhook, services }: AppDeps) {
  const svc = services ?? createServices({ db, logger });
  const app = new Hono<AppEnv>();
  app.use('*', requestMiddleware(logger));
  app.onError(onError);
  app.notFound(onNotFound);

  app.route('/', healthRoutes(db));
  app.route('/api', apiRoutes({ db, auth }));
  app.route(
    '/api',
    orderRoutes({ db, auth, ...(svc.payments ? { payments: svc.payments } : {}) }),
  );
  app.route(
    '/api',
    readingRoutes({
      auth,
      readings: {
        db,
        runner: svc.runner,
        deck: svc.deck,
        ...(svc.rng ? { rng: svc.rng } : {}),
        ...(svc.invoiceUrl ? { invoiceUrl: svc.invoiceUrl } : {}),
      },
      questions: {
        db,
        llm: svc.llm,
        overrides: svc.overrides,
        ...(svc.alert ? { alert: svc.alert } : {}),
      },
      stream: { db, bus: svc.bus },
    }),
  );
  app.post(
    '/bot/webhook',
    botWebhook?.secret
      ? webhookCallback(botWebhook.bot, 'hono', { secretToken: botWebhook.secret })
      : async (c) => c.json({ error: { code: 'unavailable', message: 'Бот не настроен' } }, 503),
  );
  if (webDist) app.route('/', staticRoutes(webDist));
  return app;
}
