import pino from 'pino';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createBot } from '../../bot';
import { dailyReportJob } from '../../cron/jobs';
import { events, llmSpendDaily, orders, payments, readings, users } from '../../db/schema';
import { setupTestDb } from '../../test/db';
import { computeSpend, computeStats, mskDate, statsRange } from './stats';

const logger = pino({ level: 'silent' });
const t = await setupTestDb();
afterAll(t.close);

const ADMIN_ID = 900;
/** 12:00 МСК 11.11.2026: «сегодня» по Москве 2026-11-11. */
const NOW = new Date('2026-11-11T09:00:00Z');
const at = (iso: string) => new Date(iso);

let charge = 0;
async function pay(userId: number, stars: number, iso: string, status = 'paid') {
  const [o] = await t.db
    .insert(orders)
    .values({ userId, sku: 'tarot3', stars, status, createdAt: at(iso) })
    .returning();
  await t.db.insert(payments).values({
    orderId: o!.id,
    userId,
    telegramPaymentChargeId: `ch${++charge}`,
    stars,
    status,
    raw: {},
    createdAt: at(iso),
  });
}

async function user(id: number, createdIso: string, over: Partial<typeof users.$inferInsert> = {}) {
  await t.db.insert(users).values({
    id,
    firstName: `U${id}`,
    refCode: `REF${id}`.padEnd(8, 'X'),
    createdAt: at(createdIso),
    ...over,
  });
}

const ev = (userId: number, name: string, iso: string, props: Record<string, unknown> = {}) =>
  t.db.insert(events).values({ userId, name, props, ts: at(iso) });

const freeReading = (userId: number, kind: 'daily_card' | 'horary', iso: string) =>
  t.db.insert(readings).values({
    userId,
    kind,
    source: 'free',
    status: 'done',
    input: {},
    createdAt: at(iso),
  });

/**
 * Сид: период /stats 7 = 05.11–11.11 по Москве.
 * u1 (src_tgchannel): пришла 05.11, онбординг, карта дня, вернулась 06.11, две оплаты, сторис.
 * u2 (ref_): пришла 01:30 МСК 05.11 (22:30 UTC 04.11), онбординг, только free_result_viewed,
 *   шеринг отменён, на следующий день не вернулась.
 * u3: пришла 10.11 (D1 ещё не наступил), без онбординга.
 * u4: пришла 23:00 МСК 04.11 (вне периода), но заплатила 06.11 (выручка есть, в когорте нет).
 * u5: пришла 06.11 и удалилась (/deleteme): не считается.
 * u6 (src_tgchannel): пришла 07.11, только хорар «пока рано» (не активация), платёж возвращён.
 */
beforeAll(async () => {
  await t.reset();
  await user(1, '2026-11-05T07:00:00Z', {
    startParam: 'src_tgchannel',
    onboardedAt: at('2026-11-05T07:05:00Z'),
  });
  await user(2, '2026-11-04T22:30:00Z', {
    startParam: 'ref_ABCDEFGH',
    onboardedAt: at('2026-11-04T22:40:00Z'),
  });
  await user(3, '2026-11-10T10:00:00Z');
  await user(4, '2026-11-04T20:00:00Z');
  await user(5, '2026-11-06T10:00:00Z', { deletedAt: at('2026-11-07T10:00:00Z') });
  await user(6, '2026-11-07T10:00:00Z', { startParam: 'src_tgchannel' });

  await freeReading(1, 'daily_card', '2026-11-05T07:10:00Z');
  await freeReading(6, 'horary', '2026-11-07T10:10:00Z');
  await ev(2, 'free_result_viewed', '2026-11-04T22:50:00Z', { kind: 'compat_teaser' });

  await ev(1, 'app_opened', '2026-11-05T07:00:00Z');
  await ev(1, 'app_opened', '2026-11-06T06:00:00Z'); // 09:00 МСК 06.11 → D1
  await ev(2, 'app_opened', '2026-11-04T22:30:00Z');
  await ev(2, 'app_opened', '2026-11-05T20:30:00Z'); // 23:30 МСК 05.11: тот же день, не D1
  await ev(3, 'app_opened', '2026-11-11T06:00:00Z');

  await ev(1, 'share_story', '2026-11-05T08:00:00Z', { kind: 'daily_card', result: 'opened' });
  await ev(2, 'share_message', '2026-11-05T08:00:00Z', {
    kind: 'compat_teaser',
    result: 'cancelled',
  });

  await pay(1, 150, '2026-11-06T10:00:00Z');
  await pay(1, 50, '2026-11-10T10:00:00Z');
  await pay(4, 50, '2026-11-06T11:00:00Z');
  await pay(6, 100, '2026-11-08T10:00:00Z', 'refunded');

  await t.db.insert(llmSpendDaily).values([
    { day: '2026-11-01', bucket: 'paid', costUsd: '9', calls: 9 },
    { day: '2026-11-05', bucket: 'free', costUsd: '0.5', calls: 10 },
    { day: '2026-11-10', bucket: 'paid', costUsd: '1.25', calls: 3 },
    { day: '2026-11-10', bucket: 'alert_sent', costUsd: '0', calls: 0 },
  ]);
  await ev(1, 'reading_failed', '2026-11-08T10:00:00Z', { kind: 'tarot3', code: 'api' });
  await ev(1, 'reading_failed', '2026-11-01T10:00:00Z', { kind: 'tarot3', code: 'api' });
});

describe('computeStats', () => {
  it('mskDate и statsRange по Москве', () => {
    expect(mskDate(at('2026-11-04T22:30:00Z'))).toBe('2026-11-05');
    expect(statsRange(7, NOW)).toEqual({
      from: '2026-11-05',
      to: '2026-11-11',
      today: '2026-11-11',
    });
  });

  it('метрики за 7 дней на сиде', async () => {
    const s = await computeStats(t.db, statsRange(7, NOW));
    expect(s).toMatchObject({
      newUsers: 4, // u1, u2, u3, u6
      onboarded: 2,
      activated: 2, // u1 (reading), u2 (событие); хорар u6 не активация
      d1Eligible: 3, // u1, u2, u6 (у u3 следующий день сегодня)
      d1Returned: 1,
      d7Eligible: 0,
      d7Returned: 0,
      payers: 1,
      sharers: 1, // отменённый шеринг u2 не считается
      payments: 3,
      revenueStars: 250, // возврат u6 не входит, оплата u4 входит
      spendUsd: 1.75,
      failedReadings: 1,
    });
    expect(s.sources).toEqual([
      { source: 'src_tgchannel', users: 2, activated: 1, payers: 1 },
      { source: 'direct', users: 1, activated: 0, payers: 0 },
      { source: 'ref', users: 1, activated: 1, payers: 0 },
    ]);
  });

  it('расходы по дням UTC без alert_sent', async () => {
    expect(await computeSpend(t.db, 7, NOW)).toEqual([
      { day: '2026-11-10', free: 0, paid: 1.25, service: 0, calls: 3 },
      { day: '2026-11-05', free: 0.5, paid: 0, service: 0, calls: 10 },
    ]);
  });
});

function makeBot() {
  const { bot } = createBot({
    db: t.db,
    logger,
    token: '123456:TEST',
    publicUrl: 'https://ezokot.example.com',
    adminIds: [ADMIN_ID],
    now: () => NOW,
    botInfo: {
      id: 123456,
      is_bot: true,
      first_name: 'Ezokot',
      username: 'ezokot_bot',
      can_join_groups: true,
      can_read_all_group_messages: false,
      supports_inline_queries: false,
      can_connect_to_business: false,
      has_main_web_app: false,
      can_manage_bots: false,
      supports_join_request_queries: false,
      has_topics_enabled: false,
      allows_users_to_create_topics: false,
    },
  });
  const replies: { chat: unknown; text: string }[] = [];
  bot.api.config.use((_prev, method, payload) => {
    const p = payload as { chat_id?: unknown; text?: string };
    if (method === 'sendMessage') replies.push({ chat: p.chat_id, text: p.text ?? '' });
    return Promise.resolve({ ok: true as const, result: true as never });
  });
  return { bot, replies };
}

let updateId = 1;
const command = (text: string, fromId: number) => {
  const cmd = text.split(/\s/)[0]!;
  return {
    update_id: updateId++,
    message: {
      message_id: updateId,
      date: 1,
      chat: { id: fromId, type: 'private' as const, first_name: 'A' },
      from: { id: fromId, is_bot: false, first_name: 'A' },
      text,
      entities: [{ type: 'bot_command' as const, offset: 0, length: cmd.length }],
    },
  };
};

describe('/stats и /spend в боте', () => {
  it('/stats: сводка против целей MVP одним сообщением', async () => {
    const { bot, replies } = makeBot();
    await bot.handleUpdate(command('/stats', ADMIN_ID));
    expect(replies).toHaveLength(1);
    const text = replies[0]!.text;
    expect(text).toContain('Статистика за 7 дн. (05.11–11.11, МСК)');
    expect(text).toContain('Пришли: 4');
    expect(text).toContain('Активация: 2 (50.0%), цель ≥ 60% ✗');
    expect(text).toContain('D1: 1 из 3 (33.3%), цель ≥ 25% ✓');
    expect(text).toContain('Платящие: 1 из 2 активированных (50.0%), цель ≥ 3% ✓');
    expect(text).toContain('Шеринг: 1 из 2 (50.0%), цель ≥ 10% ✓');
    expect(text).toContain('Выручка: 250 ⭐ (3 платежей)');
    expect(text).toContain('Расходы LLM: $1.75');
    expect(text).toContain('• src_tgchannel: 2 → 1 → 1');
  });

  it('/stats 10 расширяет период, неверный аргумент даёт подсказку', async () => {
    const { bot, replies } = makeBot();
    await bot.handleUpdate(command('/stats 10', ADMIN_ID));
    expect(replies[0]!.text).toContain('Пришли: 5'); // + u4 (04.11 по Москве)
    await bot.handleUpdate(command('/stats abc', ADMIN_ID));
    expect(replies[1]!.text).toMatch(/^Формат: \/stats/);
  });

  it('/spend: расходы за 7 дней', async () => {
    const { bot, replies } = makeBot();
    await bot.handleUpdate(command('/spend', ADMIN_ID));
    expect(replies[0]!.text).toContain('Расходы LLM за 7 дн. (сутки UTC): $1.75');
    expect(replies[0]!.text).toContain('10.11: $1.25');
  });

  it('не админу бот молчит', async () => {
    const { bot, replies } = makeBot();
    await bot.handleUpdate(command('/stats', 1));
    await bot.handleUpdate(command('/spend', 1));
    expect(replies).toHaveLength(0);
  });
});

describe('ежедневный отчёт', () => {
  it('за вчера по Москве: новые, активированные, платящие, выручка, расходы, ошибки', async () => {
    const sent: string[] = [];
    const job = dailyReportJob({
      db: t.db,
      logger,
      notify: async (text) => {
        sent.push(text);
        return 1;
      },
      now: () => at('2026-11-11T07:00:00Z'),
    });
    expect(job.schedule).toBe('0 7 * * *'); // 10:00 МСК
    await job.run();
    expect(sent).toEqual([
      [
        'Отчёт за 10.11 (МСК)',
        'Новые: 1',
        'Активированы: 0 (0.0%)',
        'Платящие: 1',
        'Выручка: 50 ⭐',
        'Расходы LLM: $1.25',
        'Ошибки генерации: 0',
      ].join('\n'),
    ]);
  });
});
