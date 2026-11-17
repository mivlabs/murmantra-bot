import { CATALOG, SKU_IDS } from '@ezokot/core';
import { SkuId } from '@ezokot/contracts';
import type { SuccessfulPayment } from 'grammy/types';
import { Api } from 'grammy';
import { eq } from 'drizzle-orm';
import pino from 'pino';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { creditLedger, events, orders, payments, readings } from '../../db/schema';
import { expireOrdersJob } from '../../cron/jobs';
import { setupTestDb } from '../../test/db';
import { FakePaymentsApi } from '../../test/payments';
import { consume, getBalance } from '../credits/credits';
import { upsertUser } from '../users/users';
import { STARS_CURRENCY, telegramPaymentsApi } from './api';
import {
  createOrder,
  expireOrders,
  fulfill,
  ORDER_REUSE_MS,
  ORDER_TTL_MS,
  PRE_CHECKOUT_ERRORS,
  refund,
  validatePreCheckout,
} from './payments';

vi.setConfig({ testTimeout: 120_000 });
const t = await setupTestDb();
afterAll(t.close);

const USER = 100;
const OTHER = 200;
let api: FakePaymentsApi;

beforeEach(async () => {
  await t.reset();
  api = new FakePaymentsApi();
  await upsertUser(t.db, { id: USER, first_name: 'Маша' }, null);
  await upsertUser(t.db, { id: OTHER, first_name: 'Катя' }, null);
});

const paymentOf = (orderId: string, stars: number, chargeId = 'charge-1'): SuccessfulPayment => ({
  currency: STARS_CURRENCY,
  total_amount: stars,
  invoice_payload: orderId,
  telegram_payment_charge_id: chargeId,
  provider_payment_charge_id: '',
});

describe('каталог и контракты', () => {
  it('SKU в контрактах совпадают с каталогом', () => {
    expect([...SkuId.options].sort()).toEqual([...SKU_IDS].sort());
  });
});

describe('telegramPaymentsApi', () => {
  it('createInvoiceLink: XTR, пустой provider_token, одна позиция с ценой', async () => {
    const tg = new Api('123:TEST');
    const calls: { method: string; payload: unknown }[] = [];
    tg.config.use((_prev, method, payload) => {
      calls.push({ method, payload });
      const result = method === 'createInvoiceLink' ? 'https://t.me/$abc' : true;
      return Promise.resolve({ ok: true as const, result: result as never });
    });
    const p = telegramPaymentsApi(tg);
    const url = await p.createInvoiceLink({
      title: 'T',
      description: 'D',
      payload: 'o1',
      stars: 25,
    });
    await p.refundStarPayment(USER, 'ch');
    expect(url).toBe('https://t.me/$abc');
    expect(calls).toEqual([
      {
        method: 'createInvoiceLink',
        payload: {
          title: 'T',
          description: 'D',
          payload: 'o1',
          provider_token: '',
          currency: 'XTR',
          prices: [{ label: 'T', amount: 25 }],
        },
      },
      { method: 'refundStarPayment', payload: { user_id: USER, telegram_payment_charge_id: 'ch' } },
    ]);
  });
});

describe('createOrder', () => {
  it('order created с ценой из каталога, payload инвойса = order_id', async () => {
    const res = await createOrder({ db: t.db, api }, USER, 'followup5');
    const [o] = await t.db.select().from(orders);
    expect(o).toMatchObject({
      id: res.orderId,
      userId: USER,
      sku: 'followup5',
      stars: 20,
      status: 'created',
    });
    expect(api.invoices).toEqual([
      {
        title: CATALOG.followup5.title_ru,
        description: CATALOG.followup5.description_ru,
        payload: res.orderId,
        stars: 20,
      },
    ]);
    expect(res.invoiceUrl).toContain(res.orderId);
  });

  it('SKU не в продаже (позиция v2): 400, order не создаётся', async () => {
    // С куска 19 в продаже все SKU MVP; не в продаже только позиции вне каталога (v2).
    for (const sku of ['week_unlimited' as SkuId]) {
      await expect(createOrder({ db: t.db, api }, USER, sku)).rejects.toMatchObject({
        code: 'validation_error',
        status: 400,
      });
    }
    expect(await t.db.select().from(orders)).toHaveLength(0);
    expect(api.invoices).toHaveLength(0);
  });

  it('свежий created order на тот же SKU переиспользуется, ссылка выпускается заново', async () => {
    const a = await createOrder({ db: t.db, api }, USER, 'tarot3');
    const b = await createOrder({ db: t.db, api }, USER, 'tarot3');
    expect(b.orderId).toBe(a.orderId);
    expect(api.invoices.map((i) => i.payload)).toEqual([a.orderId, a.orderId]);
    // другой SKU, другой пользователь: новый order
    const c = await createOrder({ db: t.db, api }, USER, 'followup5');
    const d = await createOrder({ db: t.db, api }, OTHER, 'tarot3');
    expect(new Set([a.orderId, c.orderId, d.orderId]).size).toBe(3);
  });

  it('старше 15 минут, оплаченный или по старой цене: новый order', async () => {
    const old = new Date(Date.now() - ORDER_REUSE_MS - 60_000);
    await t.db.insert(orders).values([
      { userId: USER, sku: 'tarot3', stars: 25, status: 'created', createdAt: old },
      { userId: USER, sku: 'tarot3', stars: 25, status: 'paid' },
      { userId: USER, sku: 'tarot3', stars: 10, status: 'created' },
    ]);
    const res = await createOrder({ db: t.db, api }, USER, 'tarot3');
    expect(await t.db.select().from(orders)).toHaveLength(4);
    const [o] = await t.db.select().from(orders).where(eq(orders.id, res.orderId));
    expect(o).toMatchObject({ status: 'created', stars: 25 });
  });
});

describe('validatePreCheckout', () => {
  async function order() {
    return (await createOrder({ db: t.db, api }, USER, 'tarot3')).orderId;
  }
  const q = (
    payload: string,
    over: Partial<{ userId: number; totalAmount: number; currency: string }> = {},
  ) => ({
    userId: USER,
    currency: STARS_CURRENCY,
    totalAmount: 25,
    payload,
    ...over,
  });

  it('свой свежий order с верной суммой: ok', async () => {
    expect(await validatePreCheckout(t.db, q(await order()))).toEqual({ ok: true });
  });

  it('стартовый набор: два открытых инвойса, оплатить можно только первый', async () => {
    const first = (await createOrder({ db: t.db, api }, USER, 'tarot3_start')).orderId;
    // Второй order появился до оплаты первого (например, со старой ссылки).
    const [second] = await t.db
      .insert(orders)
      .values({ userId: USER, sku: 'tarot3_start', stars: 50, status: 'created' })
      .returning({ id: orders.id });
    expect(await validatePreCheckout(t.db, q(first, { totalAmount: 50 }))).toEqual({ ok: true });
    const paid = await fulfill(t.db, { userId: USER, payment: paymentOf(first, 50) });
    expect(paid).toMatchObject({ status: 'paid', sku: 'tarot3_start', credits: 3 });
    expect(await getBalance(t.db, USER, 'tarot3')).toBe(3);
    expect(await validatePreCheckout(t.db, q(second!.id, { totalAmount: 50 }))).toEqual({
      ok: false,
      message: PRE_CHECKOUT_ERRORS.starterTaken,
    });
    // Обычный пакет после стартового набора покупается как раньше.
    const pack = (await createOrder({ db: t.db, api }, USER, 'tarot3_x5')).orderId;
    expect(await validatePreCheckout(t.db, q(pack, { totalAmount: 99 }))).toEqual({ ok: true });
    await expect(createOrder({ db: t.db, api }, USER, 'tarot3_start')).rejects.toMatchObject({
      code: 'validation_error',
    });
  });

  it('изменённая сумма, другая валюта, чужой пользователь, мусорный payload: ok=false', async () => {
    const id = await order();
    expect(await validatePreCheckout(t.db, q(id, { totalAmount: 1 }))).toEqual({
      ok: false,
      message: PRE_CHECKOUT_ERRORS.wrongAmount,
    });
    expect(await validatePreCheckout(t.db, q(id, { currency: 'USD' }))).toMatchObject({
      ok: false,
    });
    expect(await validatePreCheckout(t.db, q(id, { userId: OTHER }))).toEqual({
      ok: false,
      message: PRE_CHECKOUT_ERRORS.wrongUser,
    });
    expect(await validatePreCheckout(t.db, q('not-a-uuid'))).toEqual({
      ok: false,
      message: PRE_CHECKOUT_ERRORS.notFound,
    });
    expect(
      await validatePreCheckout(t.db, q('6f1c2b4e-0000-4000-8000-000000000000')),
    ).toMatchObject({
      ok: false,
    });
  });

  it('оплаченный и старше суток order: ok=false', async () => {
    const id = await order();
    const later = new Date(Date.now() + ORDER_TTL_MS + 60_000);
    expect(await validatePreCheckout(t.db, q(id), later)).toEqual({
      ok: false,
      message: PRE_CHECKOUT_ERRORS.expired,
    });
    await fulfill(t.db, { userId: USER, payment: paymentOf(id, 25) });
    expect(await validatePreCheckout(t.db, q(id))).toEqual({
      ok: false,
      message: PRE_CHECKOUT_ERRORS.notPayable,
    });
  });

  it('order на SKU не в продаже (создан до выключения): ok=false', async () => {
    const [o] = await t.db
      .insert(orders)
      .values({ userId: USER, sku: 'week_unlimited', stars: 199, status: 'created' })
      .returning();
    expect(await validatePreCheckout(t.db, q(o!.id, { totalAmount: 199 }))).toEqual({
      ok: false,
      message: PRE_CHECKOUT_ERRORS.notOnSale,
    });
  });

  it('цена в order разошлась с каталогом: ok=false', async () => {
    const [o] = await t.db
      .insert(orders)
      .values({ userId: USER, sku: 'tarot3', stars: 1, status: 'created' })
      .returning();
    expect(await validatePreCheckout(t.db, q(o!.id, { totalAmount: 1 }))).toMatchObject({
      ok: false,
    });
  });
});

describe('fulfill', () => {
  it('followup5 начисляет 5 кредитов, order paid, событие payment_succeeded', async () => {
    const { orderId } = await createOrder({ db: t.db, api }, USER, 'followup5');
    const res = await fulfill(t.db, { userId: USER, payment: paymentOf(orderId, 20) });
    expect(res).toMatchObject({ status: 'paid', sku: 'followup5', credits: 5 });
    expect(await getBalance(t.db, USER, 'followup')).toBe(5);
    const [o] = await t.db.select().from(orders);
    expect(o?.status).toBe('paid');
    const [p] = await t.db.select().from(payments);
    expect(p).toMatchObject({
      orderId,
      userId: USER,
      stars: 20,
      status: 'paid',
      telegramPaymentChargeId: 'charge-1',
    });
    const ev = await t.db.select().from(events).where(eq(events.name, 'payment_succeeded'));
    expect(ev.map((e) => e.props)).toEqual([{ sku: 'followup5', stars: 20 }]);
  });

  it('повторный successful_payment с тем же charge_id не начисляет второй раз', async () => {
    const { orderId } = await createOrder({ db: t.db, api }, USER, 'tarot3');
    const msg = { userId: USER, payment: paymentOf(orderId, 25) };
    const [a, b] = await Promise.all([fulfill(t.db, msg), fulfill(t.db, msg)]);
    expect([a.status, b.status].sort()).toEqual(['duplicate', 'paid']);
    expect((await fulfill(t.db, msg)).status).toBe('duplicate');
    expect(await getBalance(t.db, USER, 'tarot3')).toBe(1);
    expect(await t.db.select().from(payments)).toHaveLength(1);
    expect(await t.db.select().from(creditLedger)).toHaveLength(1);
  });

  it('просроченный order всё равно принимается: звёзды уже списаны', async () => {
    const { orderId } = await createOrder({ db: t.db, api }, USER, 'tarot3');
    await t.db.update(orders).set({ status: 'expired' });
    expect((await fulfill(t.db, { userId: USER, payment: paymentOf(orderId, 25) })).status).toBe(
      'paid',
    );
  });

  it('несходящийся платёж не начисляет: чужой order, другая сумма, второй charge на order', async () => {
    const { orderId } = await createOrder({ db: t.db, api }, USER, 'tarot3');
    expect(await fulfill(t.db, { userId: OTHER, payment: paymentOf(orderId, 25) })).toEqual({
      status: 'rejected',
      reason: 'wrong_user',
    });
    expect(await fulfill(t.db, { userId: USER, payment: paymentOf(orderId, 1) })).toEqual({
      status: 'rejected',
      reason: 'wrong_amount',
    });
    expect(await fulfill(t.db, { userId: USER, payment: paymentOf('garbage', 25) })).toEqual({
      status: 'rejected',
      reason: 'unknown_order',
    });
    await fulfill(t.db, { userId: USER, payment: paymentOf(orderId, 25, 'c1') });
    expect(await fulfill(t.db, { userId: USER, payment: paymentOf(orderId, 25, 'c2') })).toEqual({
      status: 'rejected',
      reason: 'not_payable',
    });
    expect(await getBalance(t.db, USER, 'tarot3')).toBe(1);
  });
});

describe('refund', () => {
  // Возврат работает по любому SKU каталога, даже снятому с продажи: order кладём напрямую.
  async function buy(sku: 'horary3' | 'horary1', chargeId: string) {
    const [o] = await t.db
      .insert(orders)
      .values({ userId: USER, sku, stars: CATALOG[sku].stars, status: 'created' })
      .returning({ id: orders.id });
    const orderId = o!.id;
    await fulfill(t.db, {
      userId: USER,
      payment: paymentOf(orderId, CATALOG[sku].stars, chargeId),
    });
  }
  async function spend(n: number) {
    for (let i = 0; i < n; i++) {
      await t.db.transaction(async (tx) => {
        const [r] = await tx
          .insert(readings)
          .values({ userId: USER, kind: 'horary', source: 'credit', status: 'done', input: {} })
          .returning();
        await consume(tx, USER, 'horary', r!.id);
      });
    }
  }

  it('после частичного использования пакета списывает только остаток', async () => {
    await buy('horary3', 'ch-pack');
    await spend(1);
    const res = await refund({ db: t.db, api }, 'ch-pack', 900);
    expect(res).toEqual({
      status: 'refunded',
      userId: USER,
      sku: 'horary3',
      stars: 179,
      debited: 2,
    });
    expect(api.refunds).toEqual([{ userId: USER, chargeId: 'ch-pack' }]);
    expect(await getBalance(t.db, USER, 'horary')).toBe(0);
    const [p] = await t.db.select().from(payments);
    expect(p?.status).toBe('refunded');
    expect(p?.refundedAt).not.toBeNull();
    const [o] = await t.db.select().from(orders);
    expect(o?.status).toBe('refunded');
    const ev = await t.db.select().from(events).where(eq(events.name, 'payment_refunded'));
    expect(ev[0]?.props).toMatchObject({ sku: 'horary3', credits_debited: 2, admin_id: 900 });
  });

  it('пакет потрачен полностью: звёзды возвращаем, баланс не уходит в минус', async () => {
    await buy('horary1', 'ch-1');
    await spend(1);
    expect(await refund({ db: t.db, api }, 'ch-1', 900)).toMatchObject({
      status: 'refunded',
      debited: 0,
    });
    expect(await getBalance(t.db, USER, 'horary')).toBe(0);
  });

  it('старый пакет и новая покупка: забираем только то, что осталось от возвращаемой', async () => {
    await buy('horary3', 'ch-old');
    await buy('horary1', 'ch-new');
    await spend(1); // ушёл из старого пакета
    expect(await refund({ db: t.db, api }, 'ch-old', 900)).toMatchObject({ debited: 2 });
    expect(await getBalance(t.db, USER, 'horary')).toBe(1);
  });

  it('повторный возврат и неизвестный charge_id ничего не делают', async () => {
    await buy('horary1', 'ch-1');
    await refund({ db: t.db, api }, 'ch-1', 900);
    expect(await refund({ db: t.db, api }, 'ch-1', 900)).toEqual({ status: 'already_refunded' });
    expect(await refund({ db: t.db, api }, 'nope', 900)).toEqual({ status: 'not_found' });
    expect(api.refunds).toHaveLength(1);
  });

  it('ошибка Telegram: в базе ничего не меняется', async () => {
    await buy('horary1', 'ch-1');
    api.failNext = new Error('Bad Request: something');
    await expect(refund({ db: t.db, api }, 'ch-1', 900)).rejects.toThrow('something');
    const [p] = await t.db.select().from(payments);
    expect(p?.status).toBe('paid');
    expect(await getBalance(t.db, USER, 'horary')).toBe(1);
  });

  it('CHARGE_ALREADY_REFUNDED от Telegram: довершаем возврат в базе', async () => {
    await buy('horary1', 'ch-1');
    api.failNext = new Error(
      "Call to 'refundStarPayment' failed! (400: Bad Request: CHARGE_ALREADY_REFUNDED)",
    );
    expect(await refund({ db: t.db, api }, 'ch-1', 900)).toMatchObject({
      status: 'refunded',
      debited: 1,
    });
  });
});

describe('expireOrders', () => {
  it('created старше суток → expired, свежие и оплаченные не трогает', async () => {
    const old = new Date(Date.now() - ORDER_TTL_MS - 60_000);
    await t.db.insert(orders).values([
      { userId: USER, sku: 'tarot3', stars: 25, status: 'created', createdAt: old },
      { userId: USER, sku: 'tarot3', stars: 25, status: 'paid', createdAt: old },
      { userId: USER, sku: 'tarot3', stars: 25, status: 'created' },
    ]);
    expect(await expireOrders(t.db)).toBe(1);
    const statuses = (await t.db.select().from(orders)).map((o) => o.status).sort();
    expect(statuses).toEqual(['created', 'expired', 'paid']);
  });

  it('cron-задача помечает просроченные под advisory-lock', async () => {
    const old = new Date(Date.now() - ORDER_TTL_MS - 60_000);
    await t.db
      .insert(orders)
      .values({ userId: USER, sku: 'tarot3', stars: 25, status: 'created', createdAt: old });
    await expireOrdersJob({ db: t.db, logger: pino({ level: 'silent' }) }).run();
    const [o] = await t.db.select().from(orders);
    expect(o?.status).toBe('expired');
  });
});
