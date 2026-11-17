import { eq } from 'drizzle-orm';
import { events, readings } from '../db/schema';
import { LlmError } from '../llm/types';
import { getBalance } from '../modules/credits/credits';
import { sweepStuck } from '../modules/readings/sweeper';
import { describe, expect, it } from 'vitest';
import {
  USER,
  t,
  post,
  get,
  readingOf,
  llm,
  notify,
  services,
  build,
  grantCredits,
  insertQuestion,
} from '../test/readings-harness';

describe('POST /api/readings: бесплатное', () => {
  it('да/нет: один бесплатный за сутки, повтор не продаётся (429 с приглашением глубже)', async () => {
    const first = await post('/api/readings', { kind: 'yesno', idempotency_key: 'yesno-free-1' });
    expect(first.status).toBe(201);
    const r = await readingOf(first);
    expect(r.source).toBe('free');
    // Повтор того же намерения отдаёт тот же reading.
    const again = await post('/api/readings', { kind: 'yesno', idempotency_key: 'yesno-free-1' });
    expect(again.status).toBe(200);
    const second = await post('/api/readings', { kind: 'yesno', idempotency_key: 'yesno-free-2' });
    expect(second.status).toBe(429);
    const body = (await second.json()) as {
      error: { code: string; message: string };
      sku?: string;
    };
    expect(body.error.code).toBe('limit_reached');
    expect(body.error.message).toContain('три карты');
    expect(body.sku).toBeUndefined();
    // Кредиты других видов «да/нет» не открывают: платного повтора нет.
    await grantCredits('tarot3', 1);
    const third = await post('/api/readings', { kind: 'yesno', idempotency_key: 'yesno-free-3' });
    expect(third.status).toBe(429);
    expect(await getBalance(t.db, USER, 'tarot3')).toBe(1);
    await services.runner.idle();
    const done = await readingOf(await get(`/api/readings/${r.id}`));
    expect(done.status).toBe('done');
    expect(['yes', 'no', 'maybe']).toContain(done.output?.verdict);
    expect(done.output?.verdict).toBe(r.input.verdict);
  });

  it('бесплатное при исчерпанном дневном потолке идёт на шаблон без LLM', async () => {
    build({ freeCapUsd: 0 });
    const id = (
      await readingOf(
        await post('/api/readings', { kind: 'yesno', idempotency_key: 'yesno-cap-1' }),
      )
    ).id;
    await services.runner.idle();
    const r = await readingOf(await get(`/api/readings/${id}`));
    expect(r).toMatchObject({ status: 'done', is_fallback: true });
    expect(r.output?.paragraphs.length).toBeGreaterThan(0);
    expect(llm.requests).toHaveLength(0);
    expect(await t.db.select().from(events).where(eq(events.name, 'llm_fallback'))).toHaveLength(1);
  });

  it('бесплатное при ошибке LLM не падает, а уходит в шаблон', async () => {
    llm.set({ error: new LlmError('down', 'api') });
    const id = (
      await readingOf(
        await post('/api/readings', { kind: 'yesno', idempotency_key: 'yesno-err-1' }),
      )
    ).id;
    await services.runner.idle();
    expect(await readingOf(await get(`/api/readings/${id}`))).toMatchObject({
      status: 'done',
      is_fallback: true,
    });
    expect(notify).not.toHaveBeenCalled();
  });

  it('портрет один навсегда: повторный запрос отдаёт существующий', async () => {
    const a = await post('/api/readings', {
      kind: 'matrix_portrait',
      idempotency_key: 'portrait-1',
    });
    expect(a.status).toBe(201);
    const ra = await readingOf(a);
    expect(ra.source).toBe('free');
    expect(Object.keys(ra.input.matrix as object)).toContain('D');
    const b = await post('/api/readings', {
      kind: 'matrix_portrait',
      idempotency_key: 'portrait-2',
    });
    expect(b.status).toBe(200);
    expect((await readingOf(b)).id).toBe(ra.id);
    await services.runner.idle();
    expect(await t.db.select().from(readings)).toHaveLength(1);
    // дату рождения в input не пишем
    expect(JSON.stringify(ra.input)).not.toContain('1990');
  });
});

describe('уточнения', () => {
  async function doneParent() {
    await grantCredits('tarot3', 1);
    const qid = await insertQuestion({ is_yes_no: false, text: 'Что с моей работой?' });
    const id = (
      await readingOf(
        await post('/api/readings', {
          kind: 'tarot3',
          question_id: qid,
          idempotency_key: 'parent-1234',
        }),
      )
    ).id;
    await services.runner.idle();
    return id;
  }

  it('контекст родителя в промпте, лимит 5 на родителя', async () => {
    const parentId = await doneParent();
    await grantCredits('followup', 10);
    const fq = await insertQuestion({ text: 'А уходить сейчас?' });
    // параллельно: лимит держит та же блокировка строки users
    const created = await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        post('/api/readings', {
          kind: 'followup',
          parent_id: parentId,
          question_id: fq,
          idempotency_key: `followup-${i}-key`,
        }),
      ),
    );
    expect(created.map((r) => r.status)).toEqual([201, 201, 201, 201, 201]);
    await services.runner.idle();
    const req = llm.requests.at(-1)!;
    expect(req.user).toContain('<followup>А уходить сейчас?</followup>');
    expect(req.user).toContain('Что с моей работой?');
    expect(req.user).toContain('Прошлый ответ: «Всё сложится»');
    const sixth = await post('/api/readings', {
      kind: 'followup',
      parent_id: parentId,
      question_id: fq,
      idempotency_key: 'followup-6-key',
    });
    expect(sixth.status).toBe(429);
    expect(await getBalance(t.db, USER, 'followup')).toBe(5);
  });

  it('без parent_id или к не тому раскладу: 400', async () => {
    const fq = await insertQuestion();
    await grantCredits('followup', 5);
    expect(
      (
        await post('/api/readings', {
          kind: 'followup',
          question_id: fq,
          idempotency_key: 'followup-x1',
        })
      ).status,
    ).toBe(400);
    const yes = (
      await readingOf(
        await post('/api/readings', { kind: 'yesno', idempotency_key: 'yesno-parent' }),
      )
    ).id;
    await services.runner.idle();
    const res = await post('/api/readings', {
      kind: 'followup',
      parent_id: yes,
      question_id: fq,
      idempotency_key: 'followup-x2',
    });
    expect(res.status).toBe(400);
  });
});

describe('повтор упавшего бесплатного reading', () => {
  const twoDaysAgo = () => new Date(Date.now() - 2 * 24 * 60 * 60_000);

  /** Портрет с настоящим input, упавший два дня назад. */
  async function failedPortrait(isFallback: boolean) {
    const created = await readingOf(
      await post('/api/readings', { kind: 'matrix_portrait', idempotency_key: 'portrait-old' }),
    );
    await services.runner.idle();
    const [r] = await t.db
      .update(readings)
      .set({ status: 'failed', output: null, isFallback, createdAt: twoDaysAgo() })
      .where(eq(readings.id, created.id))
      .returning();
    llm.requests.length = 0;
    return r!;
  }

  async function freeToday(n: number) {
    for (let i = 0; i < n; i++) {
      await t.db.insert(readings).values({
        userId: USER,
        kind: 'yesno',
        source: 'free',
        status: 'done',
        input: {},
      });
    }
  }

  it('created_at не меняется, sweeper считает от started_at, is_fallback пересчитан', async () => {
    const old = await failedPortrait(true);
    const res = await post('/api/readings', {
      kind: 'matrix_portrait',
      idempotency_key: 'portrait-retry',
    });
    expect(res.status).toBe(200);
    const r = await readingOf(res);
    expect(r).toMatchObject({ id: old.id, is_fallback: false });
    const [row] = await t.db.select().from(readings).where(eq(readings.id, old.id));
    expect(row!.createdAt.toISOString()).toBe(old.createdAt.toISOString());
    expect(row!.startedAt).not.toBeNull();
    // created_at двухдневной давности не делает новую попытку «зависшей»
    expect(await sweepStuck(t.db)).toEqual([]);
    await services.runner.idle();
    expect((await readingOf(await get(`/api/readings/${old.id}`))).status).toBe('done');
  });

  it('повтор сверх бесплатного предохранителя уходит на шаблон', async () => {
    const old = await failedPortrait(false);
    await freeToday(5);
    const r = await readingOf(
      await post('/api/readings', { kind: 'matrix_portrait', idempotency_key: 'p-retry-cap' }),
    );
    expect(r).toMatchObject({ id: old.id, is_fallback: true });
    await services.runner.idle();
    expect(await readingOf(await get(`/api/readings/${old.id}`))).toMatchObject({
      status: 'done',
      is_fallback: true,
    });
    expect(llm.requests).toHaveLength(0);
  });
});
