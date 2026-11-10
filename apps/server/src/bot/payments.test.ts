import { eq } from 'drizzle-orm';
import pino from 'pino';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app';
import { creditLedger, events, orders, payments, users } from '../db/schema';
import { getBalance } from '../modules/credits/credits';
import { createOrder } from '../modules/payments/payments';
import { upsertUser } from '../modules/users/users';
import { setupTestDb } from '../test/db';
import { FakePaymentsApi } from '../test/payments';
import { createBot } from './index';
import { PAYMENT_DONE, PAYMENT_REJECTED } from './texts';

vi.setConfig({ testTimeout: 120_000 });
const logger = pino({ level: 'silent' });
const t = await setupTestDb();
afterAll(t.close);

const PUBLIC_URL = 'https://ezokot.example.com';
const ADMIN_ID = 900;
const USER_ID = 100;

type Call = { method: string; payload: Record<string, unknown> };

/** Бот с перехватом исходящих вызовов Bot API: в Telegram ничего не уходит. */
function makeBot(db: typeof t.db = t.db) {
  const { bot } = createBot({
    db,
    logger,
    token: '123456:TEST',
    publicUrl: PUBLIC_URL,
    adminIds: [ADMIN_ID],
    preCheckoutTimeoutMs: 5_000,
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
    return Promise.resolve({ ok: true as const, result: true as never });
  });
  return { bot, calls };
}

let updateId = 1;
const from = (id: number) => ({ id, is_bot: false, first_name: 'Маша', username: `u${id}` });

function preCheckout(payload: string, amount: number, userId = USER_ID) {
  return {
    update_id: updateId++,
    pre_checkout_query: {
      id: `pcq${updateId}`,
      from: from(userId),
      currency: 'XTR',
      total_amount: amount,
      invoice_payload: payload,
    },
  };
}

function successfulPayment(payload: string, amount: number, chargeId: string, userId = USER_ID) {
  return {
    update_id: updateId++,
    message: {
      message_id: updateId,
      date: 1,
      chat: { id: userId, type: 'private' as const, first_name: 'Маша' },
      from: from(userId),
      successful_payment: {
        currency: 'XTR',
        total_amount: amount,
        invoice_payload: payload,
        telegram_payment_charge_id: chargeId,
        provider_payment_charge_id: '',
      },
    },
  };
}

function command(text: string, userId: number) {
  const cmd = text.split(/\s/)[0]!;
  return {
    update_id: updateId++,
    message: {
      message_id: updateId,
      date: 1,
      chat: { id: userId, type: 'private' as const, first_name: 'Маша' },
      from: from(userId),
      text,
      entities: [{ type: 'bot_command' as const, offset: 0, length: cmd.length }],
    },
  };
}

const byMethod = (calls: Call[], method: string) => calls.filter((c) => c.method === method);

beforeEach(async () => {
  await t.reset();
  await upsertUser(t.db, { id: USER_ID, first_name: 'Маша' }, null);
});

async function newOrder(sku: 'tarot3' | 'followup5' = 'tarot3') {
  return (await createOrder({ db: t.db, api: new FakePaymentsApi() }, USER_ID, sku)).orderId;
}

describe('pre_checkout_query', () => {
  it('верный order: ok=true', async () => {
    const id = await newOrder();
    const { bot, calls } = makeBot();
    await bot.handleUpdate(preCheckout(id, 25));
    const [ans] = byMethod(calls, 'answerPreCheckoutQuery');
    expect(ans?.payload).toMatchObject({ ok: true });
    expect(ans?.payload.error_message).toBeUndefined();
  });

  it('изменённая сумма, чужой пользователь, оплаченный order: ok=false с текстом', async () => {
    const id = await newOrder();
    const { bot, calls } = makeBot();
    await bot.handleUpdate(preCheckout(id, 1));
    await bot.handleUpdate(preCheckout(id, 25, 555));
    await bot.handleUpdate(successfulPayment(id, 25, 'ch-1'));
    await bot.handleUpdate(preCheckout(id, 25));
    const answers = byMethod(calls, 'answerPreCheckoutQuery').map((c) => c.payload);
    expect(answers).toHaveLength(3);
    for (const a of answers) {
      expect(a.ok).toBe(false);
      expect(typeof a.error_message).toBe('string');
    }
  });
});

describe('successful_payment', () => {
  it('начисляет, пишет пользователю с кнопкой web_app; повтор молча игнорируется', async () => {
    const id = await newOrder('followup5');
    const { bot, calls } = makeBot();
    await bot.handleUpdate(successfulPayment(id, 20, 'ch-1'));
    await bot.handleUpdate(successfulPayment(id, 20, 'ch-1'));
    expect(await getBalance(t.db, USER_ID, 'followup')).toBe(5);
    const msgs = byMethod(calls, 'sendMessage');
    expect(msgs).toHaveLength(1);
    expect(msgs[0]!.payload.text).toBe(PAYMENT_DONE);
    expect(JSON.stringify(msgs[0]!.payload.reply_markup)).toContain('web_app');
  });

  it('платёж не сошёлся с order: кредитов нет, звёзды возвращаются, админ в курсе', async () => {
    const id = await newOrder();
    const { bot, calls } = makeBot();
    await bot.handleUpdate(successfulPayment(id, 1, 'ch-bad'));
    expect(await getBalance(t.db, USER_ID, 'tarot3')).toBe(0);
    expect(byMethod(calls, 'refundStarPayment')[0]?.payload).toEqual({
      user_id: USER_ID,
      telegram_payment_charge_id: 'ch-bad',
    });
    const toAdmin = byMethod(calls, 'sendMessage').find((c) => c.payload.chat_id === ADMIN_ID);
    expect(toAdmin?.payload.text).toContain('ch-bad');
  });

  it('автовозврат: CHARGE_ALREADY_REFUNDED от Telegram считается успехом', async () => {
    const id = await newOrder();
    const { bot, calls } = makeBot();
    bot.api.config.use((prev, method, payload, signal) => {
      if (method === 'refundStarPayment') {
        return Promise.resolve({
          ok: false as const,
          error_code: 400,
          description: 'Bad Request: CHARGE_ALREADY_REFUNDED',
        });
      }
      return prev(method, payload, signal);
    });
    await bot.handleUpdate(successfulPayment(id, 1, 'ch-again'));
    const toUser = byMethod(calls, 'sendMessage').find((c) => c.payload.chat_id === USER_ID);
    expect(toUser?.payload.text).toBe(PAYMENT_REJECTED);
    const toAdmin = byMethod(calls, 'sendMessage').find((c) => c.payload.chat_id === ADMIN_ID);
    expect(toAdmin?.payload.text).toContain('Звёзды возвращены автоматически.');
  });
});

describe('админ-команды', () => {
  it('не-админу /refund, /grant, /user молча игнорируются', async () => {
    const id = await newOrder();
    const { bot, calls } = makeBot();
    await bot.handleUpdate(successfulPayment(id, 25, 'ch-1'));
    calls.length = 0;
    await bot.handleUpdate(command('/refund ch-1', USER_ID));
    await bot.handleUpdate(command(`/grant ${USER_ID} tarot3 5`, USER_ID));
    await bot.handleUpdate(command(`/user ${USER_ID}`, USER_ID));
    expect(calls).toHaveLength(0);
    expect(await getBalance(t.db, USER_ID, 'tarot3')).toBe(1);
    const [p] = await t.db.select().from(payments);
    expect(p?.status).toBe('paid');
  });

  it('/grant начисляет с reason=admin и событием; кривые аргументы дают подсказку', async () => {
    const { bot, calls } = makeBot();
    await bot.handleUpdate(command(`/grant ${USER_ID} horary 2`, ADMIN_ID));
    expect(await getBalance(t.db, USER_ID, 'horary')).toBe(2);
    const [row] = await t.db.select().from(creditLedger);
    expect(row).toMatchObject({ reason: 'admin', delta: 2, creditKind: 'horary' });
    const ev = await t.db.select().from(events).where(eq(events.name, 'admin_grant'));
    expect(ev[0]?.props).toMatchObject({ credit_kind: 'horary', amount: 2, admin_id: ADMIN_ID });

    await bot.handleUpdate(command(`/grant ${USER_ID} gold 2`, ADMIN_ID));
    await bot.handleUpdate(command(`/grant ${USER_ID} horary 0`, ADMIN_ID));
    await bot.handleUpdate(command('/grant 777 horary 1', ADMIN_ID));
    expect(await t.db.select().from(creditLedger)).toHaveLength(1);
    expect(byMethod(calls, 'sendMessage')).toHaveLength(4);
  });

  it('админ из users.is_admin тоже может; /user показывает баланс и charge_id', async () => {
    await upsertUser(t.db, { id: 901, first_name: 'Админ' }, null);
    await t.db.update(users).set({ isAdmin: true }).where(eq(users.id, 901));
    const id = await newOrder('followup5');
    const { bot, calls } = makeBot();
    await bot.handleUpdate(successfulPayment(id, 20, 'ch-777'));
    await bot.handleUpdate(command(`/user ${USER_ID}`, 901));
    const reply = byMethod(calls, 'sendMessage').find((c) => c.payload.chat_id === 901);
    expect(reply?.payload.text).toContain('followup: 5');
    expect(reply?.payload.text).toContain('ch-777');
    expect(reply?.payload.text).toContain('followup5');
  });

  it('/refund возвращает звёзды через Bot API и списывает остаток', async () => {
    const id = await newOrder('followup5');
    const { bot, calls } = makeBot();
    await bot.handleUpdate(successfulPayment(id, 20, 'ch-1'));
    await bot.handleUpdate(command('/refund ch-1', ADMIN_ID));
    expect(byMethod(calls, 'refundStarPayment')[0]?.payload).toEqual({
      user_id: USER_ID,
      telegram_payment_charge_id: 'ch-1',
    });
    expect(await getBalance(t.db, USER_ID, 'followup')).toBe(0);
    const [o] = await t.db.select().from(orders);
    expect(o?.status).toBe('refunded');
    const reply = byMethod(calls, 'sendMessage').find((c) => c.payload.chat_id === ADMIN_ID);
    expect(reply?.payload.text).toContain('Списано неиспользованных кредитов: 5');
  });
});

describe('successful_payment: сбой записи', () => {
  /** БД, в которой не проходит ни одна транзакция: fulfill бросает. */
  const brokenDb = () =>
    new Proxy(t.db, {
      get(target, prop, receiver) {
        if (prop === 'transaction') {
          return async () => {
            throw new Error('db down');
          };
        }
        return Reflect.get(target, prop, receiver) as unknown;
      },
    });

  const SECRET = 'webhook-secret';
  const postUpdate = (bot: ReturnType<typeof makeBot>['bot'], update: unknown) =>
    createApp({ db: t.db, logger, botWebhook: { bot, secret: SECRET } }).request('/bot/webhook', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'X-Telegram-Bot-Api-Secret-Token': SECRET,
      },
      body: JSON.stringify(update),
    });

  it('fulfill бросает: вебхук отвечает 5xx, админ уведомлён; повтор Telegram начисляет один раз', async () => {
    const id = await newOrder();
    const update = successfulPayment(id, 25, 'ch-retry');
    const broken = makeBot(brokenDb());
    const res = await postUpdate(broken.bot, update);
    expect(res.status).toBeGreaterThanOrEqual(500);
    const toAdmin = byMethod(broken.calls, 'sendMessage').filter(
      (c) => c.payload.chat_id === ADMIN_ID,
    );
    expect(toAdmin).toHaveLength(1);
    expect(toAdmin[0]?.payload.text).toContain('ch-retry');
    expect(byMethod(broken.calls, 'sendMessage').some((c) => c.payload.chat_id === USER_ID)).toBe(
      false,
    );
    expect(await getBalance(t.db, USER_ID, 'tarot3')).toBe(0);

    // Telegram повторяет тот же апдейт, БД уже в порядке.
    const ok = makeBot();
    expect((await postUpdate(ok.bot, update)).status).toBe(200);
    expect((await postUpdate(ok.bot, update)).status).toBe(200);
    expect(await getBalance(t.db, USER_ID, 'tarot3')).toBe(1);
    expect(await t.db.select().from(payments)).toHaveLength(1);
  });

  it('уведомление админа тоже упало: вебхук всё равно 5xx', async () => {
    const id = await newOrder();
    const broken = makeBot(brokenDb());
    broken.bot.api.config.use((prev, method, payload, signal) => {
      if (method === 'sendMessage') throw new Error('telegram down');
      return prev(method, payload, signal);
    });
    const res = await postUpdate(broken.bot, successfulPayment(id, 25, 'ch-x'));
    expect(res.status).toBeGreaterThanOrEqual(500);
  });
});
