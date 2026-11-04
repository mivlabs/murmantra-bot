import { serve } from '@hono/node-server';
import { fileURLToPath } from 'node:url';
import { createApp } from './app';
import { createBot } from './bot';
import { loadConfig } from './config';
import { createDb } from './db/client';
import { createLogger } from './logger';

const config = loadConfig();
const logger = createLogger(config);
const { db, close } = createDb(config.DATABASE_URL);

// Из src/ и из dist/ путь до apps/web/dist один и тот же.
const webDist = fileURLToPath(new URL('../../web/dist', import.meta.url));
const botHandle = config.BOT_TOKEN
  ? createBot({
      db,
      logger,
      token: config.BOT_TOKEN,
      publicUrl: config.PUBLIC_URL,
      adminIds: config.ADMIN_TELEGRAM_IDS,
    })
  : null;
const app = createApp({
  db,
  logger,
  webDist,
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
  server.close(() => {
    close().finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
