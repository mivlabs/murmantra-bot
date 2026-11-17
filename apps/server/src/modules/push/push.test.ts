import { buildAlmanac } from '@ezokot/core';
import { eq } from 'drizzle-orm';
import pino from 'pino';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { pushJob } from '../../cron/jobs';
import { events, users } from '../../db/schema';
import { setupTestDb } from '../../test/db';
import { patchUser } from '../users/users';
import {
  claimDue,
  countDue,
  eventMomentsAround,
  markVisit,
  pushStartParam,
  runPush,
  type PushApi,
  type PushDeps,
  type PushResult,
} from './push';
import {
  fill,
  pickTemplate,
  pushMessage,
  pushVars,
  PUSH_BUTTON,
  PUSH_STOPPED,
  PUSH_TEMPLATE_FULL_MOON,
  PUSH_TEMPLATE_NEW_MOON,
  PUSH_TEMPLATE_SUNDAY,
  PUSH_TEMPLATES,
} from './texts';

const logger = pino({ level: 'silent' });
const t = await setupTestDb();
beforeEach(t.reset);
afterAll(t.close);

const MSK = 1;
const NSK = 2;
const KGD = 3;
const ALA = 4;

type Seed = Partial<typeof users.$inferInsert> & { id: number };

async function seed(...rows: Seed[]) {
  await t.db.insert(users).values(
    rows.map((r) => ({
      firstName: 'U',
      refCode: `R${r.id}`,
      onboardedAt: new Date('2026-01-01T00:00:00Z'),
      ...r,
    })),
  );
}

const fourCities = (hours: Partial<Record<number, number>> = {}) =>
  seed(
    { id: MSK, tz: 'Europe/Moscow', pushHour: hours[MSK] ?? 9 },
    { id: NSK, tz: 'Asia/Novosibirsk', pushHour: hours[NSK] ?? 9 },
    { id: KGD, tz: 'Europe/Kaliningrad', pushHour: hours[KGD] ?? 9 },
    { id: ALA, tz: 'Asia/Almaty', pushHour: hours[ALA] ?? 9 },
  );

/** Фейковый Bot API: пишет вызовы, ответ по id получательницы. */
function fakeApi(answer: (userId: number, attempt: number) => PushResult = () => ({ ok: true })) {
  const calls: { userId: number; text: string; startParam: string }[] = [];
  const attempts = new Map<number, number>();
  const api: PushApi = {
    async send(userId, text, button) {
      const n = (attempts.get(userId) ?? 0) + 1;
      attempts.set(userId, n);
      calls.push({ userId, text, startParam: button.startParam });
      return answer(userId, n);
    },
  };
  return { api, calls };
}

/** Виртуальные часы: sleep двигает время, ничего не ждёт по-настоящему. */
function fakeTime() {
  let ms = 0;
  const sleeps: number[] = [];
  return {
    clock: () => ms,
    sleep: async (d: number) => {
      sleeps.push(d);
      ms += d;
    },
    sleeps,
    advance: (d: number) => {
      ms += d;
    },
  };
}

function deps(api: PushApi, extra: Partial<PushDeps> = {}): PushDeps & { notes: string[] } {
  const notes: string[] = [];
  const time = fakeTime();
  return {
    db: t.db,
    api,
    logger,
    notify: async (text) => {
      notes.push(text);
      return 1;
    },
    clock: time.clock,
    sleep: time.sleep,
    notes,
    ...extra,
  };
}

const at = (iso: string) => new Date(iso);
const ids = (rows: { userId: number }[]) => rows.map((r) => r.userId).sort((a, b) => a - b);

describe('выбор по таймзонам', () => {
  it('один UTC-момент: Москва, Новосибирск, Калининград, Алматы', async () => {
    // 2026-11-10 06:05 UTC = 09:05 Москва (+3), 13:05 Новосибирск (+7),
    // 08:05 Калининград (+2), 11:05 Алматы (+5).
    await fourCities();
    const now = at('2026-11-10T06:05:00Z');
    expect(await countDue(t.db, now)).toBe(1);
    expect(ids(await claimDue(t.db, now))).toEqual([MSK]);

    await t.reset();
    await fourCities({ [MSK]: 9, [NSK]: 13, [KGD]: 8, [ALA]: 11 });
    const claimed = await claimDue(t.db, now);
    expect(ids(claimed)).toEqual([MSK, NSK, KGD, ALA]);
    expect(new Set(claimed.map((c) => c.localDate))).toEqual(new Set(['2026-11-10']));
  });

  it('за сутки тиков каждая с push_hour 9 выбрана ровно один раз, в своё 09:00', async () => {
    await fourCities();
    const picked: Record<number, string[]> = {};
    const ticks: Date[] = [];
    for (
      let ms = Date.parse('2026-11-09T12:00:00Z');
      ms < Date.parse('2026-11-10T12:00:00Z');
      ms += 900_000
    ) {
      ticks.push(new Date(ms));
    }
    // Тики параллельно (удалённая БД медленная): окна не пересекаются, порядок не важен.
    const results = await Promise.all(ticks.map((now) => claimDue(t.db, now)));
    results.forEach((claimed, i) => {
      for (const c of claimed) (picked[c.userId] ??= []).push(ticks[i]!.toISOString());
    });
    expect(picked).toEqual({
      [MSK]: ['2026-11-10T06:00:00.000Z'],
      [NSK]: ['2026-11-10T02:00:00.000Z'],
      [KGD]: ['2026-11-10T07:00:00.000Z'],
      [ALA]: ['2026-11-10T04:00:00.000Z'],
    });
  }, 90_000);

  it('окно [push_hour:00, push_hour:15): 09:14:59 да, 09:15 нет, 08:59 нет', async () => {
    await seed({ id: MSK, tz: 'Europe/Moscow', pushHour: 9 });
    expect(await countDue(t.db, at('2026-11-10T05:59:59Z'))).toBe(0);
    expect(await countDue(t.db, at('2026-11-10T06:14:59Z'))).toBe(1);
    expect(await countDue(t.db, at('2026-11-10T06:15:00Z'))).toBe(0);
  });

  it('локальная дата, а не UTC: в Новосибирске 09:00 11-го это 02:00 UTC 11-го, в Самоа уже завтра', async () => {
    await seed({ id: 10, tz: 'Pacific/Apia', pushHour: 9, lastPushOn: '2026-11-10' });
    // Апиа UTC+13: 2026-11-10 20:00 UTC = 2026-11-11 09:00 местного.
    const claimed = await claimDue(t.db, at('2026-11-10T20:00:00Z'));
    expect(claimed).toEqual([{ userId: 10, localDate: '2026-11-11', tz: 'Pacific/Apia' }]);
  });

  it('не выбирает: выключены, без онбординга, заблокировали, удалились, сегодня уже был', async () => {
    const base = { tz: 'Europe/Moscow', pushHour: 9 };
    await seed(
      { id: 1, ...base },
      { id: 2, ...base, pushEnabled: false },
      { id: 3, ...base, onboardedAt: null },
      { id: 4, ...base, blockedAt: new Date() },
      { id: 5, ...base, deletedAt: new Date() },
      { id: 6, ...base, lastPushOn: '2026-11-10' },
      { id: 7, ...base, lastPushOn: '2026-11-09' },
    );
    expect(ids(await claimDue(t.db, at('2026-11-10T06:00:00Z')))).toEqual([1, 7]);
  });
});

describe('рассылка', () => {
  it('двойной запуск (два тика в окне) не шлёт дубли', async () => {
    await fourCities({ [MSK]: 9, [NSK]: 13, [KGD]: 8, [ALA]: 11 });
    const { api, calls } = fakeApi();
    const first = await runPush(deps(api), at('2026-11-10T06:00:00Z'));
    const second = await runPush(deps(api), at('2026-11-10T06:00:00Z'));
    expect(first).toMatchObject({ ran: true, selected: 4, sent: 4 });
    expect(second).toMatchObject({ ran: true, selected: 0, sent: 0 });
    expect(calls).toHaveLength(4);
    expect(await t.db.select().from(events).where(eq(events.name, 'push_sent'))).toHaveLength(4);
  });

  it('два параллельных прогона cron (advisory-lock + skip locked) не шлют дубли', async () => {
    const many = Array.from({ length: 30 }, (_, i) => ({
      id: 100 + i,
      tz: 'Europe/Moscow',
      pushHour: 9,
    }));
    await seed(...many);
    const { api, calls } = fakeApi();
    const now = () => at('2026-11-10T06:00:07Z');
    const job = (n: number) => pushJob({ db: t.db, api, logger, notify: async () => n, now }).run();
    await Promise.all([job(1), job(2), job(3)]);
    expect(calls).toHaveLength(30);
    expect(new Set(calls.map((c) => c.userId)).size).toBe(30);
  });

  it('cron округляет момент тика вниз до 15 минут', async () => {
    await seed({ id: MSK, tz: 'Europe/Moscow', pushHour: 9 });
    const { api, calls } = fakeApi();
    // 06:15:02 UTC: тик за окно 09:15, Москва (09:00–09:15) уже не попадает.
    await pushJob({
      db: t.db,
      api,
      logger,
      notify: async () => 0,
      now: () => at('2026-11-10T06:15:02Z'),
    }).run();
    expect(calls).toHaveLength(0);
    await pushJob({
      db: t.db,
      api,
      logger,
      notify: async () => 0,
      now: () => at('2026-11-10T06:14:58Z'),
    }).run();
    expect(calls).toHaveLength(1);
  });

  it('текст из шаблонов, кнопка push_<yyyymmdd> по локальной дате, событие push_sent', async () => {
    await seed({ id: 10, tz: 'Pacific/Apia', pushHour: 9 });
    const { api, calls } = fakeApi();
    await runPush(deps(api), at('2026-11-10T20:00:00Z'));
    expect(calls).toEqual([
      {
        userId: 10,
        text: fill(
          PUSH_TEMPLATES[pickTemplate(10, '2026-11-11')]!,
          pushVars(buildAlmanac('2026-11-11', { tz: 'Pacific/Apia' })),
        ),
        startParam: 'push_20261111',
      },
    ]);
    const [ev] = await t.db.select().from(events);
    expect(ev).toMatchObject({
      userId: 10,
      name: 'push_sent',
      props: { template: pickTemplate(10, '2026-11-11'), date: '2026-11-11' },
    });
    const [u] = await t.db.select().from(users);
    expect(u!.lastPushOn).toBe('2026-11-11');
  });

  it('403: push_enabled=false и blocked_at, без события; остальные получают', async () => {
    await seed(
      { id: 1, tz: 'Europe/Moscow', pushHour: 9 },
      { id: 2, tz: 'Europe/Moscow', pushHour: 9 },
    );
    const { api } = fakeApi((id) => (id === 1 ? { ok: false, reason: 'blocked' } : { ok: true }));
    const stats = await runPush(deps(api), at('2026-11-10T06:00:00Z'));
    expect(stats).toMatchObject({ selected: 2, sent: 1, blocked: 1, failed: 0 });
    const rows = await t.db.select().from(users).orderBy(users.id);
    expect(rows[0]).toMatchObject({ pushEnabled: false, lastPushOn: '2026-11-10' });
    expect(rows[0]!.blockedAt).toBeInstanceOf(Date);
    expect(rows[1]).toMatchObject({ pushEnabled: true, blockedAt: null });
    expect((await t.db.select().from(events)).map((e) => e.userId)).toEqual([2]);
  });

  it('429: ждёт retry_after и повторяет; ошибка не повторяется и не роняет прогон', async () => {
    await seed(
      { id: 1, tz: 'Europe/Moscow', pushHour: 9 },
      { id: 2, tz: 'Europe/Moscow', pushHour: 9 },
    );
    const { api, calls } = fakeApi((id, attempt) =>
      id === 1 && attempt === 1
        ? { ok: false, reason: 'rate_limited', retryAfterSec: 7 }
        : id === 2
          ? { ok: false, reason: 'error' }
          : { ok: true },
    );
    const time = fakeTime();
    const stats = await runPush(
      deps(api, { clock: time.clock, sleep: time.sleep }),
      at('2026-11-10T06:00:00Z'),
    );
    expect(calls.map((c) => c.userId)).toEqual([1, 1, 2]);
    expect(stats).toMatchObject({ sent: 1, failed: 1, blocked: 0 });
    expect(time.sleeps).toContain(7000);
    // Пуш «забран» до отправки: упавшей сегодня второй раз не шлём.
    expect(await countDue(t.db, at('2026-11-10T06:05:00Z'))).toBe(0);
  });

  it('темп: не быстрее 25 сообщений в секунду', async () => {
    await seed(
      ...Array.from({ length: 51 }, (_, i) => ({ id: i + 1, tz: 'Europe/Moscow', pushHour: 9 })),
    );
    const time = fakeTime();
    const stamps: number[] = [];
    const api: PushApi = {
      async send() {
        stamps.push(time.clock());
        return { ok: true };
      },
    };
    await runPush(deps(api, { clock: time.clock, sleep: time.sleep }), at('2026-11-10T06:00:00Z'));
    expect(stamps).toHaveLength(51);
    // 51 сообщение: первое сразу, дальше каждые 40 мс → последнее не раньше 2 с.
    expect(stamps.at(-1)!).toBeGreaterThanOrEqual(2000 - 1e-6);
    for (let i = 25; i < stamps.length; i++) {
      expect(stamps[i]! - stamps[i - 25]!).toBeGreaterThanOrEqual(1000 - 1e-6);
    }
  });

  it('больше 5000 за прогон: предупреждение админу и рассылка всем пачками', async () => {
    const N = 5001;
    const rows = Array.from({ length: N }, (_, i) => ({
      id: i + 1,
      firstName: 'U',
      refCode: `R${i + 1}`,
      tz: 'Europe/Moscow',
      pushHour: 9,
      onboardedAt: new Date('2026-01-01T00:00:00Z'),
    }));
    for (let i = 0; i < rows.length; i += 2000)
      await t.db.insert(users).values(rows.slice(i, i + 2000));
    const { api, calls } = fakeApi();
    const d = deps(api);
    const stats = await runPush(d, at('2026-11-10T06:00:00Z'));
    expect(stats).toMatchObject({ selected: N, sent: N });
    expect(new Set(calls.map((c) => c.userId)).size).toBe(N);
    expect(d.notes).toHaveLength(1);
    expect(d.notes[0]).toContain('5001');
  }, 120_000);
});

describe('шаблоны и выключение', () => {
  it('шаблон детерминирован и не повторяется два дня подряд', () => {
    expect(PUSH_TEMPLATES.length).toBeGreaterThanOrEqual(8);
    expect(pickTemplate(42, '2026-11-10')).toBe(pickTemplate(42, '2026-11-10'));
    for (const id of [1, 42, 777_000_001]) {
      const days = ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'].map((d) =>
        pickTemplate(id, d),
      );
      for (let i = 1; i < days.length; i++) expect(days[i]).not.toBe(days[i - 1]);
      for (const n of days) expect(n).toBeGreaterThanOrEqual(0);
    }
    expect(pushStartParam('2026-11-10')).toBe('push_20261110');
  });

  it('PATCH /me push_enabled=true снимает blocked_at', async () => {
    await seed({ id: 1, pushEnabled: false, blockedAt: new Date() });
    await patchUser(t.db, 1, { push_enabled: true });
    const [u] = await t.db.select().from(users);
    expect(u).toMatchObject({ pushEnabled: true, blockedAt: null });
  });

  it('тексты: дата, день недели и луна; без эмодзи, без названия карты, не длиннее 200 знаков', () => {
    const emoji = /\p{Extended_Pictographic}/u;
    let date = '2026-11-01';
    for (let i = 0; i < 60; i++) {
      const a = buildAlmanac(date);
      for (const id of [1, 2, 3, 4, 5, 6, 7]) {
        const { text } = pushMessage(id, a);
        expect(text).not.toMatch(emoji);
        expect(text.length).toBeLessThanOrEqual(200);
        expect(text).not.toContain('!');
        expect(text).not.toMatch(/\{|\}/);
        expect(text).not.toMatch(/Шут|Маг|Жрица|Императ|Башня|Звезда|Колесо|реферал|бонус/);
      }
      date = nextDay(date);
    }
    for (const s of [PUSH_BUTTON, PUSH_STOPPED]) expect(s).not.toMatch(emoji);
  });

  it('воскресенье и события неба идут своими шаблонами, событие важнее воскресенья', () => {
    // 22.11.2026 воскресенье, 24.11 полнолуние в Близнецах, 09.12 новолуние в Стрельце.
    const msk = (d: string) => buildAlmanac(d, { tz: 'Europe/Moscow' });
    const sunday = pushMessage(1, msk('2026-11-22'));
    expect(sunday.template).toBeGreaterThanOrEqual(PUSH_TEMPLATE_SUNDAY);
    expect(sunday.template).toBeLessThan(PUSH_TEMPLATE_NEW_MOON);
    expect(sunday.text).toMatch(/Воскресенье|Красный день/);
    const full = pushMessage(1, msk('2026-11-24'));
    expect(full.template).toBe(PUSH_TEMPLATE_FULL_MOON);
    expect(full.text).toContain('Сегодня полнолуние в Близнецах');
    const moon = pushMessage(1, msk('2026-12-09'));
    expect(moon.template).toBe(PUSH_TEMPLATE_NEW_MOON);
    expect(moon.text).toContain('новолуние в Стрельце');
    expect(pushMessage(1, msk('2026-11-17')).template).toBe(pickTemplate(1, '2026-11-17'));
    expect(() => fill('{nope}', {})).toThrow();
  });
});

const nextDay = (date: string) =>
  new Date(Date.parse(`${date}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

describe('адаптивная частота', () => {
  /** 09:05 по Москве в указанный день. */
  const morning = (date: string) => at(`${date}T06:05:00Z`);
  const user = async () => (await t.db.select().from(users).where(eq(users.id, 1)))[0]!;

  it('три листка подряд без захода: тихий режим, дальше только красные дни', async () => {
    await seed({ id: 1, tz: 'Europe/Moscow', pushHour: 9 });
    const { api, calls } = fakeApi();
    // Вторник, среда, четверг: 17–19 ноября 2026.
    for (const d of ['2026-11-17', '2026-11-18']) await runPush(deps(api), morning(d));
    expect(await user()).toMatchObject({ pushMode: 'daily', pushMissed: 2 });
    await runPush(deps(api), morning('2026-11-19'));
    expect(await user()).toMatchObject({ pushMode: 'quiet', pushMissed: 0 });
    expect(calls).toHaveLength(3);

    // Пятница и суббота молчим, в воскресенье листок приходит.
    for (const d of ['2026-11-20', '2026-11-21']) await runPush(deps(api), morning(d));
    expect(calls).toHaveLength(3);
    await runPush(deps(api), morning('2026-11-22'));
    expect(calls).toHaveLength(4);
    expect(calls.at(-1)?.text).toMatch(/Воскресенье|Красный день/);
    // Понедельник молчим, во вторник полнолуние: событие неба тоже красный день.
    await runPush(deps(api), morning('2026-11-23'));
    expect(calls).toHaveLength(4);
    expect(
      eventMomentsAround(morning('2026-11-24')).map((d) => d.toISOString().slice(0, 13)),
    ).toEqual(['2026-11-24T14']);
    await runPush(deps(api), morning('2026-11-24'));
    expect(calls).toHaveLength(5);
    expect(await user()).toMatchObject({ pushMode: 'quiet', pushMissed: 2 });

    const modes = (
      await t.db.select().from(events).where(eq(events.name, 'push_mode_changed'))
    ).map((e) => e.props);
    expect(modes).toEqual([{ mode: 'quiet' }]);
  });

  it('четыре пуша тихого режима без захода: нетранзакционные выключаются', async () => {
    await seed({ id: 1, tz: 'Europe/Moscow', pushHour: 9, pushMode: 'quiet', pushMissed: 3 });
    const { api, calls } = fakeApi();
    await runPush(deps(api), morning('2026-11-22'));
    expect(calls).toHaveLength(1);
    expect(await user()).toMatchObject({ pushMode: 'off', pushMissed: 0, pushEnabled: true });
    // Дальше тишина даже в красные дни.
    await runPush(deps(api), morning('2026-11-24'));
    await runPush(deps(api), morning('2026-11-29'));
    expect(calls).toHaveLength(1);
    expect(await countDue(t.db, morning('2026-11-29'))).toBe(0);
  });

  it('любой заход возвращает ежедневный режим и обнуляет счётчик', async () => {
    await seed({ id: 1, tz: 'Europe/Moscow', pushHour: 9, pushMode: 'off', pushMissed: 0 });
    await markVisit(t.db, await user());
    expect(await user()).toMatchObject({ pushMode: 'daily', pushMissed: 0 });
    const changed = await t.db.select().from(events).where(eq(events.name, 'push_mode_changed'));
    expect(changed.map((e) => e.props)).toEqual([{ mode: 'daily' }]);

    await t.db.update(users).set({ pushMissed: 2 }).where(eq(users.id, 1));
    await markVisit(t.db, await user());
    expect(await user()).toMatchObject({ pushMode: 'daily', pushMissed: 0 });
    // Режим не менялся: второго события нет.
    expect(
      await t.db.select().from(events).where(eq(events.name, 'push_mode_changed')),
    ).toHaveLength(1);

    const { api, calls } = fakeApi();
    await runPush(deps(api), morning('2026-11-17'));
    expect(calls).toHaveLength(1);
  });

  it('заблокировавшая бота не считается пропустившей: пуши выключены, режим прежний', async () => {
    await seed({ id: 1, tz: 'Europe/Moscow', pushHour: 9, pushMissed: 2 });
    const { api } = fakeApi(() => ({ ok: false, reason: 'blocked' }));
    await runPush(deps(api), morning('2026-11-17'));
    expect(await user()).toMatchObject({ pushEnabled: false, pushMode: 'daily', pushMissed: 2 });
  });
});
