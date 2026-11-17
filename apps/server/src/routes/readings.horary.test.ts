import { buildChart, judge, seededRng } from '@ezokot/core';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { cities, creditLedger, events, questions, readings, users } from '../db/schema';
import { getBalance } from '../modules/credits/credits';
import { createServices } from '../services';
import { READING_TEXT } from '../test/llm';
import {
  USER,
  t,
  post,
  get,
  readingOf,
  llm,
  logger,
  notify,
  services,
  useServices,
  grantCredits,
  insertQuestion,
  readSse,
  sseEvents,
} from '../test/readings-harness';

const MOSCOW = { id: 524901, nameRu: 'Москва', nameEn: 'Moscow', lat: 55.7522, lon: 37.6156 };
const MURMANSK = { id: 524305, nameRu: 'Мурманск', nameEn: 'Murmansk', lat: 68.9792, lon: 33.0925 };
// Моменты подобраны сканированием (Москва, вопрос 7 дома): см. modules/readings/horary.test.ts.
const AT_NO = new Date('2026-11-10T11:34:00Z');
const AT_NOT_RADICAL = new Date('2026-11-10T09:00:00Z');
/** Карта радикальна, но свидетельств в одну сторону нет: вердикт движка `unclear`. */
const AT_UNCLEAR = new Date('2026-11-10T10:44:00Z');

async function setup(opts: { city?: typeof MOSCOW | null; at?: Date } = {}) {
  let now = opts.at ?? AT_NO;
  useServices(
    createServices({ db: t.db, logger, llm, notify, rng: seededRng(42), now: () => now }),
  );
  for (const c of [MOSCOW, MURMANSK]) {
    await t.db.insert(cities).values({
      ...c,
      country: 'RU',
      tz: 'Europe/Moscow',
      population: 1000,
      search: c.nameRu.toLowerCase(),
    });
  }
  const city = opts.city === undefined ? MOSCOW : opts.city;
  if (city) await t.db.update(users).set({ cityId: city.id }).where(eq(users.id, USER));
  return { setNow: (d: Date) => (now = d) };
}

const horary = (question_id: string, key: string) =>
  post('/api/readings', { kind: 'horary', question_id, idempotency_key: key });

describe('POST /api/readings: хорар', () => {
  it('в вариантах вопроса есть хорар с ценой', async () => {
    const res = await post('/api/questions', { text: 'Вернётся ли ко мне Саша?' });
    const body = (await res.json()) as { options: { kind: string; sku: string; stars: number }[] };
    expect(body.options.find((o) => o.kind === 'horary')).toMatchObject({
      sku: 'horary1',
      stars: 75,
    });
  });

  it('без города: 409 city_required, кредит не тронут', async () => {
    await setup({ city: null });
    await grantCredits('horary', 1);
    const res = await horary(await insertQuestion(), 'horary-no-city');
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe('city_required');
    expect(await getBalance(t.db, USER, 'horary')).toBe(1);
    expect(await t.db.select().from(readings)).toHaveLength(0);
  });

  it('без вопроса: 400', async () => {
    await setup();
    const res = await post('/api/readings', { kind: 'horary', idempotency_key: 'horary-no-q' });
    expect(res.status).toBe(400);
  });

  it('без кредита: 402, талон предлагает пакет horary3', async () => {
    await setup();
    const res = await horary(await insertQuestion(), 'horary-no-credit');
    expect(res.status).toBe(402);
    expect(await res.json()).toMatchObject({ sku: 'horary3' });
  });

  it('вердикт из движка, а не из текста LLM; карта в input, колесо в SSE', async () => {
    await setup();
    await grantCredits('horary', 1);
    // Фейковый текст звучит как «да», движок на этот момент говорит «нет».
    llm.set({ text: READING_TEXT.replace('# Всё сложится', '# Да, точно вернётся') });
    const res = await horary(await insertQuestion(), 'horary-ok-1');
    expect(res.status).toBe(201);
    const created = await readingOf(res);
    expect(created).toMatchObject({ kind: 'horary', source: 'credit', status: 'pending' });
    expect(await getBalance(t.db, USER, 'horary')).toBe(0);

    const expected = judge({
      chart: buildChart({ dateUtc: AT_NO, lat: MOSCOW.lat, lon: MOSCOW.lon }),
      quesitedHouse: 7,
    });
    expect(expected.verdict).toBe('no');
    const input = created.input as {
      moment_utc: string;
      city: unknown;
      judgement: { verdict: string; testimonies: unknown[] };
      chart: { asc: number };
    };
    expect(input.moment_utc).toBe(AT_NO.toISOString());
    expect(input.city).toEqual({ id: MOSCOW.id, name_ru: 'Москва' });
    expect(input.judgement.verdict).toBe(expected.verdict);
    expect(input.judgement.testimonies).toHaveLength(expected.testimonies.length);
    const [row] = await t.db.select().from(readings).where(eq(readings.id, created.id));
    expect(row?.createdAt.toISOString()).toBe(AT_NO.toISOString());

    await services.runner.idle();
    const done = await readingOf(await get(`/api/readings/${created.id}`));
    expect(done.status).toBe('done');
    expect(done.output).toMatchObject({
      title: 'Скорее нет',
      verdict: 'no',
      verdict_label: 'Скорее нет',
    });
    expect(JSON.stringify(done.output)).not.toContain('Да, точно вернётся');
    expect(done.output).not.toHaveProperty('timing');
    // готовый reading несёт колесо (для экрана без стрима), город без координат
    const wheel = (done.input as { wheel?: Record<string, unknown> }).wheel;
    expect(wheel).toMatchObject({
      city: { id: MOSCOW.id, name_ru: 'Москва' },
      verdict: 'no',
      radical: true,
      significators: { quesited_house: 7 },
    });
    expect((wheel?.planets as unknown[]).length).toBe(7);
    expect(JSON.stringify(done.input)).not.toContain(String(MOSCOW.lat));

    // в промпт ушли вердикт движка и нормализованный вопрос, без исходного текста и карты
    const req = llm.requests.at(-1)!;
    expect(req.model).toBe('claude-sonnet-5-5');
    expect(req.user).toContain('Вердикт движка (не менять): нет');
    expect(req.user).toContain('Вернётся ли бывший партнёр?');
    expect(req.user).toContain('бывший партнёр (7 дом)');
    expect(req.user).not.toContain('Саша');
    expect(req.user).not.toContain(String(input.chart.asc));

    const evs = sseEvents(await readSse(await get(`/api/readings/${created.id}/stream`)));
    expect(evs.map((e) => e.event)).toEqual(['chart', 'done']);
    expect(evs[0]?.data).toMatchObject({
      moment_utc: AT_NO.toISOString(),
      city: { id: MOSCOW.id, name_ru: 'Москва' },
      verdict: 'no',
      radical: true,
    });
  });

  it('тот же вопрос за сутки: тот же reading, кредит не тратится; через сутки новый', async () => {
    const clock = await setup();
    await grantCredits('horary', 3);
    const first = await horary(await insertQuestion(), 'horary-dedup-1');
    expect(first.status).toBe(201);
    const id = (await readingOf(first)).id;
    await services.runner.idle();
    expect(await getBalance(t.db, USER, 'horary')).toBe(2);

    // новый вопрос с тем же normalized, другой ключ, через 5 часов
    clock.setNow(new Date(AT_NO.getTime() + 5 * 3600_000));
    const again = await horary(
      await insertQuestion({ text: 'Саша вернётся ко мне?' }),
      'horary-dedup-2',
    );
    expect(again.status).toBe(200);
    const againBody = (await again.json()) as { reading: { id: string }; duplicate?: boolean };
    expect(againBody.reading.id).toBe(id);
    expect(againBody.duplicate).toBe(true);
    expect(await getBalance(t.db, USER, 'horary')).toBe(2);

    clock.setNow(new Date(AT_NO.getTime() + 25 * 3600_000));
    const later = await horary(await insertQuestion(), 'horary-dedup-3');
    expect(later.status).toBe(201);
    const laterBody = (await later.json()) as { reading: { id: string }; duplicate?: boolean };
    expect(laterBody.reading.id).not.toBe(id);
    expect(laterBody).not.toHaveProperty('duplicate');
    await services.runner.idle();
    expect(await getBalance(t.db, USER, 'horary')).toBe(1);
  });

  it('отличие только в регистре и пунктуации: дубль, кредит не списан', async () => {
    await setup();
    await grantCredits('horary', 3);
    const first = await horary(await insertQuestion(), 'horary-canon-1');
    const id = (await readingOf(first)).id;
    await services.runner.idle();
    expect(await getBalance(t.db, USER, 'horary')).toBe(2);

    // normalized отличается регистром и пунктуацией, текст другой
    const q2 = await insertQuestion({ text: 'Саша, ты вернёшься?' });
    await t.db
      .update(questions)
      .set({ normalized: '  вернется ЛИ «бывший партнер»?!' })
      .where(eq(questions.id, q2));
    const again = await horary(q2, 'horary-canon-2');
    expect(again.status).toBe(200);
    expect((await readingOf(again)).id).toBe(id);

    // normalized другой (классификатор нестабилен), исходный текст тот же с точностью до знаков
    const q3 = await insertQuestion({ text: 'вернется ли саша' });
    await t.db
      .update(questions)
      .set({ normalized: 'Вернётся ли ко мне Саша?' })
      .where(eq(questions.id, q3));
    const third = await horary(q3, 'horary-canon-3');
    expect(third.status).toBe(200);
    expect((await readingOf(third)).id).toBe(id);
    expect(await getBalance(t.db, USER, 'horary')).toBe(2);
  });

  it('нерадикальное «пока рано» не дедупится: позже можно спросить снова', async () => {
    const clock = await setup({ at: AT_NOT_RADICAL });
    await grantCredits('horary', 1);
    const early = await readingOf(await horary(await insertQuestion(), 'horary-early-dedup-1'));
    expect(early.output).toMatchObject({ verdict: 'unclear' });
    clock.setNow(AT_NO);
    const res = await horary(await insertQuestion(), 'horary-early-dedup-2');
    expect(res.status).toBe(201);
    expect((await readingOf(res)).id).not.toBe(early.id);
    await services.runner.idle();
    expect(await getBalance(t.db, USER, 'horary')).toBe(0);
  });

  it('гонка: 5 параллельных POST с разными ключами на один вопрос: 1 reading, 1 кредит', async () => {
    await setup();
    await grantCredits('horary', 5);
    const qid = await insertQuestion();
    const res = await Promise.all(
      Array.from({ length: 5 }, (_, i) => horary(qid, `horary-race-${i}`)),
    );
    expect(res.map((r) => r.status).sort()).toEqual([200, 200, 200, 200, 201]);
    const ids = new Set(await Promise.all(res.map(async (r) => (await readingOf(r)).id)));
    expect(ids.size).toBe(1);
    await services.runner.idle();
    expect(await t.db.select().from(readings)).toHaveLength(1);
    expect(await getBalance(t.db, USER, 'horary')).toBe(4);
  });

  it('гонка: 3 параллельных POST с одним ключом: 1 кредит', async () => {
    await setup();
    await grantCredits('horary', 3);
    const qid = await insertQuestion();
    const res = await Promise.all(Array.from({ length: 3 }, () => horary(qid, 'horary-race-same')));
    expect(res.map((r) => r.status).sort()).toEqual([200, 200, 201]);
    const ids = new Set(await Promise.all(res.map(async (r) => (await readingOf(r)).id)));
    expect(ids.size).toBe(1);
    await services.runner.idle();
    expect(await t.db.select().from(readings)).toHaveLength(1);
    expect(await getBalance(t.db, USER, 'horary')).toBe(2);
  });

  it('другой вопрос за сутки не дедупится', async () => {
    await setup();
    await grantCredits('horary', 2);
    await horary(await insertQuestion(), 'horary-other-1');
    const qid = await insertQuestion({ text: 'Возьмут ли меня на работу?' });
    await t.db
      .update(questions)
      .set({ normalized: 'Получу ли я эту работу?' })
      .where(eq(questions.id, qid));
    const res = await horary(qid, 'horary-other-2');
    expect(res.status).toBe(201);
    await services.runner.idle();
    expect(await getBalance(t.db, USER, 'horary')).toBe(0);
  });

  it('нерадикальная карта: «пока рано» без LLM и без списания', async () => {
    await setup({ at: AT_NOT_RADICAL });
    await grantCredits('horary', 1);
    const before = llm.requests.length;
    const res = await horary(await insertQuestion(), 'horary-early-1');
    expect(res.status).toBe(201);
    const r = await readingOf(res);
    expect(r).toMatchObject({ status: 'done', source: 'free' });
    expect(r.output).toMatchObject({ title: 'Пока рано спрашивать', verdict: 'unclear' });
    expect(await getBalance(t.db, USER, 'horary')).toBe(1);
    expect(llm.requests.length).toBe(before);
    const ev = await t.db.select().from(events).where(eq(events.name, 'reading_created'));
    expect(ev.at(-1)?.props).toMatchObject({ kind: 'horary', outcome: 'not_radical' });
    // бесплатный лимит генераций на сегодня не тронут
    const me = (await (await get('/api/me')).json()) as {
      limits: { free_generations_left: number };
    };
    expect(me.limits.free_generations_left).toBe(5);
  });

  it('«небо молчит»: объяснение приходит, расклад возвращается в запас', async () => {
    await setup({ at: AT_UNCLEAR });
    await grantCredits('horary', 1);
    const res = await horary(await insertQuestion(), 'horary-unclear-1');
    expect(res.status).toBe(201);
    const created = await readingOf(res);
    expect(created).toMatchObject({ kind: 'horary', source: 'credit', status: 'pending' });
    // Вопрос куплен и тут же возвращён: баланс прежний ещё до ответа.
    expect(await getBalance(t.db, USER, 'horary')).toBe(1);
    await services.runner.idle();
    const done = await readingOf(await get(`/api/readings/${created.id}`));
    expect(done.status).toBe('done');
    expect(done.output).toMatchObject({ verdict: 'unclear', refunded: true });
    expect(done.output?.paragraphs.length).toBeGreaterThan(0);
    const ledger = await t.db
      .select()
      .from(creditLedger)
      .where(eq(creditLedger.readingId, created.id));
    expect(ledger.map((l) => [l.reason, l.delta]).sort()).toEqual([
      ['consume', -1],
      ['refund_unclear', 1],
    ]);
    expect(
      await t.db.select().from(events).where(eq(events.name, 'horary_unclear_refund')),
    ).toHaveLength(1);
    // Тот же вопрос за сутки не уходит на новый круг бесплатных ответов.
    const again = await horary(await insertQuestion(), 'horary-unclear-2');
    expect(again.status).toBe(200);
    expect(((await again.json()) as { duplicate?: boolean }).duplicate).toBe(true);
  });

  it('«небо молчит» и упавшая генерация: возврат один, а не два', async () => {
    await setup({ at: AT_UNCLEAR });
    await grantCredits('horary', 1);
    llm.set({ text: READING_TEXT, failAfterChunks: 1 });
    const res = await horary(await insertQuestion(), 'horary-unclear-fail');
    const id = (await readingOf(res)).id;
    await services.runner.idle();
    expect((await readingOf(await get(`/api/readings/${id}`))).status).toBe('failed');
    expect(await getBalance(t.db, USER, 'horary')).toBe(1);
  });

  it('без кредита «небо молчит» не открывается: сначала 402', async () => {
    await setup({ at: AT_UNCLEAR });
    const res = await horary(await insertQuestion(), 'horary-unclear-nocredit');
    expect(res.status).toBe(402);
    expect(await t.db.select().from(readings)).toHaveLength(0);
  });

  it('за полярным кругом: failed с понятным текстом, кредит не списан', async () => {
    await setup({ city: MURMANSK });
    await grantCredits('horary', 1);
    const res = await horary(await insertQuestion(), 'horary-north-1');
    expect(res.status).toBe(201);
    const r = await readingOf(res);
    expect(r.status).toBe('failed');
    expect(r.input).toMatchObject({ failure: { code: 'unsupported_latitude' } });
    expect(r.input.city).toEqual({ id: MURMANSK.id, name_ru: 'Мурманск' });
    expect(await getBalance(t.db, USER, 'horary')).toBe(1);
    const evs = sseEvents(await readSse(await get(`/api/readings/${r.id}/stream`)));
    expect(evs.map((e) => e.event)).toEqual(['input', 'error']);
    expect((evs[0]?.data as { city: unknown }).city).toEqual({
      id: MURMANSK.id,
      name_ru: 'Мурманск',
    });
    expect(evs[1]?.data).toMatchObject({ code: 'unsupported_latitude' });
    expect((evs[1]?.data as { message: string }).message).toContain('полярным кругом');
    // упавший не дедупится: после смены города вопрос можно задать снова
    await t.db.update(users).set({ cityId: MOSCOW.id }).where(eq(users.id, USER));
    const next = await horary(await insertQuestion(), 'horary-north-2');
    expect(next.status).toBe(201);
    expect((await readingOf(next)).status).toBe('pending');
    await services.runner.idle();
  });

  it('упавшая генерация хорара возвращает кредит', async () => {
    await setup();
    await grantCredits('horary', 1);
    llm.set({ text: READING_TEXT, failAfterChunks: 1 });
    const id = (await readingOf(await horary(await insertQuestion(), 'horary-fail-1'))).id;
    await services.runner.idle();
    expect((await readingOf(await get(`/api/readings/${id}`))).status).toBe('failed');
    expect(await getBalance(t.db, USER, 'horary')).toBe(1);
    expect(notify).toHaveBeenCalledTimes(1);
  });
});
