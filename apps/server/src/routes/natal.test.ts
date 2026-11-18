import pino from 'pino';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { cities } from '../db/schema';
import { upsertUser } from '../modules/users/users';
import { setupTestDb } from '../test/db';

const USER = 310;
const MOSCOW = 524901;
const MURMANSK = 524305;
const t = await setupTestDb();
afterAll(t.close);
const app = createApp({ db: t.db, logger: pino({ level: 'silent' }), auth: { devUserId: USER } });

beforeEach(async () => {
  await t.reset();
  await upsertUser(t.db, { id: USER, first_name: 'Маша' }, null);
  await t.db.insert(cities).values([
    {
      id: MOSCOW,
      nameRu: 'Москва',
      nameEn: 'Moscow',
      country: 'RU',
      lat: 55.7558,
      lon: 37.6173,
      tz: 'Europe/Moscow',
      population: 12_000_000,
      search: 'москва',
    },
    {
      id: MURMANSK,
      nameRu: 'Мурманск',
      nameEn: 'Murmansk',
      country: 'RU',
      lat: 68.9585,
      lon: 33.0827,
      tz: 'Europe/Moscow',
      population: 270_000,
      search: 'мурманск',
    },
  ]);
});

const post = (body: unknown) =>
  app.request('/api/natal', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

type Json = {
  moment_utc: string;
  time_known: boolean;
  house_system: string | null;
  asc: number | null;
  cusps: number[] | null;
  points: { id: string; sign: string; house: number | null }[];
};

describe('POST /api/natal', () => {
  it('карта по дате, времени и городу: местное время с летним временем СССР, Плацид', async () => {
    // 12.06.1985 10:40 в Москве = 06:40 UTC (летнее время, UTC+4): эталон msk-1985-06.
    const res = await post({ birth_date: '1985-06-12', birth_time: '10:40', city_id: MOSCOW });
    expect(res.status).toBe(200);
    const j = (await res.json()) as Json;
    expect(j.moment_utc).toBe('1985-06-12T06:40:00.000Z');
    expect(j.time_known).toBe(true);
    expect(j.house_system).toBe('placidus');
    expect(j.asc).toBeCloseTo(145.664475, 1);
    expect(j.points).toHaveLength(11);
    expect(j.points.find((p) => p.id === 'sun')?.sign).toBe('gemini');
  });

  it('без времени: полдень, без домов', async () => {
    const res = await post({ birth_date: '1995-01-08', birth_time: null, city_id: MOSCOW });
    const j = (await res.json()) as Json;
    expect(j.time_known).toBe(false);
    expect(j.cusps).toBeNull();
    expect(j.points.every((p) => p.house === null)).toBe(true);
  });

  it('Мурманск: дома Порфирия', async () => {
    const res = await post({ birth_date: '1978-08-14', birth_time: '22:30', city_id: MURMANSK });
    expect(((await res.json()) as Json).house_system).toBe('porphyry');
  });

  it('неверные данные и чужой город', async () => {
    expect(
      (await post({ birth_date: '2001-02-31', birth_time: null, city_id: MOSCOW })).status,
    ).toBe(400);
    expect(
      (await post({ birth_date: '2001-02-01', birth_time: '25:00', city_id: MOSCOW })).status,
    ).toBe(400);
    expect((await post({ birth_date: '2001-02-01', birth_time: null, city_id: 1 })).status).toBe(
      404,
    );
  });
});
