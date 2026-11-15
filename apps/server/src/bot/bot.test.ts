import { eq } from 'drizzle-orm';
import { BotError, GrammyError, HttpError } from 'grammy';
import pino from 'pino';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import {
  compatPairs,
  creditLedger,
  dailyCards,
  events,
  orders,
  payments,
  questions,
  readings,
  users,
} from '../db/schema';
import { setupTestDb } from '../test/db';
import { isAdmin, notifyAdmins } from './admin';
import { describeBotError } from './errors';
import { createBot, webAppUrl } from './index';
import { classifySendError } from './push';
import { ALLOWED_UPDATES, BOT_COMMANDS, setupBot } from './setup';
import { splitMessage } from './texts';

const logger = pino({ level: 'silent' });
const t = await setupTestDb();
beforeEach(t.reset);
afterAll(t.close);

const PUBLIC_URL = 'https://ezokot.example.com';
const SECRET = 'webhook-secret';
const ADMIN_ID = 900;
const USER_ID = 100;

type Call = { method: string; payload: Record<string, unknown> };

type ApiAnswer =
  | { ok: true; result: never }
  | { ok: false; error_code: number; description: string; parameters?: { retry_after?: number } };

/** Логгер, который складывает записи в массив: проверяем, что попало в лог. */
function captureLogger() {
  const lines: Record<string, unknown>[] = [];
  const log = pino(
    { level: 'info' },
    { write: (line: string) => void lines.push(JSON.parse(line) as Record<string, unknown>) },
  );
  return { log, lines };
}

function makeBot(
  adminIds: number[] = [ADMIN_ID],
  answer?: (method: string) => ApiAnswer | undefined,
  opts: { logger?: pino.Logger; publicUrl?: string } = {},
) {
  const { bot, notify, push } = createBot({
    db: t.db,
    logger: opts.logger ?? logger,
    token: '123456:TEST',
    publicUrl: opts.publicUrl ?? PUBLIC_URL,
    adminIds,
    botInfo: {
      id: 123456,
      is_bot: true,
      first_name: 'Ezokot',
      username: 'ezokot_bot',
      can_join_groups: true,
      can_read_all_group_messages: false,
      supports_inline_queries: false,
      can_connect_to_business: false,
      has_main_web_app: false,
      can_manage_bots: false,
      supports_join_request_queries: false,
      has_topics_enabled: false,
      allows_users_to_create_topics: false,
    },
  });
  const calls: Call[] = [];
  bot.api.config.use((_prev, method, payload) => {
    calls.push({ method, payload: payload as Record<string, unknown> });
    return Promise.resolve(answer?.(method) ?? { ok: true as const, result: true as never });
  });
  return { bot, notify, push, calls };
}

let updateId = 1;
function messageUpdate(text: string, from = { id: USER_ID, first_name: 'Маша', username: 'masha' }) {
  const cmd = text.startsWith('/') ? text.split(/\s/)[0]! : null;
  return {
    update_id: updateId++,
    message: {
      message_id: updateId,
      date: 1,
      chat: { id: from.id, type: 'private' as const, first_name: from.first_name },
      from: { ...from, is_bot: false },
      text,
      ...(cmd ? { entities: [{ type: 'bot_command' as const, offset: 0, length: cmd.length }] } : {}),
    },
  };
}

function callbackUpdate(data: string, from = { id: USER_ID, first_name: 'Маша', username: 'masha' }) {
  return {
    update_id: updateId++,
    callback_query: {
      id: `cb${updateId}`,
      from: { ...from, is_bot: false },
      chat_instance: 'ci',
      data,
      message: {
        message_id: 7,
        date: 1,
        chat: { id: from.id, type: 'private' as const, first_name: from.first_name },
      },
    },
  };
}

const sent = (calls: Call[], method = 'sendMessage') => calls.filter((c) => c.method === method);

describe('webhook', () => {
  const webhook = (headers: Record<string, string>, body: unknown) => {
    const h = makeBot();
    const app = createApp({ db: t.db, logger, botWebhook: { bot: h.bot, secret: SECRET } });
    const req = () =>
      app.request('/bot/webhook', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...headers },
        body: JSON.stringify(body),
      });
    return { ...h, req };
  };

  it('без secret-заголовка отвечает 401 и не обрабатывает апдейт', async () => {
    const h = webhook({}, messageUpdate('/help'));
    expect((await h.req()).status).toBe(401);
    expect(h.calls).toHaveLength(0);
  });

  it('с неверным secret отвечает 401', async () => {
    const h = webhook({ 'X-Telegram-Bot-Api-Secret-Token': 'wrong' }, messageUpdate('/help'));
    expect((await h.req()).status).toBe(401);
    expect(h.calls).toHaveLength(0);
  });

  it('с верным secret обрабатывает апдейт', async () => {
    const h = webhook({ 'X-Telegram-Bot-Api-Secret-Token': SECRET }, messageUpdate('/help'));
    expect((await h.req()).status).toBe(200);
    expect(sent(h.calls)).toHaveLength(1);
  });

  it('без настроенного секрета отвечает 503 и не принимает апдейты', async () => {
    const h = makeBot();
    const app = createApp({ db: t.db, logger, botWebhook: { bot: h.bot } });
    const res = await app.request('/bot/webhook', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(messageUpdate('/help')),
    });
    expect(res.status).toBe(503);
    expect(h.calls).toHaveLength(0);
  });
});

describe('/start', () => {
  const buttonUrl = (call: Call) => {
    const markup = call.payload.reply_markup as {
      inline_keyboard: { text: string; web_app?: { url: string } }[][];
    };
    return markup.inline_keyboard[0]![0]!.web_app!.url;
  };

  it('/start ref_ABC даёт web_app-кнопку со start_param и сохраняет его', async () => {
    const { bot, calls } = makeBot();
    await bot.handleUpdate(messageUpdate('/start ref_ABC'));
    const [msg] = sent(calls);
    const url = new URL(buttonUrl(msg!));
    expect(url.origin).toBe(PUBLIC_URL);
    expect(url.searchParams.get('tgWebAppStartParam')).toBe('ref_ABC');
    const [u] = await t.db.select().from(users).where(eq(users.id, USER_ID));
    expect(u?.startParam).toBe('ref_ABC');
    expect(u?.firstName).toBe('Маша');
  });

  it('/start без payload: кнопка без параметра', async () => {
    const { bot, calls } = makeBot();
    await bot.handleUpdate(messageUpdate('/start'));
    const url = new URL(buttonUrl(sent(calls)[0]!));
    expect(url.searchParams.has('tgWebAppStartParam')).toBe(false);
  });

  it('мусорный payload игнорируется', async () => {
    const { bot, calls } = makeBot();
    await bot.handleUpdate(messageUpdate('/start a b&c=d'));
    expect(new URL(buttonUrl(sent(calls)[0]!)).searchParams.has('tgWebAppStartParam')).toBe(false);
    const [u] = await t.db.select().from(users).where(eq(users.id, USER_ID));
    expect(u?.startParam).toBeNull();
  });

  it('webAppUrl сохраняет остальную часть адреса', () => {
    expect(webAppUrl('https://x.test/app/', 'compat_1')).toBe(
      'https://x.test/app/?tgWebAppStartParam=compat_1',
    );
  });
});

describe('/terms, /help', () => {
  it('/terms отдаёт соглашение с дисклеймером', async () => {
    const { bot, calls } = makeBot();
    await bot.handleUpdate(messageUpdate('/terms'));
    const text = sent(calls)
      .map((c) => c.payload.text)
      .join('\n');
    expect(text).toContain('не консультация');
    expect(text).toContain('/deleteme');
  });

  it('/help отвечает с кнопкой открытия', async () => {
    const { bot, calls } = makeBot();
    await bot.handleUpdate(messageUpdate('/help'));
    expect(sent(calls)).toHaveLength(1);
    expect(sent(calls)[0]!.payload.reply_markup).toBeDefined();
  });

  it('splitMessage режет по абзацам и укладывается в лимит', () => {
    const para = 'а'.repeat(60);
    const parts = splitMessage(Array(10).fill(para).join('\n\n'), 200);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((p) => p.length <= 200)).toBe(true);
    expect(splitMessage('x'.repeat(450), 200).map((p) => p.length)).toEqual([200, 200, 50]);
  });
});

describe('/paysupport', () => {
  it('пересылает админу сообщение с ID и username и отвечает пользователю', async () => {
    const { bot, calls } = makeBot();
    await bot.handleUpdate(messageUpdate('/paysupport списались звёзды'));
    const msgs = sent(calls);
    const toAdmin = msgs.find((c) => c.payload.chat_id === ADMIN_ID);
    expect(toAdmin?.payload.text).toContain(`ID ${USER_ID}`);
    expect(toAdmin?.payload.text).toContain('@masha');
    expect(toAdmin?.payload.text).toContain('списались звёзды');
    expect(msgs.find((c) => c.payload.chat_id === USER_ID)).toBeDefined();
  });

  it('без текста админу ничего не уходит, пользователю подсказка', async () => {
    const { bot, calls } = makeBot();
    await bot.handleUpdate(messageUpdate('/paysupport'));
    expect(sent(calls)).toHaveLength(1);
    expect(sent(calls)[0]!.payload.chat_id).toBe(USER_ID);
  });
});

describe('/deleteme', () => {
  async function seed() {
    await t.db.insert(users).values({
      id: USER_ID,
      firstName: 'Маша',
      username: 'masha',
      displayName: 'Маша',
      birthDate: '1995-05-05',
      refCode: 'OLDCODE1',
      startParam: 'ref_X',
      onboardedAt: new Date(),
    });
    const [q] = await t.db
      .insert(questions)
      .values({ userId: USER_ID, text: 'секрет', normalized: 'секрет', classification: {} })
      .returning();
    const [r] = await t.db
      .insert(readings)
      .values({
        userId: USER_ID,
        kind: 'tarot3',
        source: 'credit',
        status: 'done',
        questionId: q!.id,
        input: {},
      })
      .returning();
    await t.db.insert(dailyCards).values({ userId: USER_ID, localDate: '2026-01-01', readingId: r!.id });
    await t.db.insert(events).values({ userId: USER_ID, name: 'x' });
    await t.db.insert(compatPairs).values({ userA: USER_ID, partnerName: 'Петя', partnerBirth: '1990-01-01' });
    const [o] = await t.db.insert(orders).values({ userId: USER_ID, sku: 's', stars: 10, status: 'paid' }).returning();
    const [p] = await t.db
      .insert(payments)
      .values({
        orderId: o!.id,
        userId: USER_ID,
        telegramPaymentChargeId: 'ch1',
        stars: 10,
        status: 'paid',
        raw: { total_amount: 10, first_name: 'Маша', username: 'masha' },
      })
      .returning();
    await t.db.insert(creditLedger).values([
      { userId: USER_ID, creditKind: 'tarot3', delta: 1, reason: 'purchase', paymentId: p!.id },
      { userId: USER_ID, creditKind: 'tarot3', delta: -1, reason: 'consume', readingId: r!.id },
    ]);
  }

  it('просит подтверждение и ничего не удаляет до нажатия', async () => {
    await seed();
    const { bot, calls } = makeBot();
    await bot.handleUpdate(messageUpdate('/deleteme'));
    const markup = sent(calls)[0]!.payload.reply_markup as { inline_keyboard: { callback_data: string }[][] };
    expect(markup.inline_keyboard[0]!.map((b) => b.callback_data)).toEqual(['deleteme:yes', 'deleteme:no']);
    expect(await t.db.select().from(readings)).toHaveLength(1);
  });

  it('отмена ничего не удаляет', async () => {
    await seed();
    const { bot } = makeBot();
    await bot.handleUpdate(callbackUpdate('deleteme:no'));
    expect(await t.db.select().from(readings)).toHaveLength(1);
    const [u] = await t.db.select().from(users);
    expect(u?.deletedAt).toBeNull();
  });

  it('после подтверждения удаляет данные, повторный /start создаёт чистого пользователя', async () => {
    await seed();
    const { bot } = makeBot();
    await bot.handleUpdate(callbackUpdate('deleteme:yes'));

    expect(await t.db.select().from(readings)).toHaveLength(0);
    expect(await t.db.select().from(questions)).toHaveLength(0);
    expect(await t.db.select().from(dailyCards)).toHaveLength(0);
    expect(await t.db.select().from(events)).toHaveLength(0);
    expect(await t.db.select().from(compatPairs)).toHaveLength(0);
    const [u] = await t.db.select().from(users);
    expect(u).toMatchObject({
      firstName: '',
      username: null,
      displayName: null,
      birthDate: null,
      startParam: null,
      onboardedAt: null,
    });
    expect(u?.deletedAt).not.toBeNull();
    const [pay] = await t.db.select().from(payments);
    expect(pay?.raw).toEqual({ total_amount: 10 });
    expect(await t.db.select().from(creditLedger)).toHaveLength(2);

    await bot.handleUpdate(messageUpdate('/start'));
    const [fresh] = await t.db.select().from(users);
    expect(fresh).toMatchObject({
      firstName: 'Маша',
      displayName: null,
      birthDate: null,
      onboardedAt: null,
      deletedAt: null,
    });
    expect(fresh?.refCode).not.toBe('OLDCODE1');
    expect(fresh?.refCode).not.toBe(`deleted_${USER_ID}`);
  });
});

describe('admin', () => {
  it('isAdmin: по ADMIN_TELEGRAM_IDS и по users.is_admin', async () => {
    await t.db.insert(users).values({ id: 5, firstName: 'A', refCode: 'AAAAAAAA', isAdmin: true });
    await t.db.insert(users).values({ id: 6, firstName: 'B', refCode: 'BBBBBBBB' });
    expect(await isAdmin(t.db, [7], 7)).toBe(true);
    expect(await isAdmin(t.db, [7], 5)).toBe(true);
    expect(await isAdmin(t.db, [7], 6)).toBe(false);
    expect(await isAdmin(t.db, [7], 8)).toBe(false);
  });

  it('notifyAdmins: шлёт всем, сбой одного не мешает остальным', async () => {
    await t.db.insert(users).values({ id: 5, firstName: 'A', refCode: 'AAAAAAAA', isAdmin: true });
    const delivered: number[] = [];
    const n = await notifyAdmins(
      {
        db: t.db,
        adminIds: [7, 5],
        logger,
        api: {
          sendMessage: async (id) => {
            if (id === 7) throw new Error('blocked');
            delivered.push(id);
          },
        },
      },
      'алерт',
    );
    expect(n).toBe(1);
    expect(delivered).toEqual([5]);
  });
});

describe('setupBot', () => {
  it('ставит вебхук с секретом, команды и кнопку меню', async () => {
    const calls: { m: string; args: unknown[] }[] = [];
    const rec =
      (m: string) =>
      async (...args: unknown[]) => {
        calls.push({ m, args });
        return true as const;
      };
    await setupBot(
      {
        setWebhook: rec('setWebhook'),
        setMyCommands: rec('setMyCommands'),
        setChatMenuButton: rec('setChatMenuButton'),
      } as never,
      { publicUrl: PUBLIC_URL, webhookSecret: SECRET },
    );
    expect(calls.map((c) => c.m)).toEqual(['setWebhook', 'setMyCommands', 'setChatMenuButton']);
    expect(calls[0]!.args).toEqual([
      `${PUBLIC_URL}/bot/webhook`,
      { secret_token: SECRET, allowed_updates: [...ALLOWED_UPDATES] },
    ]);
    expect(calls[1]!.args[0]).toEqual(BOT_COMMANDS);
    expect(JSON.stringify(calls[2]!.args)).toContain('web_app');
  });
});

describe('пуши: /stop, /start и Bot API', () => {
  it('/stop выключает пуши и отвечает', async () => {
    await t.db.insert(users).values({ id: USER_ID, firstName: 'Маша', refCode: 'MMMMMMMM' });
    const { bot, calls } = makeBot();
    await bot.handleUpdate(messageUpdate('/stop'));
    const [u] = await t.db.select().from(users).where(eq(users.id, USER_ID));
    expect(u?.pushEnabled).toBe(false);
    expect(String(sent(calls)[0]!.payload.text)).toContain('настройках');
  });

  it('/start снимает blocked_at (написала боту, значит не заблокировала)', async () => {
    await t.db
      .insert(users)
      .values({ id: USER_ID, firstName: 'Маша', refCode: 'MMMMMMMM', blockedAt: new Date() });
    const { bot } = makeBot();
    await bot.handleUpdate(messageUpdate('/start'));
    const [u] = await t.db.select().from(users).where(eq(users.id, USER_ID));
    expect(u?.blockedAt).toBeNull();
  });

  it('push.send: sendMessage с web_app-кнопкой push_<date>', async () => {
    const { push, calls } = makeBot();
    const res = await push.send(USER_ID, 'Доброе утро', {
      text: 'Открыть карту дня',
      startParam: 'push_20261110',
    });
    expect(res).toEqual({ ok: true });
    const [msg] = sent(calls);
    expect(msg!.payload.chat_id).toBe(USER_ID);
    const markup = msg!.payload.reply_markup as {
      inline_keyboard: { text: string; web_app?: { url: string } }[][];
    };
    const btn = markup.inline_keyboard[0]![0]!;
    expect(btn.text).toBe('Открыть карту дня');
    expect(new URL(btn.web_app!.url).searchParams.get('tgWebAppStartParam')).toBe('push_20261110');
  });

  it('push.send: 403 → blocked, 429 → retry_after, прочее → error', async () => {
    const answers: ApiAnswer[] = [
      { ok: false, error_code: 403, description: 'Forbidden: bot was blocked by the user' },
      {
        ok: false,
        error_code: 429,
        description: 'Too Many Requests',
        parameters: { retry_after: 5 },
      },
      { ok: false, error_code: 400, description: 'Bad Request: chat not found' },
    ];
    let i = 0;
    const { push } = makeBot([ADMIN_ID], () => answers[i++]);
    const btn = { text: 'x', startParam: 'push_20261110' };
    expect(await push.send(1, 't', btn)).toEqual({ ok: false, reason: 'blocked' });
    expect(await push.send(1, 't', btn)).toEqual({
      ok: false,
      reason: 'rate_limited',
      retryAfterSec: 5,
    });
    expect(await push.send(1, 't', btn)).toEqual({ ok: false, reason: 'error' });
    expect(classifySendError(new Error('network'))).toEqual({ ok: false, reason: 'error' });
  });
});

describe('ошибки Bot API в логе', () => {
  it('describeBotError: GrammyError → method, code, description; без payload', () => {
    const err = new GrammyError(
      "Call to 'sendMessage' failed!",
      { ok: false, error_code: 400, description: 'Bad Request: BUTTON_TYPE_INVALID' },
      'sendMessage',
      { chat_id: 1, text: 'секретный текст' },
    );
    expect(describeBotError(err)).toEqual({
      err: 'GrammyError',
      method: 'sendMessage',
      errorCode: 400,
      description: 'Bad Request: BUTTON_TYPE_INVALID',
    });
  });

  it('describeBotError: HttpError → только сообщение, без вложенной ошибки', () => {
    const inner = new Error('connect to https://api.telegram.org/bot123456:TEST/sendMessage');
    const err = new HttpError("Network request for 'sendMessage' failed!", inner);
    const out = describeBotError(err);
    expect(out).toEqual({ err: 'HttpError', message: "Network request for 'sendMessage' failed!" });
    expect(JSON.stringify(out)).not.toContain('123456:TEST');
  });

  it('bot.catch пишет ответ Telegram, но не текст сообщения и не токен', async () => {
    const { log, lines } = captureLogger();
    const { bot } = makeBot(
      [ADMIN_ID],
      (m) =>
        m === 'sendMessage'
          ? { ok: false, error_code: 400, description: 'Bad Request: chat not found' }
          : undefined,
      { logger: log },
    );
    // Как в цикле polling (Bot.handleUpdates): BotError уходит в обработчик из bot.catch.
    await bot.handleUpdate(messageUpdate('/help')).catch((e: unknown) => {
      if (!(e instanceof BotError)) throw e;
      return bot.errorHandler(e);
    });
    const rec = lines.find((l) => l.msg === 'bot handler failed');
    expect(rec).toMatchObject({
      err: 'GrammyError',
      method: 'sendMessage',
      errorCode: 400,
      description: 'Bad Request: chat not found',
    });
    const dump = JSON.stringify(lines);
    expect(dump).not.toContain('123456:TEST');
    expect(dump).not.toContain('Маша');
  });
});

describe('PUBLIC_URL не https (локальный dev)', () => {
  const HTTP_URL = 'http://localhost:3000';

  it('warn пишется один раз при создании бота; с https warn нет', () => {
    const http = captureLogger();
    makeBot([ADMIN_ID], undefined, { logger: http.log, publicUrl: HTTP_URL });
    expect(http.lines.filter((l) => l.level === 40)).toHaveLength(1);

    const https = captureLogger();
    makeBot([ADMIN_ID], undefined, { logger: https.log });
    expect(https.lines.filter((l) => l.level === 40)).toHaveLength(0);
  });

  it('/start и /help отвечают текстом без web_app-кнопки', async () => {
    const { log, lines } = captureLogger();
    const { bot, calls } = makeBot([ADMIN_ID], undefined, { logger: log, publicUrl: HTTP_URL });
    await bot.handleUpdate(messageUpdate('/start ref_ABC'));
    await bot.handleUpdate(messageUpdate('/help'));
    const msgs = sent(calls);
    expect(msgs).toHaveLength(2);
    for (const m of msgs) {
      expect(m.payload.text).toBeTruthy();
      expect(m.payload.reply_markup).toBeUndefined();
    }
    expect(lines.filter((l) => l.level === 40)).toHaveLength(1);
  });

  it('push.send уходит без кнопки', async () => {
    const { push, calls } = makeBot([ADMIN_ID], undefined, { publicUrl: HTTP_URL });
    const res = await push.send(USER_ID, 'Доброе утро', {
      text: 'Открыть карту дня',
      startParam: 'push_20261110',
    });
    expect(res).toEqual({ ok: true });
    expect(sent(calls)[0]!.payload.reply_markup).toBeUndefined();
  });

  it('с https /start по-прежнему даёт web_app-кнопку', async () => {
    const { bot, calls } = makeBot();
    await bot.handleUpdate(messageUpdate('/start'));
    expect(JSON.stringify(sent(calls)[0]!.payload.reply_markup)).toContain('web_app');
  });
});
