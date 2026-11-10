import { eq } from 'drizzle-orm';
import pino from 'pino';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { events, users } from '../db/schema';
import { serverEventRow, startParamProp, track } from '../modules/analytics/events';
import { setupTestDb } from '../test/db';
import { signInitData, TEST_BOT_TOKEN } from '../test/initData';

const logger = pino({ level: 'silent' });
const t = await setupTestDb();
beforeEach(t.reset);
afterAll(t.close);

const newApp = () => createApp({ db: t.db, logger, auth: { botToken: TEST_BOT_TOKEN } });
const headers = (over: Parameters<typeof signInitData>[0] = {}) => ({
  authorization: `tma ${signInitData(over)}`,
  'content-type': 'application/json',
});

async function auth(app: ReturnType<typeof newApp>, over: Parameters<typeof signInitData>[0] = {}) {
  const res = await app.request('/api/auth', { method: 'POST', headers: headers(over) });
  expect(res.status).toBe(200);
}

const post = (app: ReturnType<typeof newApp>, body: unknown) =>
  app.request('/api/events', { method: 'POST', headers: headers(), body: JSON.stringify(body) });

const names = async () =>
  (await t.db.select().from(events).orderBy(events.id)).map((e) => ({
    name: e.name,
    props: e.props,
  }));

describe('app_opened', () => {
  it('пишется на каждый /auth со start_param запуска; src_<name> сохраняется в users.start_param', async () => {
    const app = newApp();
    await auth(app, { start_param: 'src_tgchannel' });
    await auth(app, { start_param: 'push_20261111' });
    await auth(app);
    expect(await names()).toEqual([
      { name: 'app_opened', props: { start_param: 'src_tgchannel' } },
      { name: 'app_opened', props: { start_param: 'push_20261111' } },
      { name: 'app_opened', props: {} },
    ]);
    // start_param первого входа не перезаписывается следующими запусками.
    const [u] = await t.db.select().from(users).where(eq(users.id, 100));
    expect(u?.startParam).toBe('src_tgchannel');
  });

  it('startParamProp обрезает до 64 и отбрасывает недопустимое', () => {
    expect(startParamProp('src_' + 'a'.repeat(100)).start_param).toHaveLength(64);
    expect(startParamProp('ну привет')).toEqual({});
    expect(startParamProp(null)).toEqual({});
  });
});

describe('POST /api/events', () => {
  it('пишет клиентские события из белого списка, остальное отбрасывает', async () => {
    const app = newApp();
    await auth(app); // онбординг не нужен: onboarding_started приходит до него
    await t.db.delete(events);
    const res = await post(app, {
      events: [
        { name: 'onboarding_started', props: {}, ts: '2026-11-11T09:00:00Z' },
        { name: 'paywall_shown', props: { sku: 'tarot3' } },
        { name: 'share_story', props: { kind: 'daily_card', result: 'opened' } },
        { name: 'push_opened', props: { date: '20261111' } },
        // серверные имена клиенту нельзя
        { name: 'payment_succeeded', props: { sku: 'tarot3', stars: 1 } },
        { name: 'onboarding_completed', props: {} },
        // неизвестное имя, лишний ключ (текст вопроса), неверный SKU
        { name: 'hacked', props: {} },
        { name: 'free_result_viewed', props: { kind: 'yesno', question: 'выйду ли замуж' } },
        { name: 'invoice_opened', props: { sku: 'free_money' } },
      ],
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ accepted: 4, rejected: 5 });
    const rows = await t.db.select().from(events).where(eq(events.userId, 100));
    expect(rows.map((r) => r.name).sort()).toEqual(
      ['onboarding_started', 'paywall_shown', 'push_opened', 'share_story'].sort(),
    );
  });

  it('больше 20 за раз или пустой батч: 400', async () => {
    const app = newApp();
    await auth(app);
    const many = Array.from({ length: 21 }, () => ({ name: 'onboarding_started', props: {} }));
    expect((await post(app, { events: many })).status).toBe(400);
    expect((await post(app, { events: [] })).status).toBe(400);
  });

  it('без initData: 401', async () => {
    const res = await newApp().request('/api/events', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ events: [{ name: 'onboarding_started', props: {} }] }),
    });
    expect(res.status).toBe(401);
  });

  it('лимит 60 событий в минуту на пользовательницу: 429', async () => {
    const app = newApp();
    await auth(app);
    const batch = Array.from({ length: 20 }, () => ({ name: 'onboarding_started', props: {} }));
    for (let i = 0; i < 3; i++) expect((await post(app, { events: batch })).status).toBe(200);
    const res = await post(app, { events: [{ name: 'onboarding_started', props: {} }] });
    expect(res.status).toBe(429);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe('limit_reached');
  });
});

describe('track (сервер)', () => {
  it('неверные props не роняют вызывающий код и не попадают в базу', async () => {
    // Обход типов намеренный: так выглядит ошибка в коде, которую ловит только рантайм.
    await track(t.db, null, 'reading_failed', {
      kind: 'tarot3',
      code: 'Текст вопроса',
    } as never);
    expect(await names()).toEqual([{ name: 'reading_failed', props: { props_invalid: true } }]);
    expect(serverEventRow(1, 'safety_crisis').props).toEqual({});
  });
});
