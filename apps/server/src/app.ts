import { BotError, webhookCallback, type Bot } from 'grammy';
import { Hono } from 'hono';
import type { AuthConfig } from './auth/middleware';
import type { Db } from './db/client';
import { errorBody, onError, onNotFound } from './errors';
import type { Logger } from './logger';
import { requestMiddleware } from './middleware/request';
import { apiRoutes } from './routes/api';
import { compatRoutes } from './routes/compat';
import { eventRoutes } from './routes/events';
import { healthRoutes } from './routes/health';
import { orderRoutes } from './routes/orders';
import { readingRoutes } from './routes/readings';
import { shareApiRoutes, sharePublicRoutes } from './routes/share';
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
  app.route('/', sharePublicRoutes(svc.storage));
  app.route(
    '/api',
    apiRoutes({
      db,
      auth,
      runner: svc.runner,
      messenger: svc.messenger,
      ...(svc.now ? { now: svc.now } : {}),
    }),
  );
  app.route(
    '/api',
    compatRoutes({
      db,
      auth,
      runner: svc.runner,
      miniAppLink: svc.miniAppLink,
      ...(svc.share ? { share: svc.share } : {}),
      ...(svc.now ? { now: svc.now } : {}),
    }),
  );
  app.route(
    '/api',
    shareApiRoutes({
      db,
      auth,
      storage: svc.storage,
      miniAppLink: svc.miniAppLink,
      rateLimit: svc.shareRateLimit,
      preparedCache: svc.preparedCache,
      ...(svc.share ? { share: svc.share } : {}),
    }),
  );
  app.route('/api', eventRoutes({ db, auth, rateLimit: svc.eventsRateLimit }));
  app.route('/api', orderRoutes({ db, auth, ...(svc.payments ? { payments: svc.payments } : {}) }));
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
        ...(svc.now ? { now: svc.now } : {}),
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
  const webhook = botWebhook?.secret
    ? webhookCallback(botWebhook.bot, 'hono', { secretToken: botWebhook.secret })
    : null;
  app.post('/bot/webhook', async (c) => {
    if (!webhook) return c.json(errorBody('unavailable', 'Бот не настроен'), 503);
    try {
      return await webhook(c);
    } catch (err) {
      // Обработчик апдейта упал (например, не записался платёж): 5xx, чтобы Telegram повторил
      // доставку. bot.catch тут не участвует: grammY зовёт его только в режиме polling.
      // В лог только тип ошибки: в BotError лежит весь апдейт с именами и текстами.
      const inner = err instanceof BotError ? err.error : err;
      c.var.log.error(
        { err: inner instanceof Error ? inner.name : 'unknown' },
        'bot webhook handler failed',
      );
      return c.json(errorBody('internal', 'Что-то пошло не так'), 500);
    }
  });
  if (webDist) app.route('/', staticRoutes(webDist));
  return app;
}
