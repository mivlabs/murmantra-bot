import { createHmac } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { Hono } from 'hono';
import pino from 'pino';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { authMiddleware, requireOnboarded } from '../auth/middleware';
import { cities, users } from '../db/schema';
import { onError } from '../errors';
import { requestMiddleware } from '../middleware/request';
import { maxBirthDate, upsertUser } from '../modules/users/users';
import { setupTestDb } from '../test/db';
import type { AppEnv } from '../types';

const TOKEN = '123456:TEST-TOKEN';
const logger = pino({ level: 'silent' });
const t = await setupTestDb();
beforeEach(t.reset);
afterAll(t.close);

const app = createApp({ db: t.db, logger, auth: { botToken: TOKEN } });

function initData(
  over: { id?: number; first_name?: string; start_param?: string; auth_date?: number } = {},
  token = TOKEN,
) {
  const fields: Record<string, string> = {
    auth_date: String(over.auth_date ?? Math.floor(Date.now() / 1000)),
    user: JSON.stringify({
      id: over.id ?? 100,
      first_name: over.first_name ?? 'Маша',
      username: 'm',
    }),
  };
  if (over.start_param) fields.start_param = over.start_param;
  const check = Object.entries(fields)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(token).digest();
  const hash = createHmac('sha256', secret).update(check).digest('hex');
  return new URLSearchParams({ ...fields, hash }).toString();
}

const tma = (raw: string) => ({ authorization: `tma ${raw}` });
const json = { 'content-type': 'application/json' };

async function errCode(res: Response) {
  return ((await res.json()) as { error: { code: string } }).error.code;
}

describe('POST /api/auth', () => {
  it('создаёт пользователя и отдаёт me', async () => {
    const res = await app.request('/api/auth', { method: 'POST', headers: tma(initData()) });
    expect(res.status).toBe(200);
    const me = (await res.json()) as { id: number; ref_code: string; onboarded: boolean };
    expect(me.id).toBe(100);
    expect(me.ref_code).toMatch(/^[A-HJKMNP-TV-Z2-9]{8}$/);
    expect(me.onboarded).toBe(false);
  });

  it('401 без заголовка, с подделкой, чужим токеном и просроченным auth_date', async () => {
    const post = (headers: Record<string, string>) =>
      app.request('/api/auth', { method: 'POST', headers });
    const noHeader = await post({});
    expect(noHeader.status).toBe(401);
    expect(await errCode(noHeader)).toBe('unauthorized');
    expect((await post(tma(initData({}, 'other:token')))).status).toBe(401);
    expect((await post(tma(initData().replace('%D0%9C', '%D0%A7')))).status).toBe(401);
    const old = initData({ auth_date: Math.floor(Date.now() / 1000) - 25 * 3600 });
    expect((await post(tma(old))).status).toBe(401);
    expect((await post({ authorization: `Bearer ${initData()}` })).status).toBe(401);
  });

  it('повторный вход не плодит дубль, обновляет имя, не трогает start_param', async () => {
    const first = initData({ start_param: 'ref_AAAA2222' });
    await app.request('/api/auth', { method: 'POST', headers: tma(first) });
    const second = initData({ first_name: 'Мария', start_param: 'ref_BBBB3333' });
    const res = await app.request('/api/auth', { method: 'POST', headers: tma(second) });
    expect(res.status).toBe(200);
    const rows = await t.db.select().from(users);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ firstName: 'Мария', startParam: 'ref_AAAA2222' });
  });

  it('503 без BOT_TOKEN', async () => {
    const noToken = createApp({ db: t.db, logger });
    const res = await noToken.request('/api/auth', { method: 'POST', headers: tma(initData()) });
    expect(res.status).toBe(503);
  });
});

describe('upsertUser', () => {
  it('ретраит при коллизии ref_code', async () => {
    await upsertUser(t.db, { id: 1, first_name: 'A' }, null, () => 'AAAAAAAA');
    const codes = ['AAAAAAAA', 'BBBBBBBB'];
    const u = await upsertUser(
      t.db,
      { id: 2, first_name: 'B' },
      null,
      () => codes.shift() ?? 'CCCCCCCC',
    );
    expect(u.refCode).toBe('BBBBBBBB');
  });
});

describe('GET /api/me', () => {
  it('401 без авторизации, 200 с ней', async () => {
    expect((await app.request('/api/me')).status).toBe(401);
    const res = await app.request('/api/me', { headers: tma(initData()) });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ id: 100, first_name: 'Маша' });
  });
});

describe('POST /api/me/onboarding', () => {
  const post = (body: unknown) =>
    app.request('/api/me/onboarding', {
      method: 'POST',
      headers: { ...json, ...tma(initData()) },
      body: JSON.stringify(body),
    });

  it('сохраняет имя и дату, ставит onboarded', async () => {
    const res = await post({ display_name: ' Маша ', birth_date: '1990-05-17' });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      display_name: 'Маша',
      birth_date: '1990-05-17',
      onboarded: true,
    });
  });

  it('род обращения: по умолчанию без рода, выбор сохраняется, чужое значение 400', async () => {
    const plain = await post({ display_name: 'Маша', birth_date: '1990-05-17' });
    expect(await plain.json()).toMatchObject({ address: 'neutral' });
    const chosen = await post({ display_name: 'Маша', birth_date: '1990-05-17', address: 'f' });
    expect(await chosen.json()).toMatchObject({ address: 'f' });
    // Повторная подпись без поля выбор не сбрасывает.
    const again = await post({ display_name: 'Маша', birth_date: '1990-05-17' });
    expect(await again.json()).toMatchObject({ address: 'f' });
    expect(
      (await post({ display_name: 'Маша', birth_date: '1990-05-17', address: 'x' })).status,
    ).toBe(400);
  });

  it('400 с понятным сообщением на невалидные данные', async () => {
    const future = new Date().toISOString().slice(0, 10);
    const cases: unknown[] = [
      { display_name: 'Маша', birth_date: future },
      { display_name: 'Маша', birth_date: '1929-12-31' },
      { display_name: 'Маша', birth_date: '1991-02-30' },
      { display_name: 'Маша', birth_date: '17.05.1990' },
      { display_name: '', birth_date: '1990-05-17' },
      { display_name: 'я'.repeat(41), birth_date: '1990-05-17' },
    ];
    for (const body of cases) {
      const res = await post(body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      const err = (await res.json()) as { error: { code: string; message: string } };
      expect(err.error.code).toBe('validation_error');
      expect(err.error.message.length).toBeGreaterThan(5);
    }
  });

  it('граница: ровно 10 лет назад проходит, на день позже нет', async () => {
    const max = maxBirthDate(new Date());
    expect((await post({ display_name: 'Маша', birth_date: max })).status).toBe(200);
    const [y, m, d] = max.split('-').map(Number) as [number, number, number];
    const next = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
    expect((await post({ display_name: 'Маша', birth_date: next })).status).toBe(400);
  });

  it('невалидный JSON даёт 400', async () => {
    const res = await app.request('/api/me/onboarding', {
      method: 'POST',
      headers: { ...json, ...tma(initData()) },
      body: '{',
    });
    expect(res.status).toBe(400);
  });
});

describe('PATCH /api/me', () => {
  const patch = (body: unknown) =>
    app.request('/api/me', {
      method: 'PATCH',
      headers: { ...json, ...tma(initData()) },
      body: JSON.stringify(body),
    });

  it('обновляет push-настройки и tz', async () => {
    const res = await patch({ push_enabled: false, push_hour: 8, tz: 'Asia/Yekaterinburg' });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      push_enabled: false,
      push_hour: 8,
      tz: 'Asia/Yekaterinburg',
    });
  });

  it('меняет род обращения', async () => {
    const res = await patch({ address: 'm' });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ address: 'm' });
    const bad = await patch({ address: 'она' });
    expect(bad.status).toBe(400);
    const err = (await bad.json()) as { error: { message: string } };
    expect(err.error.message).toMatch(/в каком роде/);
  });

  it('400 на час вне 8–12, чужой tz и лишние поля', async () => {
    // Раньше восьми утра листок не приходит.
    expect((await patch({ push_hour: 7 })).status).toBe(400);
    expect((await patch({ push_hour: 13 })).status).toBe(400);
    expect((await patch({ tz: 'Mars/Olympus' })).status).toBe(400);
    expect((await patch({ is_admin: true })).status).toBe(400);
  });

  it('city_id: существующий принимается, несуществующий даёт 400', async () => {
    await t.db.insert(cities).values({
      id: 524901,
      nameRu: 'Москва',
      nameEn: 'Moscow',
      country: 'RU',
      lat: 55.75,
      lon: 37.62,
      tz: 'Europe/Moscow',
      population: 10000000,
    });
    const ok = await patch({ city_id: 524901 });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({ city_id: 524901 });
    expect((await patch({ city_id: 1 })).status).toBe(400);
  });
});

describe('requireOnboarded и dev-режим', () => {
  it('requireOnboarded даёт 403 not_onboarded, потом пропускает', async () => {
    const guarded = new Hono<AppEnv>();
    guarded.use('*', requestMiddleware(logger));
    guarded.onError(onError);
    guarded.use('*', authMiddleware(t.db, { botToken: TOKEN }), requireOnboarded);
    guarded.get('/x', (c) => c.json({ ok: true }));

    const denied = await guarded.request('/x', { headers: tma(initData()) });
    expect(denied.status).toBe(403);
    expect(await errCode(denied)).toBe('not_onboarded');

    await t.db.update(users).set({ onboardedAt: new Date() }).where(eq(users.id, 100));
    expect((await guarded.request('/x', { headers: tma(initData()) })).status).toBe(200);
  });

  it('dev-режим подставляет пользователя без заголовка', async () => {
    const dev = createApp({ db: t.db, logger, auth: { devUserId: 777 } });
    const res = await dev.request('/api/me');
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ id: 777 });
  });
});
