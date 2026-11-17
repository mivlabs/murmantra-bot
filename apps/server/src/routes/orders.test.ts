import pino from 'pino';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app';
import { orders, payments } from '../db/schema';
import { completeOnboarding, upsertUser } from '../modules/users/users';
import { createServices } from '../services';
import { setupTestDb } from '../test/db';
import { FakePaymentsApi } from '../test/payments';

vi.setConfig({ testTimeout: 120_000 });
const USER = 100;
const logger = pino({ level: 'silent' });
const t = await setupTestDb();
afterAll(t.close);

let api: FakePaymentsApi;
const build = (withPayments = true) =>
  createApp({
    db: t.db,
    logger,
    auth: { devUserId: USER },
    services: createServices({ db: t.db, logger, ...(withPayments ? { payments: api } : {}) }),
  });

beforeEach(async () => {
  await t.reset();
  api = new FakePaymentsApi();
  await upsertUser(t.db, { id: USER, first_name: 'Маша' }, null);
  await completeOnboarding(t.db, USER, { display_name: 'Маша', birth_date: '1990-05-17' });
});

const post = (app: ReturnType<typeof build>, path: string, body: unknown) =>
  app.request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

describe('POST /api/orders', () => {
  it('создаёт order по SKU и отдаёт invoice_url', async () => {
    const res = await post(build(), '/api/orders', { sku: 'followup5' });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { order_id: string; invoice_url: string };
    const [o] = await t.db.select().from(orders);
    expect(o).toMatchObject({ id: body.order_id, sku: 'followup5', stars: 20, status: 'created' });
    expect(body.invoice_url).toContain(body.order_id);
  });

  it('стартовый набор: 50 звёзд за три расклада, только пока покупок не было', async () => {
    const app = build();
    const res = await post(app, '/api/orders', { sku: 'tarot3_start' });
    expect(res.status).toBe(201);
    const [o] = await t.db.select().from(orders);
    expect(o).toMatchObject({ sku: 'tarot3_start', stars: 50, status: 'created' });

    // Любая принятая оплата закрывает стартовый набор навсегда.
    await t.db.insert(payments).values({
      orderId: o!.id,
      userId: USER,
      telegramPaymentChargeId: 'charge-starter-1',
      stars: 50,
      status: 'paid',
      raw: {},
    });
    const again = await post(app, '/api/orders', { sku: 'tarot3_start' });
    expect(again.status).toBe(400);
    expect(((await again.json()) as { error: { message: string } }).error.message).toContain(
      'первой покупке',
    );
    expect((await post(app, '/api/orders', { sku: 'tarot3_x5' })).status).toBe(201);
    expect((await post(app, '/api/orders', { sku: 'yesno_extra' })).status).toBe(400);
  });

  it('неизвестный SKU и попытка задать цену: 400', async () => {
    const app = build();
    expect((await post(app, '/api/orders', { sku: 'week_unlimited' })).status).toBe(400);
    expect((await post(app, '/api/orders', { sku: 'tarot3', stars: 1 })).status).toBe(400);
    expect(await t.db.select().from(orders)).toHaveLength(0);
  });

  it('совместимость в продаже (кусок 19): order на 75 звёзд', async () => {
    const res = await post(build(), '/api/orders', { sku: 'compat_full' });
    expect(res.status).toBe(201);
    const [o] = await t.db.select().from(orders);
    expect(o).toMatchObject({ sku: 'compat_full', stars: 75, status: 'created' });
  });

  it('повторный POST /orders на тот же SKU отдаёт тот же order', async () => {
    const app = build();
    const a = (await (await post(app, '/api/orders', { sku: 'tarot3' })).json()) as {
      order_id: string;
    };
    const b = (await (await post(app, '/api/orders', { sku: 'tarot3' })).json()) as {
      order_id: string;
    };
    expect(b.order_id).toBe(a.order_id);
    expect(await t.db.select().from(orders)).toHaveLength(1);
  });

  it('Telegram не ответил или бот не настроен: 503', async () => {
    api.failNext = new Error('network');
    const res = await post(build(), '/api/orders', { sku: 'tarot3' });
    expect(res.status).toBe(503);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe('unavailable');
    expect((await post(build(false), '/api/orders', { sku: 'tarot3' })).status).toBe(503);
  });
});

describe('402 из POST /api/readings', () => {
  it('сразу создаёт order и возвращает invoice_url', async () => {
    const res = await post(build(), '/api/readings', {
      kind: 'matrix_full',
      idempotency_key: 'key-402-matrix',
    });
    expect(res.status).toBe(402);
    const body = (await res.json()) as { sku: string; invoice_url: string | null };
    expect(body.sku).toBe('matrix_full');
    const [o] = await t.db.select().from(orders);
    expect(o).toMatchObject({ sku: 'matrix_full', stars: 99, status: 'created' });
    expect(body.invoice_url).toContain(o!.id);
  });

  it('402-хук создаёт order и для совместимости', async () => {
    const svc = createServices({ db: t.db, logger, payments: api });
    expect(await svc.invoiceUrl!(USER, 'compat_full')).toContain('invoice');
    expect(await t.db.select().from(orders)).toHaveLength(1);
  });

  it('повторный 402 на тот же SKU не плодит orders', async () => {
    const app = build();
    for (const key of ['key-402-a', 'key-402-b']) {
      const res = await post(app, '/api/readings', { kind: 'matrix_full', idempotency_key: key });
      expect(res.status).toBe(402);
    }
    expect(await t.db.select().from(orders)).toHaveLength(1);
  });

  it('если инвойс не создался, 402 всё равно уходит с invoice_url: null', async () => {
    api.failNext = new Error('network');
    const res = await post(build(), '/api/readings', {
      kind: 'matrix_full',
      idempotency_key: 'key-402-matrix',
    });
    expect(res.status).toBe(402);
    expect(((await res.json()) as { invoice_url: string | null }).invoice_url).toBeNull();
  });
});
