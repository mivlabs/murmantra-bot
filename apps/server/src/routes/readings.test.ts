import { and, eq, sql } from 'drizzle-orm';
import { creditLedger, dailyCards, questions, readings, users } from '../db/schema';
import { LlmError } from '../llm/types';
import { getBalance } from '../modules/credits/credits';
import { upsertUser } from '../modules/users/users';
import { localDate } from '../modules/readings/time';
import { GatedLlm } from '../test/llm';
import { describe, expect, it } from 'vitest';
import {
  USER,
  t,
  post,
  get,
  readingOf,
  llm,
  services,
  grantCredits,
  readSse,
  sseEvents,
  type ReadingJson,
} from '../test/readings-harness';

describe('GET /api/daily', () => {
  it('клиентский POST /readings с ключом daily_<сегодня> не ломает карту дня', async () => {
    const today = localDate('Europe/Moscow', new Date());
    const res = await post('/api/readings', { kind: 'yesno', idempotency_key: `daily_${today}` });
    expect(res.status).toBe(201);
    const daily = await get('/api/daily');
    expect(daily.status).toBe(200);
    const body = (await daily.json()) as { local_date: string; reading: ReadingJson };
    expect(body.local_date).toBe(today);
    expect(body.reading.kind).toBe('daily_card');
    // ключ карты дня с двоеточием клиент занять не может
    const bad = await post('/api/readings', { kind: 'yesno', idempotency_key: `daily:${today}` });
    expect(bad.status).toBe(400);
    await services.runner.idle();
  });

  it('одна карта за локальные сутки даже при гонке', async () => {
    const [a, b, c] = await Promise.all([get('/api/daily'), get('/api/daily'), get('/api/daily')]);
    const ids = await Promise.all(
      [a, b, c].map(async (r) => ((await r.json()) as { reading: { id: string } }).reading.id),
    );
    expect(new Set(ids).size).toBe(1);
    expect(await t.db.select().from(dailyCards)).toHaveLength(1);
    expect(await t.db.select().from(readings).where(eq(readings.kind, 'daily_card'))).toHaveLength(
      1,
    );
    await services.runner.idle();
    const again = (await (await get('/api/daily')).json()) as {
      local_date: string;
      reading: ReadingJson;
    };
    expect(again.reading).toMatchObject({ id: ids[0], status: 'done', source: 'free' });
    expect(again.local_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect((again.reading.input.cards as unknown[]).length).toBe(1);
  });

  it('local_date в таймзоне пользователя', async () => {
    await t.db.update(users).set({ tz: 'Pacific/Kiritimati' }).where(eq(users.id, USER));
    const body = (await (await get('/api/daily')).json()) as { local_date: string };
    const expected = new Intl.DateTimeFormat('en-CA', { timeZone: 'Pacific/Kiritimati' }).format(
      new Date(),
    );
    expect(body.local_date).toBe(expected);
    await services.runner.idle();
  });
});

describe('GET /api/readings/:id/stream', () => {
  it('подключение к завершённому reading сразу отдаёт done', async () => {
    const id = (
      await readingOf(
        await post('/api/readings', { kind: 'yesno', idempotency_key: 'stream-done-1' }),
      )
    ).id;
    await services.runner.idle();
    const res = await get(`/api/readings/${id}/stream`);
    expect(res.headers.get('content-type')).toContain('text/event-stream');
    const evs = sseEvents(await readSse(res));
    expect(evs.map((e) => e.event)).toEqual(['cards', 'done']);
    expect((evs[1]?.data as { reading: ReadingJson }).reading.output?.title).toBe('Всё сложится');
  });

  it('подключение посреди генерации: накопленный текст, затем дельты и done', async () => {
    const gated = new GatedLlm('# Тест\nПервый ', 'абзац.\n## Совет\nДа.');
    llm.set(gated);
    await grantCredits('tarot3', 1);
    const id = (
      await readingOf(
        await post('/api/readings', { kind: 'tarot3', idempotency_key: 'stream-mid-1' }),
      )
    ).id;
    // ждём, пока runner отдаст первую часть в шину
    for (let i = 0; i < 100; i++) {
      const [row] = await t.db
        .select({ s: readings.status })
        .from(readings)
        .where(eq(readings.id, id));
      if (row?.s === 'generating') break;
      await new Promise((r) => setTimeout(r, 20));
    }
    await new Promise((r) => setTimeout(r, 50));
    const res = await get(`/api/readings/${id}/stream`);
    const textPromise = readSse(
      res,
      (s) => s.includes('event: done') || s.includes('event: error'),
    );
    await new Promise((r) => setTimeout(r, 300));
    gated.release();
    const evs = sseEvents(await textPromise);
    expect(evs[0]?.event).toBe('cards');
    const deltas = evs
      .filter((e) => e.event === 'delta')
      .map((e) => (e.data as { text: string }).text);
    expect(deltas[0]).toBe('# Тест\nПервый ');
    expect(deltas.join('')).toBe('# Тест\nПервый абзац.\n## Совет\nДа.');
    expect(evs.at(-1)?.event).toBe('done');
    await services.runner.idle();
  });

  it('упавший бесплатный reading: error без слов про кредит', async () => {
    const [r] = await t.db
      .insert(readings)
      .values({ userId: USER, kind: 'daily_card', source: 'free', status: 'failed', input: {} })
      .returning({ id: readings.id });
    const evs = sseEvents(await readSse(await get(`/api/readings/${r!.id}/stream`)));
    const err = evs.find((e) => e.event === 'error')?.data as { message: string };
    expect(err.message).not.toContain('кредит');
  });

  it('упавший reading отдаёт error', async () => {
    await grantCredits('tarot3', 1);
    llm.set({ error: new LlmError('down', 'api') });
    const id = (
      await readingOf(
        await post('/api/readings', { kind: 'tarot3', idempotency_key: 'stream-fail-1' }),
      )
    ).id;
    await services.runner.idle();
    const evs = sseEvents(await readSse(await get(`/api/readings/${id}/stream`)));
    expect(evs.map((e) => e.event)).toEqual(['cards', 'error']);
    expect((evs[1]?.data as { message: string }).message).toContain('кредит вернулся');
  });
});

describe('чтение и история', () => {
  it('чужой reading: 404, кривой id: 404', async () => {
    await upsertUser(t.db, { id: 200, first_name: 'Другая' }, null);
    const [other] = await t.db
      .insert(readings)
      .values({ userId: 200, kind: 'tarot3', source: 'credit', status: 'done', input: {} })
      .returning({ id: readings.id });
    expect((await get(`/api/readings/${other!.id}`)).status).toBe(404);
    expect((await get(`/api/readings/${other!.id}/stream`)).status).toBe(404);
    expect((await get('/api/readings/not-a-uuid')).status).toBe(404);
  });

  it('курсорная пагинация, фильтр по kind', async () => {
    const base = Date.UTC(2026, 10, 1);
    await t.db.insert(readings).values(
      Array.from({ length: 5 }, (_, i) => ({
        userId: USER,
        kind: i % 2 === 0 ? ('tarot3' as const) : ('yesno' as const),
        source: 'credit',
        status: 'done',
        input: { n: i },
        createdAt: new Date(base + i * 1000),
      })),
    );
    const p1 = (await (await get('/api/readings?limit=2')).json()) as {
      items: ReadingJson[];
      next_cursor: string | null;
    };
    expect(p1.items.map((r) => r.input.n)).toEqual([4, 3]);
    expect(p1.next_cursor).toBeTruthy();
    const p2 = (await (
      await get(`/api/readings?limit=2&cursor=${p1.next_cursor}`)
    ).json()) as typeof p1;
    expect(p2.items.map((r) => r.input.n)).toEqual([2, 1]);
    const p3 = (await (
      await get(`/api/readings?limit=2&cursor=${p2.next_cursor}`)
    ).json()) as typeof p1;
    expect(p3.items.map((r) => r.input.n)).toEqual([0]);
    expect(p3.next_cursor).toBeNull();
    const tarot = (await (await get('/api/readings?kind=tarot3')).json()) as typeof p1;
    expect(tarot.items.map((r) => r.input.n)).toEqual([4, 2, 0]);
    expect((await get('/api/readings?cursor=bad')).status).toBe(400);
  });

  it('уточнения по parent_id, история без уточнений, нормализованный вопрос', async () => {
    const [q] = await t.db
      .insert(questions)
      .values({
        userId: USER,
        text: 'ИСХОДНЫЙ текст вопроса',
        normalized: 'он напишет мне',
        classification: {},
      })
      .returning({ id: questions.id });
    const base = Date.UTC(2026, 10, 2);
    const [a, b] = await t.db
      .insert(readings)
      .values([
        {
          userId: USER,
          kind: 'tarot3',
          source: 'credit',
          status: 'done',
          input: {},
          questionId: q!.id,
          createdAt: new Date(base),
        },
        {
          userId: USER,
          kind: 'tarot3',
          source: 'credit',
          status: 'done',
          input: {},
          createdAt: new Date(base + 1000),
        },
      ])
      .returning({ id: readings.id });
    await t.db.insert(readings).values([
      {
        userId: USER,
        kind: 'followup',
        source: 'credit',
        status: 'done',
        input: { n: 1 },
        parentId: a!.id,
        createdAt: new Date(base + 2000),
      },
      {
        userId: USER,
        kind: 'followup',
        source: 'credit',
        status: 'done',
        input: { n: 2 },
        parentId: b!.id,
        createdAt: new Date(base + 3000),
      },
    ]);
    type Page = { items: ReadingJson[] };
    const fu = (await (await get(`/api/readings?parent_id=${a!.id}`)).json()) as Page;
    expect(fu.items.map((r) => r.input.n)).toEqual([1]);
    const hist = (await (await get('/api/readings?exclude_kind=followup')).json()) as Page;
    expect(hist.items.map((r) => r.kind)).toEqual(['tarot3', 'tarot3']);
    expect(hist.items.map((r) => r.question)).toEqual([null, 'он напишет мне']);
    const one = (await (await get(`/api/readings/${a!.id}`)).json()) as { reading: ReadingJson };
    expect(one.reading.question).toBe('он напишет мне');
    expect(JSON.stringify(one)).not.toContain('ИСХОДНЫЙ');
    expect((await get('/api/readings?parent_id=nope')).status).toBe(400);
  });

  it('не прошедшей онбординг расклады недоступны', async () => {
    await t.db.update(users).set({ onboardedAt: null }).where(eq(users.id, USER));
    expect((await get('/api/daily')).status).toBe(403);
    expect(
      (await post('/api/readings', { kind: 'tarot3', idempotency_key: 'not-onb-1' })).status,
    ).toBe(403);
  });
});

describe('GET /api/me', () => {
  it('балансы и флаги бесплатных лимитов', async () => {
    await grantCredits('tarot3', 2);
    let me = (await (await get('/api/me')).json()) as {
      balances: Record<string, number>;
      limits: Record<string, unknown>;
    };
    expect(me.balances).toEqual({ tarot3: 2 });
    expect(me.limits).toEqual({
      daily_card: true,
      yesno_free: true,
      matrix_portrait: true,
      free_generations_left: 5,
    });
    await get('/api/daily');
    await post('/api/readings', { kind: 'yesno', idempotency_key: 'me-yesno-1' });
    await services.runner.idle();
    me = (await (await get('/api/me')).json()) as typeof me;
    expect(me.limits).toEqual({
      daily_card: false,
      yesno_free: false,
      matrix_portrait: true,
      // Карта дня печатается без LLM и предохранитель не тратит.
      free_generations_left: 4,
    });
  });
});

describe('ledger', () => {
  it('баланс считается только из ledger', async () => {
    await grantCredits('horary', 3);
    await t.db
      .insert(creditLedger)
      .values({ userId: USER, creditKind: 'horary', delta: -1, reason: 'consume' });
    const [row] = await t.db
      .select({ s: sql<string>`sum(${creditLedger.delta})` })
      .from(creditLedger)
      .where(and(eq(creditLedger.userId, USER), eq(creditLedger.creditKind, 'horary')));
    expect(Number(row?.s)).toBe(2);
    expect(await getBalance(t.db, USER, 'horary')).toBe(2);
  });
});
