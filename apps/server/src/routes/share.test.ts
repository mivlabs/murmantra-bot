import { eq } from 'drizzle-orm';
import pino from 'pino';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app';
import { compatPairs, readings } from '../db/schema';
import { deleteAccount } from '../modules/account/account';
import type { ShareApi } from '../modules/notify/messenger';
import type { ShareCardModel } from '../modules/share/model';
import { SOURCES } from '../modules/share/test-support';
import { memoryStorage } from '../modules/storage/storage';
import { completeOnboarding, upsertUser } from '../modules/users/users';
import { createServices } from '../services';
import { setupTestDb } from '../test/db';
import { signInitData, TEST_BOT_TOKEN } from '../test/initData';

const logger = pino({ level: 'silent' });
vi.setConfig({ testTimeout: 120_000 });
const t = await setupTestDb();
afterAll(t.close);

const A = 100;
const B = 200;
const C = 300;
const LINK = 'https://t.me/ezokot_bot/app';
// Маленький «PNG»: рендер подменён, настоящий проверяют снапшоты в modules/share.
const FAKE_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);

let storage: ReturnType<typeof memoryStorage>;
const mocked = vi.hoisted(() => ({ rendered: [] as unknown[] }));
let rendered: ShareCardModel[];
let prepared: Parameters<ShareApi['prepare']>[1][];
let app: ReturnType<typeof createApp>;

beforeEach(async () => {
  await t.reset();
  storage = memoryStorage('https://murmantra.test');
  mocked.rendered = [];
  rendered = mocked.rendered as ShareCardModel[];
  prepared = [];
  const share: ShareApi = {
    async prepare(_userId, msg) {
      prepared.push(msg);
      return 'prep-1';
    },
  };
  const services = createServices({ db: t.db, logger, storage, share, miniAppLink: LINK });
  app = createApp({ db: t.db, logger, auth: { botToken: TEST_BOT_TOKEN }, services });
  for (const [id, name] of [
    [A, 'Маша'],
    [B, 'Оля'],
    [C, 'Чужая'],
  ] as const) {
    await upsertUser(t.db, { id, first_name: name }, null);
    await completeOnboarding(t.db, id, { display_name: name, birth_date: '1990-05-17' });
  }
});

// Рендер подменяем через модуль: сервисы берут renderShareCard по умолчанию.
vi.mock('../modules/share/render', () => ({
  renderShareCard: async (m: unknown) => {
    mocked.rendered.push(m);
    return { png: Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]), ms: 1 };
  },
}));

const headers = (id: number) => ({
  authorization: `tma ${signInitData({ id, first_name: `U${id}` })}`,
});
const share = (id: number, readingId: string) =>
  app.request(`/api/share/${readingId}`, { method: 'POST', headers: headers(id) });

async function insertReading(
  userId: number,
  src: (typeof SOURCES)[keyof typeof SOURCES],
  extra: { status?: string; pairId?: string } = {},
) {
  const [row] = await t.db
    .insert(readings)
    .values({
      userId,
      kind: src.kind as 'daily_card',
      source: 'free',
      status: extra.status ?? 'done',
      input: src.input,
      output: extra.status && extra.status !== 'done' ? null : src.output,
      ...(extra.pairId ? { pairId: extra.pairId } : {}),
    })
    .returning();
  if (!row) throw new Error('insert failed');
  return row;
}

describe('POST /api/share/:reading_id', () => {
  it('рисует при первом вызове, дальше отдаёт из кэша; картинка публичная и immutable', async () => {
    const r = await insertReading(A, SOURCES.daily);
    const res = await share(A, r.id);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      image_url: string;
      text: string;
      widget_link: { url: string; name: string };
      prepared_message_id: string | null;
    };
    expect(body.image_url).toMatch(
      /^https:\/\/murmantra\.test\/share\/[0-9a-f-]{36}-[\w-]{22}\.png$/,
    );
    expect(body.text).toBe('карта дня · Колесо Фортуны');
    expect(body.widget_link.name).toBe('Оторвать свой листок');
    expect(body.widget_link.url).toMatch(/^https:\/\/t\.me\/ezokot_bot\/app\?startapp=ref_/);
    expect(body.prepared_message_id).toBe('prep-1');
    expect(prepared[0]?.previewUrl).toBe(body.image_url);
    expect(rendered).toHaveLength(1);
    expect(rendered[0]?.link).toBe('t.me/ezokot_bot/app');

    const [saved] = await t.db.select().from(readings).where(eq(readings.id, r.id));
    const key = body.image_url.split('/').pop() ?? '';
    expect(saved?.shareImageKey).toBe(key);

    const again = (await (await share(A, r.id)).json()) as { image_url: string };
    expect(again.image_url).toBe(body.image_url);
    expect(rendered).toHaveLength(1);
    // prepared-сообщение берётся из кэша, Bot API второй раз не зовём.
    expect(prepared).toHaveLength(1);

    const img = await app.request(`/share/${key}`);
    expect(img.status).toBe(200);
    expect(img.headers.get('content-type')).toBe('image/png');
    expect(img.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    expect(Buffer.from(await img.arrayBuffer())).toEqual(FAKE_PNG);
  });

  it('чужой reading и кривой id: 404, без рендера', async () => {
    const r = await insertReading(A, SOURCES.daily);
    expect((await share(C, r.id)).status).toBe(404);
    expect((await share(A, 'not-a-uuid')).status).toBe(404);
    expect((await share(A, '00000000-0000-4000-8000-000000000000')).status).toBe(404);
    expect(rendered).toHaveLength(0);
  });

  it('не готовый reading: 409', async () => {
    const r = await insertReading(A, SOURCES.spread, { status: 'generating' });
    const res = await share(A, r.id);
    expect(res.status).toBe(409);
    expect(rendered).toHaveLength(0);
  });

  it('совместимость: доступна обеим из пары с одной картинкой и именами, чужой 404', async () => {
    const [pair] = await t.db.insert(compatPairs).values({ userA: A, userB: B }).returning();
    if (!pair) throw new Error('no pair');
    const r = await insertReading(A, SOURCES.compat, { pairId: pair.id });
    const fromB = (await (await share(B, r.id)).json()) as { image_url: string };
    const fromA = (await (await share(A, r.id)).json()) as { image_url: string };
    expect(fromA.image_url).toBe(fromB.image_url);
    expect(rendered).toHaveLength(1);
    expect(rendered[0]?.names).toEqual(['Маша', 'Оля']);
    expect((await share(C, r.id)).status).toBe(404);
  });

  it('файл пропал из хранилища: рисует заново и меняет ключ', async () => {
    const r = await insertReading(A, SOURCES.horary);
    const first = (await (await share(A, r.id)).json()) as { image_url: string };
    storage.files.clear();
    const second = (await (await share(A, r.id)).json()) as { image_url: string };
    expect(second.image_url).not.toBe(first.image_url);
    expect(rendered).toHaveLength(2);
  });

  it('лимит запросов на пользовательницу: 21-й за час 429', async () => {
    const r = await insertReading(A, SOURCES.daily);
    for (let i = 0; i < 20; i++) expect((await share(A, r.id)).status).toBe(200);
    const res = await share(A, r.id);
    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ error: { code: 'limit_reached' } });
    // У другой лимит свой.
    const own = await insertReading(B, SOURCES.daily);
    expect((await share(B, own.id)).status).toBe(200);
  });

  it('параллельные запросы рисуют один раз', async () => {
    const r = await insertReading(A, SOURCES.portrait);
    const [x, y] = await Promise.all([share(A, r.id), share(A, r.id)]);
    const [bx, by] = (await Promise.all([x.json(), y.json()])) as { image_url: string }[];
    expect(bx?.image_url).toBe(by?.image_url);
    expect(rendered).toHaveLength(1);
  });
});

describe('/deleteme и картинки', () => {
  const keyOf = (url: string) => url.split('/').pop() ?? '';
  const shareUrl = async (id: number, readingId: string) =>
    ((await (await share(id, readingId)).json()) as { image_url: string }).image_url;

  it('удаляет её картинки и карточки её пар, чужие остаются', async () => {
    const own = await insertReading(A, SOURCES.daily);
    const [pair] = await t.db.insert(compatPairs).values({ userA: A, userB: B }).returning();
    if (!pair) throw new Error('no pair');
    // Полный разбор пары купила B: reading остаётся после удаления A, но с её именем на карточке.
    const pairReading = await insertReading(B, SOURCES.compat, { pairId: pair.id });
    const other = await insertReading(B, SOURCES.daily);
    const ownKey = keyOf(await shareUrl(A, own.id));
    const pairKey = keyOf(await shareUrl(B, pairReading.id));
    const otherKey = keyOf(await shareUrl(B, other.id));
    expect(storage.files.size).toBe(3);

    await deleteAccount(t.db, A, { storage });

    expect(storage.files.has(ownKey)).toBe(false);
    expect(storage.files.has(pairKey)).toBe(false);
    expect(storage.files.has(otherKey)).toBe(true);
    const [kept] = await t.db.select().from(readings).where(eq(readings.id, pairReading.id));
    expect(kept?.shareImageKey).toBeNull();
    expect((await app.request(`/share/${pairKey}`)).status).toBe(404);

    // B делится снова: новая картинка без имени удалённой.
    rendered.length = 0;
    await shareUrl(B, pairReading.id);
    expect(rendered).toHaveLength(1);
    expect(rendered[0]?.names).not.toContain('Маша');
  });
});

describe('GET /share/:key', () => {
  it('нет файла или кривой ключ: 404 без авторизации', async () => {
    expect(
      (await app.request('/share/00000000-0000-4000-8000-000000000000-abcdefgh.png')).status,
    ).toBe(404);
    expect((await app.request('/share/..%2F..%2Fetc.png')).status).toBe(404);
    expect((await app.request('/share/whatever')).status).toBe(404);
  });
});
