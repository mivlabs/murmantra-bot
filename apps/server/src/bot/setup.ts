import type { Api } from 'grammy';
import { webAppUrl } from './index';

export const BOT_COMMANDS = [
  { command: 'start', description: 'Начать' },
  { command: 'help', description: 'Как устроен календарь' },
  { command: 'terms', description: 'Соглашение и дисклеймер' },
  { command: 'paysupport', description: 'Вопрос по оплате' },
  { command: 'stop', description: 'Выключить утренние сообщения' },
  { command: 'deleteme', description: 'Удалить мои данные' },
];

export const ALLOWED_UPDATES = ['message', 'callback_query', 'pre_checkout_query'] as const;

export async function setupBot(
  api: Pick<Api, 'setWebhook' | 'setMyCommands' | 'setChatMenuButton'>,
  opts: { publicUrl: string; webhookSecret: string },
) {
  await api.setWebhook(new URL('/bot/webhook', opts.publicUrl).toString(), {
    secret_token: opts.webhookSecret,
    allowed_updates: [...ALLOWED_UPDATES],
  });
  await api.setMyCommands(BOT_COMMANDS);
  await api.setChatMenuButton({
    menu_button: { type: 'web_app', text: 'Открыть', web_app: { url: webAppUrl(opts.publicUrl) } },
  });
}
