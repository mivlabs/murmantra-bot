import { serve } from '@hono/node-server';
import { fileURLToPath } from 'node:url';
import { createApp } from './app';
import { loadConfig } from './config';
import { createDb } from './db/client';
import { createLogger } from './logger';

const config = loadConfig();
const logger = createLogger(config);
const { db, close } = createDb(config.DATABASE_URL);

// Из src/ и из dist/ путь до apps/web/dist один и тот же.
const webDist = fileURLToPath(new URL('../../web/dist', import.meta.url));
const app = createApp({
  db,
  logger,
  webDist,
  auth: {
    botToken: config.BOT_TOKEN,
    devUserId: config.NODE_ENV === 'development' ? config.DEV_AUTH_USER_ID : undefined,
  },
});

const server = serve({ fetch: app.fetch, port: config.PORT }, (info) => {
  logger.info({ port: info.port }, 'server started');
});

let stopping = false;
function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  logger.info({ signal }, 'shutting down');
  server.close(() => {
    close().finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
