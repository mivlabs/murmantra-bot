import { eq } from 'drizzle-orm';
import pino from 'pino';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app';
import { cities, users } from '../db/schema';
import { CitiesSeedTruncatedError, loadCitiesSeed, readCitiesSeed } from '../modules/cities/cities';
import type { CitySeedRow } from '../modules/cities/geonames';
import { upsertUser } from '../modules/users/users';
import { setupTestDb } from '../test/db';

vi.setConfig({ testTimeout: 120_000 });
const USER = 300;
const t = await setupTestDb();
afterAll(t.close);
const app = createApp({ db: t.db, logger: pino({ level: 'silent' }), auth: { devUserId: USER } });
let seed: CitySeedRow[];

beforeAll(async () => {
  seed = await readCitiesSeed();
});

beforeEach(async () => {
  await t.reset();
  await upsertUser(t.db, { id: USER, first_name: 'Маша' }, null);
});

type CitiesJson = { items: { id: number; name_ru: string; country: string; tz: string }[] };
const search = async (q: string) => {
  const res = await app.request(`/api/cities?q=${encodeURIComponent(q)}`);
  expect(res.status).toBe(200);
  return ((await res.json()) as CitiesJson).items;
};

describe('GET /api/cities', () => {
  it('«моск», «питер» (алиас), «алма» находят нужные города; топ-10 по населению', async () => {
    await loadCitiesSeed(t.db, seed);
    expect((await search('моск'))[0]?.name_ru).toBe('Москва');
    expect((await search('питер'))[0]?.name_ru).toBe('Санкт-Петербург');
    expect((await search('Питер'))[0]?.name_ru).toBe('Санкт-Петербург');
    expect((await search('алма'))[0]?.name_ru).toBe('Алматы');
    expect((await search('алма-ата'))[0]?.name_ru).toBe('Алматы');
    expect((await search('екб'))[0]?.name_ru).toBe('Екатеринбург');
    expect((await search('орел'))[0]?.name_ru).toBe('Орёл');
    // опечатка: триграммы
    expect((await search('новосибрск'))[0]?.name_ru).toBe('Новосибирск');
    const many = await search('а');
    expect(many).toHaveLength(10);
    // в ответе без координат
    expect(many[0]).not.toHaveProperty('lat');
    expect(await search('%_')).toEqual([]);
  });

  it('nearest: ближайший город в радиусе, дальше 200 км — null, без координат 400', async () => {
    await loadCitiesSeed(t.db, seed);
    const nearest = async (body: unknown) => {
      const res = await app.request('/api/cities/nearest', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      return {
        status: res.status,
        body: (await res.json()) as { city: { name_ru: string } | null },
      };
    };
    // Химки, рядом с Москвой
    expect((await nearest({ lat: 55.89, lon: 37.44 })).body.city?.name_ru).toBe('Москва');
    // Петергоф
    expect((await nearest({ lat: 59.88, lon: 29.91 })).body.city?.name_ru).toBe('Санкт-Петербург');
    // посреди Тихого океана
    expect((await nearest({ lat: 0, lon: -150 })).body.city).toBeNull();
    expect((await nearest({ lat: 95, lon: 0 })).status).toBe(400);
    expect((await nearest({ lat: 55 })).status).toBe(400);
    expect((await nearest({ lat: '55', lon: '37' })).status).toBe(400);
    // Старый GET с координатами в URL больше не работает.
    expect((await app.request('/api/cities/nearest?lat=55.89&lon=37.44')).status).toBe(404);
  });

  it('пустой запрос: 400', async () => {
    expect((await app.request('/api/cities?q=')).status).toBe(400);
    expect((await app.request('/api/cities')).status).toBe(400);
  });
});

describe('PATCH /api/me {city_id}', () => {
  it('таймзона берётся из города, если не задана явно', async () => {
    await loadCitiesSeed(t.db, seed);
    const nsk = seed.find((c) => c.name_ru === 'Новосибирск')!;
    const patch = (body: unknown) =>
      app.request('/api/me', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
    let res = await patch({ city_id: nsk.id });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ city_id: nsk.id, tz: 'Asia/Novosibirsk' });
    // GET /me отдаёт город для показа
    const me = (await (await app.request('/api/me')).json()) as { city: unknown };
    expect(me.city).toEqual({ id: nsk.id, name_ru: 'Новосибирск', admin1_ru: null, country: 'RU' });

    res = await patch({ city_id: nsk.id, tz: 'Europe/Moscow' });
    expect(await res.json()).toMatchObject({ city_id: nsk.id, tz: 'Europe/Moscow' });

    expect((await patch({ city_id: 1 })).status).toBe(400);
  });
});

describe('loadCitiesSeed', () => {
  const row = (id: number, name: string): CitySeedRow => ({
    id,
    name_ru: name,
    name_en: name,
    country: 'RU',
    lat: 55,
    lon: 37,
    tz: 'Europe/Moscow',
    population: 1000,
    aliases: [],
  });

  it('идемпотентно; устаревшие удаляет, пользователей переносит на тот же город', async () => {
    await loadCitiesSeed(t.db, [row(900000001, 'Москва'), row(900000002, 'Тверь')]);
    await t.db.update(users).set({ cityId: 900000001 }).where(eq(users.id, USER));
    // настоящий импорт GeoNames: другие id
    const res = await loadCitiesSeed(t.db, [row(524901, 'Москва'), row(480060, 'Тверь')]);
    expect(res).toEqual({ upserted: 2, remapped: 1, deleted: 2, kept: [] });
    const [u] = await t.db.select().from(users).where(eq(users.id, USER));
    expect(u?.cityId).toBe(524901);
    expect((await t.db.select().from(cities)).map((c) => c.id).sort()).toEqual([480060, 524901]);
    const again = await loadCitiesSeed(t.db, [row(524901, 'Москва'), row(480060, 'Тверь')]);
    expect(again).toEqual({ upserted: 2, remapped: 0, deleted: 0, kept: [] });
  });

  it('два тёзки в одной стране: пользователя не переносим, старый город остаётся', async () => {
    await loadCitiesSeed(t.db, [row(900000010, 'Кировск'), row(900000011, 'Тверь')]);
    await t.db.update(users).set({ cityId: 900000010 }).where(eq(users.id, USER));
    const res = await loadCitiesSeed(t.db, [
      row(546105, 'Кировск'),
      row(548602, 'Кировск'),
      row(480060, 'Тверь'),
    ]);
    expect(res).toEqual({ upserted: 3, remapped: 0, deleted: 1, kept: [900000010] });
    const [u] = await t.db.select().from(users).where(eq(users.id, USER));
    expect(u?.cityId).toBe(900000010);
  });

  it('усечённый сид (меньше половины таблицы): ошибка, ничего не удалено', async () => {
    const full = Array.from({ length: 10 }, (_, i) => row(900000100 + i, `Город ${i}`));
    await loadCitiesSeed(t.db, full);
    await expect(loadCitiesSeed(t.db, full.slice(0, 4))).rejects.toBeInstanceOf(
      CitiesSeedTruncatedError,
    );
    expect(await t.db.select().from(cities)).toHaveLength(10);
    // ровно половина проходит
    expect((await loadCitiesSeed(t.db, full.slice(0, 5))).deleted).toBe(5);
  });
});
