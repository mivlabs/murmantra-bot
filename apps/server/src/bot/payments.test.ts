import { eq } from 'drizzle-orm';
import pino from 'pino';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { creditLedger, events, orders, payments, users } from '../db/schema';
import { getBalance } from '../modules/credits/credits';
import { createOrder } from '../modules/payments/payments';
import { upsertUser } from '../modules/users/users';
import { setupTestDb } from '../test/db';
import { FakePaymentsApi } from '../test/payments';
import { createBot } from './index';
import { PAYMENT_DONE } from './texts';

vi.setConfig({ testTimeout: 120_000 });
const logger = pino({ level: 'silent' });
const t = await setupTestDb();
afterAll(t.close);

const PUBLIC_URL = 'https://ezokot.example.com';
const ADMIN_ID = 900;
const USER_ID = 100;

type Call = { method: string; payload: Record<string, unknown> };

/** Бот с перехватом исходящих вызовов Bot API: в Telegram ничего не уходит. */
function makeBot() {
  const { bot } = createBot({
    db: t.db,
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

async function newOrder(sku: 'tarot3' | 'horary3' = 'tarot3') {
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
    const id = await newOrder('horary3');
    const { bot, calls } = makeBot();
    await bot.handleUpdate(successfulPayment(id, 179, 'ch-1'));
    await bot.handleUpdate(successfulPayment(id, 179, 'ch-1'));
    expect(await getBalance(t.db, USER_ID, 'horary')).toBe(3);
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
    const id = await newOrder('horary3');
    const { bot, calls } = makeBot();
    await bot.handleUpdate(successfulPayment(id, 179, 'ch-777'));
    await bot.handleUpdate(command(`/user ${USER_ID}`, 901));
    const reply = byMethod(calls, 'sendMessage').find((c) => c.payload.chat_id === 901);
    expect(reply?.payload.text).toContain('horary: 3');
    expect(reply?.payload.text).toContain('ch-777');
    expect(reply?.payload.text).toContain('horary3');
  });

  it('/refund возвращает звёзды через Bot API и списывает остаток', async () => {
    const id = await newOrder('horary3');
    const { bot, calls } = makeBot();
    await bot.handleUpdate(successfulPayment(id, 179, 'ch-1'));
    await bot.handleUpdate(command('/refund ch-1', ADMIN_ID));
    expect(byMethod(calls, 'refundStarPayment')[0]?.payload).toEqual({
      user_id: USER_ID,
      telegram_payment_charge_id: 'ch-1',
    });
    expect(await getBalance(t.db, USER_ID, 'horary')).toBe(0);
    const [o] = await t.db.select().from(orders);
    expect(o?.status).toBe('refunded');
    const reply = byMethod(calls, 'sendMessage').find((c) => c.payload.chat_id === ADMIN_ID);
    expect(reply?.payload.text).toContain('Списано неиспользованных кредитов: 3');
  });
});
