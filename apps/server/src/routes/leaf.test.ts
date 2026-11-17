import { LeafResponse, LeavesResponse } from '@ezokot/contracts';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { dailyCards, readings, users } from '../db/schema';
import { leafAnswer } from '../modules/leaf/leaf';
import { localDate } from '../modules/readings/time';
import { USER, get, insertQuestion, post, readingOf, services, t } from '../test/readings-harness';

const DAY = 24 * 60 * 60 * 1000;

/** Отодвинуть регистрацию и всё созданное на `days` суток назад: «вчера» без подмены часов. */
async function ageBy(days: number) {
  const ago = new Date(Date.now() - days * DAY);
  await t.db.update(users).set({ createdAt: ago }).where(eq(users.id, USER));
  await t.db.update(readings).set({ createdAt: ago }).where(eq(readings.userId, USER));
  await t.db
    .update(dailyCards)
    .set({ localDate: localDate('Europe/Moscow', ago) })
    .where(eq(dailyCards.userId, USER));
}

describe('GET /api/leaf', () => {
  it('в первый день отдаёт только сегодняшний листок без карты', async () => {
    const res = await get('/api/leaf');
    expect(res.status).toBe(200);
    const leaf = LeafResponse.parse(await res.json());
    expect(leaf.yesterday).toBeNull();
    expect(leaf.today.date).toBe(localDate('Europe/Moscow'));
    expect(leaf.today.daily).toBeNull();
    expect(leaf.today.questions).toEqual([]);
    expect(leaf.today.almanac.omen.length).toBeGreaterThan(5);
    expect(leaf.today.almanac.moon.label_ru).toMatch(/луна|луни/i);
  });

  it('сегодняшний листок показывает карту дня и вопросы с итогом', async () => {
    await get('/api/daily');
    const qid = await insertQuestion();
    const yesno = await readingOf(
      await post('/api/readings', {
        kind: 'yesno',
        question_id: qid,
        idempotency_key: 'leaf-yn-1',
      }),
    );
    await services.runner.idle();
    const leaf = LeafResponse.parse(await (await get('/api/leaf')).json());
    expect(leaf.today.daily?.kind).toBe('daily_card');
    expect(leaf.today.questions).toHaveLength(1);
    const [q] = leaf.today.questions;
    expect(q).toMatchObject({
      reading_id: yesno.id,
      kind: 'yesno',
      question: 'Вернётся ли бывший партнёр?',
    });
    expect(['да', 'нет', 'может быть']).toContain(q?.answer);
  });

  it('вчерашний листок с картой и вопросами появляется на следующий день', async () => {
    await get('/api/daily');
    await post('/api/readings', { kind: 'yesno', idempotency_key: 'leaf-yn-2' });
    await services.runner.idle();
    await ageBy(1);
    const leaf = LeafResponse.parse(await (await get('/api/leaf')).json());
    expect(leaf.today.daily).toBeNull();
    expect(leaf.today.questions).toEqual([]);
    expect(leaf.yesterday?.daily?.status).toBe('done');
    expect(leaf.yesterday?.questions).toHaveLength(1);
    // Да/нет без текста вопроса: вопрос задуман про себя.
    expect(leaf.yesterday?.questions[0]?.question).toBeNull();
  });

  it('пустой вчерашний листок всё равно есть у тех, кто пришёл раньше', async () => {
    await ageBy(3);
    const leaf = LeafResponse.parse(await (await get('/api/leaf')).json());
    expect(leaf.yesterday).not.toBeNull();
    expect(leaf.yesterday?.daily).toBeNull();
  });
});

describe('GET /api/leaves', () => {
  it('отдаёт прошлые дни с активностью, новые сверху, без сегодняшнего', async () => {
    await get('/api/daily');
    await services.runner.idle();
    await ageBy(2);
    await post('/api/readings', { kind: 'yesno', idempotency_key: 'leaf-yn-3' });
    await services.runner.idle();
    await t.db
      .update(readings)
      .set({ createdAt: new Date(Date.now() - DAY) })
      .where(eq(readings.idempotencyKey, 'leaf-yn-3'));
    await get('/api/daily');

    const res = await get('/api/leaves');
    expect(res.status).toBe(200);
    const page = LeavesResponse.parse(await res.json());
    const today = localDate('Europe/Moscow');
    expect(page.items.map((l) => l.date)).toEqual([
      localDate('Europe/Moscow', new Date(Date.now() - DAY)),
      localDate('Europe/Moscow', new Date(Date.now() - 2 * DAY)),
    ]);
    expect(page.items.every((l) => l.date < today)).toBe(true);
    expect(page.items[0]?.questions).toHaveLength(1);
    expect(page.items[1]?.daily?.kind).toBe('daily_card');
    expect(page.next_before).toBeNull();

    const first = LeavesResponse.parse(await (await get('/api/leaves?limit=1')).json());
    expect(first.items).toHaveLength(1);
    expect(first.next_before).toBe(first.items[0]?.date);
    const second = LeavesResponse.parse(
      await (await get(`/api/leaves?limit=1&before=${first.next_before}`)).json(),
    );
    expect(second.items.map((l) => l.date)).toEqual([page.items[1]?.date]);
    expect(second.next_before).toBeNull();
  });

  it('кривой запрос отвечает 400', async () => {
    expect((await get('/api/leaves?limit=500')).status).toBe(400);
    expect((await get('/api/leaves?before=вчера')).status).toBe(400);
  });
});

describe('leafAnswer', () => {
  it('берёт вердикт кода, а не текст', () => {
    expect(leafAnswer({ kind: 'yesno', output: { verdict: 'yes' } })).toBe('да');
    expect(leafAnswer({ kind: 'horary', output: { verdict: 'no' } })).toBe('скорее нет');
    expect(leafAnswer({ kind: 'horary', output: null })).toBe('пока рано');
    expect(leafAnswer({ kind: 'tarot3', output: {} })).toBe('три карты');
    expect(leafAnswer({ kind: 'tarot5', output: {} })).toBe('пять карт');
  });
});
