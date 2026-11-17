import { eq } from 'drizzle-orm';
import { Bot, InlineKeyboard, type Context } from 'grammy';
import type { UserFromGetMe } from 'grammy/types';
import type { Db } from '../db/client';
import { users } from '../db/schema';
import type { Logger } from '../logger';
import { deleteAccount } from '../modules/account/account';
import { acceptCompatStart } from '../modules/compat/compat';
import type { ShareApi, UserMessenger } from '../modules/notify/messenger';
import { disablePush } from '../modules/push/push';
import { PUSH_STOPPED } from '../modules/push/texts';
import type { Storage } from '../modules/storage/storage';
import { upsertUser } from '../modules/users/users';
import { telegramPaymentsApi, type PaymentsApi } from '../modules/payments/api';
import { notifyAdmins, type AdminDeps } from './admin';
import { registerAdminCommands } from './adminCommands';
import { describeBotError } from './errors';
import { registerPaymentHandlers } from './payments';
import { telegramPushApi } from './push';
import {
  DELETEME_CANCELLED,
  DELETEME_CONFIRM,
  DELETEME_DONE,
  HELP,
  OPEN_APP,
  PAYSUPPORT_HELP,
  PAYSUPPORT_SENT,
  TERMS_TEXT,
  WELCOME,
  splitMessage,
} from './texts';

export type BotDeps = {
  db: Db;
  logger: Logger;
  token: string;
  publicUrl: string;
  adminIds: readonly number[];
  /** Для тестов: пропускает getMe при первом апдейте. */
  botInfo?: UserFromGetMe;
  /** Платёжные методы Bot API; по умолчанию `bot.api`. */
  payments?: PaymentsApi;
  /** Для тестов: таймаут проверки pre_checkout. */
  preCheckoutTimeoutMs?: number;
  /** Запуск генерации тизера, если `/start compat_<code>` сразу создал пару. */
  runner?: { start(readingId: string): void };
  /** Картинки шеринга: /deleteme удаляет файлы её карточек. */
  storage?: Pick<Storage, 'delete'>;
  /** Часы админ-команд /stats и /spend (тесты подменяют). */
  now?: () => Date;
};

// Допустимый startapp-параметр Telegram: A-Z a-z 0-9 _ -, до 512 символов.
const START_PAYLOAD = /^[A-Za-z0-9_-]{1,512}$/;

/** URL Mini App; payload пробрасывается как tgWebAppStartParam, чтобы ref_/compat_ работали из чата. */
export function webAppUrl(publicUrl: string, payload?: string): string {
  const url = new URL(publicUrl);
  if (payload && START_PAYLOAD.test(payload)) url.searchParams.set('tgWebAppStartParam', payload);
  return url.toString();
}

const openAppKeyboard = (url: string) => new InlineKeyboard().webApp(OPEN_APP, url);

/** Telegram принимает web_app-кнопки только с https (локально PUBLIC_URL бывает http). */
export const isHttpsUrl = (url: string) => new URL(url).protocol === 'https:';

export function createBot(deps: BotDeps) {
  const { db, logger, publicUrl } = deps;
  const bot = new Bot(deps.token, deps.botInfo ? { botInfo: deps.botInfo } : undefined);

  // Без https Telegram отклоняет сообщение с web_app-кнопкой целиком (400), и бот молчит.
  // Тогда шлём сообщения без кнопки. В production PUBLIC_URL всегда https (config.ts).
  const webAppEnabled = isHttpsUrl(publicUrl);
  if (!webAppEnabled) {
    logger.warn(
      { publicUrl },
      'PUBLIC_URL не https: кнопки Mini App в сообщениях бота отключены (нужен туннель, см. docs/deploy.md)',
    );
  }
  /** URL Mini App для кнопки или null, если кнопку слать нельзя. */
  const appUrl = (payload?: string) => (webAppEnabled ? webAppUrl(publicUrl, payload) : null);
  const openAppMarkup = (payload?: string) => {
    const url = appUrl(payload);
    return url ? { reply_markup: openAppKeyboard(url) } : {};
  };

  const adminDeps = (): AdminDeps => ({
    db,
    adminIds: deps.adminIds,
    api: { sendMessage: (chatId, text) => bot.api.sendMessage(chatId, text) },
    logger,
  });
  const notify = (text: string) => notifyAdmins(adminDeps(), text);
  const payments = deps.payments ?? telegramPaymentsApi(bot.api);

  bot.catch((err) => {
    // В логи id апдейта и ответ Bot API, без payload: тексты сообщений — персданные.
    logger.error(
      { updateId: err.ctx.update.update_id, ...describeBotError(err.error) },
      'bot handler failed',
    );
  });

  const messenger: UserMessenger = {
    async send(userId, text, button) {
      try {
        await bot.api.sendMessage(
          userId,
          text,
          button ? openAppMarkup(button.startParam) : undefined,
        );
        return true;
      } catch (err) {
        // Бот заблокирован или чат не начат: не страшно, сообщение необязательное.
        logger.warn(
          { userId, err: err instanceof Error ? err.name : 'unknown' },
          'user message not delivered',
        );
        return false;
      }
    },
  };

  const share: ShareApi = {
    async prepare(userId, msg) {
      try {
        const res = await bot.api.savePreparedInlineMessage(
          userId,
          {
            type: 'article',
            id: msg.id,
            title: msg.title,
            description: msg.text.slice(0, 120),
            // Фото в inline-результате Telegram принимает только JPEG, а карточка PNG:
            // картинку показываем крупным превью ссылки над текстом.
            input_message_content: msg.previewUrl
              ? {
                  message_text: msg.text,
                  link_preview_options: {
                    url: msg.previewUrl,
                    prefer_large_media: true,
                    show_above_text: true,
                  },
                }
              : { message_text: msg.text },
            reply_markup: { inline_keyboard: [[{ text: msg.buttonText, url: msg.url }]] },
          },
          { allow_user_chats: true, allow_group_chats: true },
        );
        return res.id;
      } catch (err) {
        logger.warn(
          { userId, err: err instanceof Error ? err.name : 'unknown' },
          'prepared share message failed',
        );
        return null;
      }
    },
  };

  const priv = bot.chatType('private');

  priv.command('start', async (ctx) => {
    const from = ctx.from;
    if (!from) return;
    const payload = ctx.match.trim();
    const validPayload = START_PAYLOAD.test(payload) ? payload : undefined;
    const user = await upsertUser(
      db,
      {
        id: from.id,
        first_name: from.first_name,
        username: from.username,
        language_code: from.language_code,
      },
      validPayload ?? null,
    );
    // `t.me/<bot>?start=compat_<code>`: закрепляем invite так же, как при входе в Mini App.
    // Написала боту: значит, не заблокировала его. Пуши снова возможны (если включены).
    if (user.blockedAt) {
      await db.update(users).set({ blockedAt: null }).where(eq(users.id, user.id));
    }
    if (!user.deletedAt) {
      await acceptCompatStart(
        { db, runner: deps.runner ?? { start: () => {} } },
        user,
        validPayload,
      );
    }
    await ctx.reply(WELCOME(from.first_name), openAppMarkup(validPayload));
  });

  priv.command('help', (ctx) => ctx.reply(HELP, openAppMarkup()));

  // Выключить утренние пуши (2.10). Включить обратно: переключатель в настройках.
  priv.command('stop', async (ctx) => {
    if (!ctx.from) return;
    await disablePush(db, ctx.from.id);
    logger.info({ userId: ctx.from.id }, 'push disabled by /stop');
    await ctx.reply(PUSH_STOPPED);
  });

  priv.command('terms', async (ctx) => {
    for (const part of splitMessage(TERMS_TEXT)) await ctx.reply(part);
  });

  priv.command('paysupport', async (ctx: Context) => {
    const from = ctx.from;
    if (!from) return;
    const text = (typeof ctx.match === 'string' ? ctx.match : '').trim();
    if (!text) {
      await ctx.reply(PAYSUPPORT_HELP);
      return;
    }
    const who = `ID ${from.id}${from.username ? `, @${from.username}` : ''}`;
    const delivered = await notify(`Вопрос по оплате\nОт: ${who}\n\n${text}`);
    if (delivered === 0) {
      logger.error({ userId: from.id }, 'paysupport: ни один админ не получил сообщение');
    }
    await ctx.reply(PAYSUPPORT_SENT);
  });

  priv.command('deleteme', (ctx) =>
    ctx.reply(DELETEME_CONFIRM, {
      reply_markup: new InlineKeyboard()
        .text('Да, удалить', 'deleteme:yes')
        .text('Отмена', 'deleteme:no'),
    }),
  );

  bot.callbackQuery('deleteme:yes', async (ctx) => {
    await deleteAccount(db, ctx.from.id, {
      ...(deps.storage ? { storage: deps.storage } : {}),
      logger,
    });
    logger.info({ userId: ctx.from.id }, 'account deleted');
    await ctx.answerCallbackQuery();
    await ctx.editMessageText(DELETEME_DONE);
  });

  bot.callbackQuery('deleteme:no', async (ctx) => {
    await ctx.answerCallbackQuery();
    await ctx.editMessageText(DELETEME_CANCELLED);
  });

  registerPaymentHandlers(bot, {
    db,
    logger,
    api: payments,
    appUrl: appUrl(),
    notify,
    ...(deps.preCheckoutTimeoutMs ? { preCheckoutTimeoutMs: deps.preCheckoutTimeoutMs } : {}),
  });
  registerAdminCommands(bot, {
    db,
    logger,
    adminIds: deps.adminIds,
    api: payments,
    ...(deps.now ? { now: deps.now } : {}),
  });

  const push = telegramPushApi(
    { sendMessage: (...args) => bot.api.sendMessage(...args) },
    (startParam) => appUrl(startParam),
    logger,
  );

  return { bot, notify, payments, messenger, share, push };
}

export type EzokotBot = ReturnType<typeof createBot>;
