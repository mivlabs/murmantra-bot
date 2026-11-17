import { LeafResponse } from '@ezokot/contracts';
import { drawDaily, getCard } from '@ezokot/core';
import { and, eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { creditLedger, dailyCards, events, payments, orders, readings, users } from '../db/schema';
import { getBalance } from '../modules/credits/credits';
import { localDate } from '../modules/readings/time';
import { upsertUser } from '../modules/users/users';
import {
  USER,
  get,
  grantCredits,
  insertQuestion,
  llm,
  logger,
  post,
  readingOf,
  services,
  t,
} from '../test/readings-harness';

/** Реконцепт «Личный альманах»: листок без анкеты и без LLM, подарок, лесенка, повтор вопроса. */

const NEWBIE = 777;
/** Приложение от лица новой пользовательницы: зашла в бот, анкету ещё не заполняла. */
async function newbieApp() {
  await upsertUser(t.db, { id: NEWBIE, first_name: 'Катя' }, null);
  return createApp({ db: t.db, logger, auth: { devUserId: NEWBIE }, services });
}

const eventsOf = async (userId: number, name: string) =>
  t.db
    .select()
    .from(events)
    .where(and(eq(events.userId, userId), eq(events.name, name)));

describe('POST /api/leaf/tear', () => {
  it('листок отрывается без анкеты: карта дня сразу готова и посчитана из id и даты', async () => {
    const app = await newbieApp();
    const before = LeafResponse.parse(await (await app.request('/api/leaf')).json());
    expect(before.today.daily).toBeNull();
    expect(before.streak).toBe(0);

    const requests = llm.requests.length;
    const res = await app.request('/api/leaf/tear', { method: 'POST' });
    expect(res.status).toBe(200);
    const leaf = LeafResponse.parse(await res.json());
    const today = localDate('Europe/Moscow');
    const drawn = drawDaily(NEWBIE, today);
    const card = getCard(drawn.cardId);
    expect(leaf.today.daily).toMatchObject({
      kind: 'daily_card',
      status: 'done',
      is_fallback: false,
      input: { spread: 'daily_card', cards: [drawn], local_date: today },
    });
    expect(leaf.today.daily?.output?.title).toBe(card.name_ru);
    expect(leaf.today.daily?.output?.paragraphs).toEqual([
      drawn.reversed ? card.meaning_reversed : card.meaning_upright,
    ]);
    expect(leaf.today.daily?.output?.quote.length).toBeGreaterThan(10);
    expect(leaf.streak).toBe(1);
    // LLM не звали, runner не запускали.
    expect(llm.requests.length).toBe(requests);
    expect((await eventsOf(NEWBIE, 'leaf_torn')).map((e) => e.props)).toEqual([{ streak: 1 }]);
  });

  it('повторное отрывание ничего не меняет: та же карта, одно событие', async () => {
    const app = await newbieApp();
    const [a, b, c] = await Promise.all(
      [1, 2, 3].map(() => app.request('/api/leaf/tear', { method: 'POST' })),
    );
    const ids = await Promise.all(
      [a!, b!, c!].map(async (r) => LeafResponse.parse(await r.json()).today.daily?.id),
    );
    expect(new Set(ids).size).toBe(1);
    expect(await t.db.select().from(dailyCards).where(eq(dailyCards.userId, NEWBIE))).toHaveLength(
      1,
    );
    expect(await eventsOf(NEWBIE, 'leaf_torn')).toHaveLength(1);
    // GET /daily отдаёт тот же листок.
    await get('/api/daily');
    await get('/api/daily');
    expect(await t.db.select().from(dailyCards).where(eq(dailyCards.userId, USER))).toHaveLength(1);
  });

  it('остальное до анкеты закрыто', async () => {
    const app = await newbieApp();
    expect((await app.request('/api/leaves')).status).toBe(403);
    expect((await app.request('/api/daily')).status).toBe(403);
    expect((await app.request('/api/readings')).status).toBe(403);
  });

  it('серия: листки подряд считаются, пропущенный день её рвёт', async () => {
    const today = localDate('Europe/Moscow');
    const day = (n: number) => localDate('Europe/Moscow', new Date(Date.now() - n * 86_400_000));
    await post('/api/leaf/tear', {});
    const [row] = await t.db.select().from(dailyCards).where(eq(dailyCards.userId, USER));
    // Вчера и позавчера тоже отрывала, а четыре дня назад был одинокий листок.
    for (const n of [1, 2, 4]) {
      const [r] = await t.db
        .insert(readings)
        .values({
          userId: USER,
          kind: 'daily_card',
          source: 'free',
          status: 'done',
          input: { spread: 'daily_card', deck: 'majors', cards: [drawDaily(USER, day(n))] },
          output: { title: 'x', paragraphs: ['y'], advice: '', quote: 'z' },
        })
        .returning({ id: readings.id });
      await t.db.insert(dailyCards).values({ userId: USER, localDate: day(n), readingId: r!.id });
    }
    expect(row?.localDate).toBe(today);
    const leaf = LeafResponse.parse(await (await get('/api/leaf')).json());
    expect(leaf.streak).toBe(3);
    // Сегодняшний листок ещё висит: серия считается по вчерашний день и не обнуляется.
    await t.db.delete(dailyCards).where(eq(dailyCards.localDate, today));
    expect(LeafResponse.parse(await (await get('/api/leaf')).json()).streak).toBe(2);
  });
});

describe('подарок к первому листку', () => {
  const onboard = (app: ReturnType<typeof createApp>) =>
    app.request('/api/me/onboarding', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ display_name: 'Катя', birth_date: '1995-03-08' }),
    });

  it('после анкеты в запасе расклад на три карты, повторная анкета второй не даёт', async () => {
    const app = await newbieApp();
    const first = (await (await onboard(app)).json()) as { welcome_gift?: boolean };
    expect(first.welcome_gift).toBe(true);
    const second = (await (await onboard(app)).json()) as { welcome_gift?: boolean };
    expect(second.welcome_gift).toBeUndefined();
    expect(await getBalance(t.db, NEWBIE, 'tarot3')).toBe(1);
    const ledger = await t.db.select().from(creditLedger).where(eq(creditLedger.userId, NEWBIE));
    expect(ledger.map((l) => [l.reason, l.creditKind, l.delta])).toEqual([
      ['welcome', 'tarot3', 1],
    ]);
    expect(await eventsOf(NEWBIE, 'welcome_gift_granted')).toHaveLength(1);
  });

  it('параллельные анкеты дают один подарок', async () => {
    const app = await newbieApp();
    await Promise.all([onboard(app), onboard(app), onboard(app)]);
    expect(await getBalance(t.db, NEWBIE, 'tarot3')).toBe(1);
  });

  it('первый расклад из запаса пишет welcome_gift_used, второй уже нет', async () => {
    const app = await newbieApp();
    await onboard(app);
    await grantCredits('tarot3', 1, NEWBIE);
    const tarot = (key: string) =>
      app.request('/api/readings', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ kind: 'tarot3', idempotency_key: key }),
      });
    expect((await tarot('welcome-used-1')).status).toBe(201);
    expect(await eventsOf(NEWBIE, 'welcome_gift_used')).toHaveLength(1);
    expect((await tarot('welcome-used-2')).status).toBe(201);
    expect(await eventsOf(NEWBIE, 'welcome_gift_used')).toHaveLength(1);
    await services.runner.idle();
  });
});

describe('первая покупка и стартовый набор', () => {
  async function paid(userId: number, status: 'paid' | 'refunded' = 'paid') {
    const [o] = await t.db
      .insert(orders)
      .values({ userId, sku: 'tarot3', stars: 25, status })
      .returning({ id: orders.id });
    await t.db.insert(payments).values({
      orderId: o!.id,
      userId,
      telegramPaymentChargeId: `charge-${o!.id}`,
      stars: 25,
      status,
      raw: {},
    });
  }

  it('GET /me: first_purchase до первой покупки, после неё нет (и после возврата тоже)', async () => {
    const me = async () => (await (await get('/api/me')).json()) as { first_purchase: boolean };
    expect((await me()).first_purchase).toBe(true);
    await paid(USER, 'refunded');
    expect((await me()).first_purchase).toBe(false);
  });

  it('402 без покупок предлагает стартовый набор, после покупки пакет', async () => {
    const no = await post('/api/readings', { kind: 'tarot3', idempotency_key: 'starter-402-1' });
    expect(no.status).toBe(402);
    expect(await no.json()).toMatchObject({ sku: 'tarot3_start' });
    await paid(USER);
    const again = await post('/api/readings', { kind: 'tarot3', idempotency_key: 'starter-402-2' });
    expect(await again.json()).toMatchObject({ sku: 'tarot3_x5' });
  });
});

describe('повтор вопроса на те же три карты', () => {
  it('тот же вопрос за сутки: прежний расклад, кредит не списан; другой способ продаётся', async () => {
    await grantCredits('tarot3', 2);
    await grantCredits('tarot5', 1);
    const first = await post('/api/readings', {
      kind: 'tarot3',
      question_id: await insertQuestion(),
      idempotency_key: 'tarot-dedup-1',
    });
    expect(first.status).toBe(201);
    const id = (await readingOf(first)).id;
    await services.runner.idle();

    const again = await post('/api/readings', {
      kind: 'tarot3',
      question_id: await insertQuestion({ text: 'ВЕРНЁТСЯ ли Саша?!' }),
      idempotency_key: 'tarot-dedup-2',
    });
    expect(again.status).toBe(200);
    const body = (await again.json()) as { reading: { id: string }; duplicate?: boolean };
    expect(body).toMatchObject({ reading: { id }, duplicate: true });
    expect(await getBalance(t.db, USER, 'tarot3')).toBe(1);

    // Тот же вопрос другим способом это ступень выше, она продаётся.
    const deeper = await post('/api/readings', {
      kind: 'tarot5',
      question_id: await insertQuestion(),
      idempotency_key: 'tarot-dedup-3',
    });
    expect(deeper.status).toBe(201);
    expect(await getBalance(t.db, USER, 'tarot5')).toBe(0);

    // Через сутки тот же вопрос на три карты снова можно задать.
    await t.db
      .update(readings)
      .set({ createdAt: new Date(Date.now() - 25 * 3600_000) })
      .where(eq(readings.id, id));
    const later = await post('/api/readings', {
      kind: 'tarot3',
      question_id: await insertQuestion(),
      idempotency_key: 'tarot-dedup-4',
    });
    expect(later.status).toBe(201);
    expect(await getBalance(t.db, USER, 'tarot3')).toBe(0);
    await services.runner.idle();
  });
});

describe('лесенка «Как ответить»', () => {
  it('после сегодняшнего «да/нет» бесплатной ступени нет, платной одной карты не бывает', async () => {
    const ask = async () =>
      (
        (await (await post('/api/questions', { text: 'Вернётся ли Саша?' })).json()) as {
          options: { kind: string; sku: string | null; free: boolean; stars: number }[];
        }
      ).options;
    expect((await ask()).map((o) => o.kind)).toEqual(['yesno', 'tarot3', 'tarot5', 'horary']);
    await post('/api/readings', { kind: 'yesno', idempotency_key: 'ladder-yesno-1' });
    await services.runner.idle();
    const after = await ask();
    expect(after.map((o) => o.kind)).toEqual(['tarot3', 'tarot5', 'horary']);
    expect(after.every((o) => !o.free && o.sku !== null && o.stars > 0)).toBe(true);
  });
});

describe('заход и подарок подруги', () => {
  it('POST /auth не отдаёт gift_from тем, кто пришёл сам', async () => {
    const res = await post('/api/auth', {});
    expect(await res.json()).not.toHaveProperty('gift_from');
    const [u] = await t.db.select().from(users).where(eq(users.id, USER));
    expect(u).toMatchObject({ pushMode: 'daily', pushMissed: 0 });
  });
});
