import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { cities, readings } from '../db/schema';
import { getBalance } from '../modules/credits/credits';
import {
  USER,
  t,
  post,
  get,
  readingOf,
  llm,
  services,
  grantCredits,
} from '../test/readings-harness';

const MOSCOW = 524901;
const BIRTH = { birth_date: '1985-06-12', birth_time: '10:40', city_id: MOSCOW };

beforeEach(async () => {
  await t.db.insert(cities).values({
    id: MOSCOW,
    nameRu: 'Москва',
    nameEn: 'Moscow',
    country: 'RU',
    lat: 55.7558,
    lon: 37.6173,
    tz: 'Europe/Moscow',
    population: 12_000_000,
    search: 'москва',
  });
});

const natal = (key: string, birth: unknown = BIRTH) =>
  post('/api/readings', { kind: 'natal_full', natal: birth, idempotency_key: key });

describe('POST /api/readings: натальная карта', () => {
  it('без кредита: 402 с SKU natal_full за 499', async () => {
    const res = await natal('natal-no-credit');
    expect(res.status).toBe(402);
    expect(await res.json()).toMatchObject({ sku: 'natal_full' });
    expect(await t.db.select().from(readings)).toHaveLength(0);
  });

  it('с кредитом: карту считает сервер, промпт без даты и города, кредит списан', async () => {
    await grantCredits('natal', 1);
    const res = await natal('natal-ok-1');
    expect(res.status).toBe(201);
    const r = await readingOf(res);
    expect(r).toMatchObject({ kind: 'natal_full', source: 'credit' });
    const chart = r.input.chart as { moment_utc: string; asc: number; points: unknown[] };
    // 10:40 в Москве летом 1985 = 06:40 UTC, как в бесплатном калькуляторе.
    expect(chart.moment_utc).toBe('1985-06-12T06:40:00.000Z');
    expect(chart.asc).toBeCloseTo(145.664475, 1);
    expect(chart.points).toHaveLength(11);
    await services.runner.idle();
    expect(await getBalance(t.db, USER, 'natal')).toBe(0);
    const done = await readingOf(await get(`/api/readings/${r.id}`));
    expect(done.status).toBe('done');
    const req = llm.requests.at(-1);
    expect(req?.user).toContain('Солнце: Близнецы');
    expect(req?.user).not.toContain('1985');
    expect(req?.user).not.toContain('Москва');
  });

  it('та же карта с новым ключом: тот же reading, второй кредит не списан', async () => {
    await grantCredits('natal', 2);
    const first = await readingOf(await natal('natal-same-1'));
    await services.runner.idle();
    const again = await natal('natal-same-2');
    expect(again.status).toBe(200);
    expect((await readingOf(again)).id).toBe(first.id);
    expect(await getBalance(t.db, USER, 'natal')).toBe(1);
  });

  it('другая карта (без времени) — новое толкование и новое списание', async () => {
    await grantCredits('natal', 2);
    const first = await readingOf(await natal('natal-diff-1'));
    const res = await natal('natal-diff-2', { ...BIRTH, birth_time: null });
    expect(res.status).toBe(201);
    const second = await readingOf(res);
    expect(second.id).not.toBe(first.id);
    expect((second.input.chart as { time_known: boolean }).time_known).toBe(false);
    await services.runner.idle();
    expect(await getBalance(t.db, USER, 'natal')).toBe(0);
  });

  it('упавшее толкование той же карты перезапускается со списанием', async () => {
    await grantCredits('natal', 2);
    const first = await readingOf(await natal('natal-retry-1'));
    await services.runner.idle();
    await t.db.update(readings).set({ status: 'failed' }).where(eq(readings.id, first.id));
    const res = await natal('natal-retry-2');
    expect(res.status).toBe(200);
    expect((await readingOf(res)).id).toBe(first.id);
    await services.runner.idle();
    expect(await getBalance(t.db, USER, 'natal')).toBe(0);
  });

  it('без данных рождения, с чужим городом и natal у другого вида: ошибки до списания', async () => {
    await grantCredits('natal', 1);
    const noBirth = await post('/api/readings', {
      kind: 'natal_full',
      idempotency_key: 'natal-x-1',
    });
    expect(noBirth.status).toBe(400);
    expect((await natal('natal-x-2', { ...BIRTH, city_id: 1 })).status).toBe(404);
    const wrongKind = await post('/api/readings', {
      kind: 'tarot3',
      natal: BIRTH,
      idempotency_key: 'natal-x-3',
    });
    expect(wrongKind.status).toBe(400);
    expect(await getBalance(t.db, USER, 'natal')).toBe(1);
  });
});
