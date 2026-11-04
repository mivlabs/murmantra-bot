import { Api } from 'grammy';
import { setupBot } from '../src/bot/setup';
import { loadConfig } from '../src/config';

const config = loadConfig();
if (!config.BOT_TOKEN || !config.BOT_WEBHOOK_SECRET) {
  console.error('Нужны BOT_TOKEN и BOT_WEBHOOK_SECRET');
  process.exit(1);
}
if (!config.PUBLIC_URL.startsWith('https://')) {
  console.error(
    `PUBLIC_URL должен быть https (сейчас ${config.PUBLIC_URL}); для dev используй туннель или BOT_MODE=polling`,
  );
  process.exit(1);
}
await setupBot(new Api(config.BOT_TOKEN), {
  publicUrl: config.PUBLIC_URL,
  webhookSecret: config.BOT_WEBHOOK_SECRET,
});
console.log(`Бот настроен: вебхук ${config.PUBLIC_URL}/bot/webhook`);
