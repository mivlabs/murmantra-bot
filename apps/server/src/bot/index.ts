import { Bot, InlineKeyboard, type Context } from 'grammy';
import type { UserFromGetMe } from 'grammy/types';
import type { Db } from '../db/client';
import type { Logger } from '../logger';
import { deleteAccount } from '../modules/account/account';
import { upsertUser } from '../modules/users/users';
import { telegramPaymentsApi, type PaymentsApi } from '../modules/payments/api';
import { notifyAdmins, type AdminDeps } from './admin';
import { registerAdminCommands } from './adminCommands';
import { registerPaymentHandlers } from './payments';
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

export function createBot(deps: BotDeps) {
  const { db, logger, publicUrl } = deps;
  const bot = new Bot(deps.token, deps.botInfo ? { botInfo: deps.botInfo } : undefined);

  const adminDeps = (): AdminDeps => ({
    db,
    adminIds: deps.adminIds,
    api: { sendMessage: (chatId, text) => bot.api.sendMessage(chatId, text) },
    logger,
  });
  const notify = (text: string) => notifyAdmins(adminDeps(), text);
  const payments = deps.payments ?? telegramPaymentsApi(bot.api);

  bot.catch((err) => {
    // В логи только id апдейта и тип ошибки: тексты сообщений — персданные.
    logger.error(
      {
        updateId: err.ctx.update.update_id,
        err: err.error instanceof Error ? err.error.name : 'unknown',
      },
      'bot handler failed',
    );
  });

  const priv = bot.chatType('private');

  priv.command('start', async (ctx) => {
    const from = ctx.from;
    if (!from) return;
    const payload = ctx.match.trim();
    const validPayload = START_PAYLOAD.test(payload) ? payload : undefined;
    await upsertUser(
      db,
      {
        id: from.id,
        first_name: from.first_name,
        username: from.username,
        language_code: from.language_code,
      },
      validPayload ?? null,
    );
    await ctx.reply(WELCOME(from.first_name), {
      reply_markup: openAppKeyboard(webAppUrl(publicUrl, validPayload)),
    });
  });

  priv.command('help', (ctx) =>
    ctx.reply(HELP, { reply_markup: openAppKeyboard(webAppUrl(publicUrl)) }),
  );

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
    await deleteAccount(db, ctx.from.id);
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
    appUrl: webAppUrl(publicUrl),
    notify,
    ...(deps.preCheckoutTimeoutMs ? { preCheckoutTimeoutMs: deps.preCheckoutTimeoutMs } : {}),
  });
  registerAdminCommands(bot, { db, logger, adminIds: deps.adminIds, api: payments });

  return { bot, notify, payments };
}

export type EzokotBot = ReturnType<typeof createBot>;
