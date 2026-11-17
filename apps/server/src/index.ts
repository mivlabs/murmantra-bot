import { serve } from '@hono/node-server';
import { fileURLToPath } from 'node:url';
import { createApp } from './app';
import { createBot } from './bot';
import { dailyReportCronEnabled, loadConfig, pushCronEnabled } from './config';
import { createDb } from './db/client';
import { startCron } from './cron';
import { dailyReportJob, expireOrdersJob, pushJob, sweeperJob } from './cron/jobs';
import { createLlmClient } from './llm/client';
import { modelOverridesFromConfig } from './llm/products';
import { createLogger } from './logger';
import { localStorage } from './modules/storage/storage';
import { createServices } from './services';

const config = loadConfig();
const logger = createLogger(config);
const { db, close } = createDb(config.DATABASE_URL);

const storage = localStorage(config.STORAGE_DIR, config.PUBLIC_URL);
// Из src/ и из dist/ путь до apps/web/dist один и тот же.
const webDist = fileURLToPath(new URL('../../web/dist', import.meta.url));
const botHandle = config.BOT_TOKEN
  ? createBot({
      db,
      logger,
      token: config.BOT_TOKEN,
      publicUrl: config.PUBLIC_URL,
      adminIds: config.ADMIN_TELEGRAM_IDS,
      // services создаются ниже; к моменту первого апдейта они уже есть.
      runner: { start: (id: string) => services.runner.start(id) },
      storage,
    })
  : null;
const services = createServices({
  db,
  logger,
  llm: createLlmClient(config),
  ...(botHandle
    ? {
        notify: botHandle.notify,
        payments: botHandle.payments,
        messenger: botHandle.messenger,
        share: botHandle.share,
      }
    : {}),
  miniAppLink: config.MINI_APP_LINK,
  storage,
  freeCapUsd: config.LLM_FREE_DAILY_CAP_USD,
  alertUsd: config.LLM_TOTAL_DAILY_ALERT_USD,
  overrides: modelOverridesFromConfig(config),
  deck: config.DECK,
});
// Пуши только с ботом: без него «забранный» пуш (last_push_on) просто пропал бы.
const pushOn = botHandle !== null && pushCronEnabled(config);
if (!pushOn) logger.info('push cron disabled');
// Отчёт админам уходит через бота: без него слать некуда.
const reportOn = botHandle !== null && dailyReportCronEnabled(config);
if (!reportOn) logger.info('daily report cron disabled');
const cron = startCron(
  [
    sweeperJob({ db, bus: services.bus, notify: services.notify }),
    expireOrdersJob({ db, logger }),
    ...(botHandle && pushOn
      ? [pushJob({ db, api: botHandle.push, logger, notify: services.notify })]
      : []),
    ...(reportOn ? [dailyReportJob({ db, logger, notify: services.notify })] : []),
  ],
  logger,
);
const app = createApp({
  db,
  logger,
  webDist,
  services,
  botWebhook: botHandle ? { bot: botHandle.bot, secret: config.BOT_WEBHOOK_SECRET } : undefined,
  auth: {
    botToken: config.BOT_TOKEN,
    devUserId: config.NODE_ENV === 'development' ? config.DEV_AUTH_USER_ID : undefined,
  },
});

const server = serve({ fetch: app.fetch, port: config.PORT }, (info) => {
  logger.info({ port: info.port }, 'server started');
});

if (botHandle && config.BOT_MODE === 'polling') {
  void botHandle.bot.start({
    allowed_updates: ['message', 'callback_query', 'pre_checkout_query'],
    drop_pending_updates: true,
    onStart: () => logger.info('bot polling started'),
  });
} else if (!botHandle) {
  logger.warn('BOT_TOKEN не задан: бот не запущен');
}

let stopping = false;
function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  logger.info({ signal }, 'shutting down');
  if (botHandle && config.BOT_MODE === 'polling') void botHandle.bot.stop();
  void cron.stop();
  server.close(() => {
    // Даём доработать начатым генерациям (их ограничивает дедлайн стрима LLM), затем закрываем БД.
    services.runner
      .idle()
      .then(() => close())
      .finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
