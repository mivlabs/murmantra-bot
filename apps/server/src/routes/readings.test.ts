import { seededRng } from '@ezokot/core';
import { and, eq, sql } from 'drizzle-orm';
import pino from 'pino';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app';
import {
  creditLedger,
  dailyCards,
  events,
  llmSpendDaily,
  questions,
  readings,
  users,
} from '../db/schema';
import { LlmError } from '../llm/types';
import { getBalance, grant } from '../modules/credits/credits';
import { completeOnboarding, upsertUser } from '../modules/users/users';
import { createServices } from '../services';
import { setupTestDb } from '../test/db';
import { GatedLlm, READING_TEXT, SwitchableLlm } from '../test/llm';

const USER = 100;
const logger = pino({ level: 'silent' });
// Сценарии делают по 10–20 запросов к удалённой тестовой БД, общих 30 с не хватает.
vi.setConfig({ testTimeout: 180_000 });
const t = await setupTestDb();
afterAll(t.close);

const okClassification = {
  safety: 'ok',
  normalized_question: 'Вернётся ли ко мне бывший партнёр?',
  topic: 'love',
  house: 7,
  quesited_label: 'бывший партнёр',
  is_yes_no: true,
};
const usage = { inputTokens: 1000, outputTokens: 500, cacheReadTokens: 0, cacheWriteTokens: 0 };

let llm: SwitchableLlm;
let notify: ReturnType<typeof vi.fn<(text: string) => Promise<number>>>;
let services: ReturnType<typeof createServices>;
let app: ReturnType<typeof createApp>;

function build(opts: { freeCapUsd?: number } = {}) {
  services = createServices({
    db: t.db,
    logger,
    llm,
    notify,
    freeCapUsd: opts.freeCapUsd ?? 2,
    alertUsd: 10,
    rng: seededRng(42),
  });
  app = createApp({ db: t.db, logger, auth: { devUserId: USER }, services });
}

beforeEach(async () => {
  await t.reset();
  llm = new SwitchableLlm({ text: READING_TEXT, json: okClassification, usage });
  notify = vi.fn<(text: string) => Promise<number>>(async () => 1);
  build();
  await upsertUser(t.db, { id: USER, first_name: 'Маша' }, null);
  await completeOnboarding(t.db, USER, { display_name: 'Маша', birth_date: '1990-05-17' });
});

const json = { 'content-type': 'application/json' };
const post = (path: string, body: unknown) =>
  app.request(path, { method: 'POST', headers: json, body: JSON.stringify(body) });
const get = (path: string) => app.request(path);

type ReadingJson = {
  id: string;
  kind: string;
  status: string;
  source: string;
  is_fallback: boolean;
  input: Record<string, unknown>;
  output: {
    title: string;
    paragraphs: string[];
    advice: string;
    quote: string;
    verdict?: string;
  } | null;
};
const readingOf = async (res: Response) => ((await res.json()) as { reading: ReadingJson }).reading;

async function grantCredits(
  kind: Parameters<typeof grant>[1]['creditKind'],
  amount: number,
  userId = USER,
) {
  await grant(t.db, { userId, creditKind: kind, amount, reason: 'admin' });
}

async function insertQuestion(
  over: Partial<{ is_yes_no: boolean; topic: string; text: string }> = {},
) {
  const [q] = await t.db
    .insert(questions)
    .values({
      userId: USER,
      text: over.text ?? 'Вернётся ли Саша?',
      normalized: 'Вернётся ли бывший партнёр?',
      classification: {
        topic: over.topic ?? 'love',
        house: 7,
        quesited: 'бывший партнёр',
        is_yes_no: over.is_yes_no ?? true,
        safety: 'ok',
      },
    })
    .returning({ id: questions.id });
  return q!.id;
}

async function readSse(res: Response, until?: (text: string) => boolean): Promise<string> {
  const reader = res.body!.getReader();
  const dec = new TextDecoder();
  let text = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    text += dec.decode(value, { stream: true });
    if (until?.(text)) {
      await reader.cancel();
      break;
    }
  }
  return text;
}

function sseEvents(text: string): { event: string; data: unknown }[] {
  return text
    .split('\n\n')
    .filter((b) => b.includes('event:'))
    .map((block) => {
      const event = /^event: (.*)$/m.exec(block)?.[1] ?? '';
      const data = block
        .split('\n')
        .filter((l) => l.startsWith('data: '))
        .map((l) => l.slice(6))
        .join('\n');
      return { event, data: JSON.parse(data) as unknown };
    });
}

describe('POST /api/questions', () => {
  it('классифицирует, сохраняет вопрос и отдаёт варианты с ценами', async () => {
    const res = await post('/api/questions', { text: 'Вернётся ли ко мне Саша?' });
    expect(res.status).toBe(201);
    const body = (await res.json()) as {
      question_id: string;
      classification: { topic: string; is_yes_no: boolean };
      options: { kind: string; sku: string; stars: number; free: boolean; has_credit: boolean }[];
    };
    expect(body.classification).toMatchObject({ topic: 'love', is_yes_no: true, house: 7 });
    expect(body.options).toEqual([
      { kind: 'yesno', sku: 'yesno_extra', stars: 15, free: true, has_credit: false },
      { kind: 'tarot3', sku: 'tarot3', stars: 25, free: false, has_credit: false },
      { kind: 'tarot5', sku: 'tarot_he_thinks', stars: 50, free: false, has_credit: false },
      { kind: 'horary', sku: 'horary1', stars: 75, free: false, has_credit: false },
    ]);
    const [q] = await t.db.select().from(questions).where(eq(questions.id, body.question_id));
    expect(q).toMatchObject({ userId: USER, normalized: okClassification.normalized_question });
    // классификатор учтён в service bucket
    const spend = await t.db
      .select()
      .from(llmSpendDaily)
      .where(eq(llmSpendDaily.bucket, 'service'));
    expect(spend[0]?.calls).toBe(1);
  });

  it('открытый вопрос не про любовь: без да/нет и «Что он думает»', async () => {
    llm.set({ json: { ...okClassification, topic: 'work', house: 10, is_yes_no: false } });
    const res = await post('/api/questions', { text: 'Что будет с работой?' });
    const body = (await res.json()) as { options: { kind: string }[] };
    expect(body.options.map((o) => o.kind)).toEqual(['tarot3', 'horary']);
  });

  it('запретная тема: 422 с текстом отказа, вопрос не сохраняется, в событии нет текста', async () => {
    llm.set({
      json: {
        ...okClassification,
        safety: 'forbidden',
        forbidden_topic: 'health',
        normalized_question: '',
      },
    });
    const res = await post('/api/questions', { text: 'Болит живот, что со мной?' });
    expect(res.status).toBe(422);
    const body = (await res.json()) as {
      error: { code: string };
      refusal: { title: string; paragraphs: string[] };
      crisis: boolean;
    };
    expect(body.error.code).toBe('safety_refused');
    expect(body.crisis).toBe(false);
    expect(body.refusal.paragraphs.join(' ')).toContain('врач');
    expect(await t.db.select().from(questions)).toHaveLength(0);
    const ev = await t.db.select().from(events).where(eq(events.name, 'safety_refusal'));
    expect(ev).toHaveLength(1);
    expect(ev[0]?.props).toEqual({ topic: 'health' });
    expect(JSON.stringify(ev)).not.toContain('живот');
  });

  it('кризис по правилам до LLM: телефон доверия и событие safety_crisis', async () => {
    const res = await post('/api/questions', { text: 'Я не хочу больше жить' });
    expect(res.status).toBe(422);
    const body = (await res.json()) as { crisis: boolean; refusal: { paragraphs: string[] } };
    expect(body.crisis).toBe(true);
    expect(body.refusal.paragraphs.join(' ')).toContain('8-800-2000-122');
    expect(llm.requests).toHaveLength(0);
    expect(await t.db.select().from(events).where(eq(events.name, 'safety_crisis'))).toHaveLength(
      1,
    );
  });

  it('классификатор недоступен: 503, вопрос не пропускаем', async () => {
    llm.set({ error: new LlmError('down', 'api') });
    const res = await post('/api/questions', { text: 'Вернётся ли он?' });
    expect(res.status).toBe(503);
    expect(await t.db.select().from(questions)).toHaveLength(0);
  });

  it('длина вопроса ограничена контрактом', async () => {
    expect((await post('/api/questions', { text: 'а'.repeat(501) })).status).toBe(400);
    expect((await post('/api/questions', { text: 'ну' })).status).toBe(400);
  });
});

describe('POST /api/readings: кредиты', () => {
  it('гонка двух запросов при балансе 1: ровно один успех и один 402', async () => {
    await grantCredits('tarot3', 1);
    const [a, b] = await Promise.all([
      post('/api/readings', { kind: 'tarot3', idempotency_key: 'race-key-aaaa' }),
      post('/api/readings', { kind: 'tarot3', idempotency_key: 'race-key-bbbb' }),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 402]);
    const failed = a.status === 402 ? a : b;
    expect(await failed.json()).toEqual({
      error: { code: 'payment_required', message: 'Нужна оплата' },
      sku: 'tarot3',
      invoice_url: null,
    });
    await services.runner.idle();
    expect(await getBalance(t.db, USER, 'tarot3')).toBe(0);
    expect(await t.db.select().from(readings)).toHaveLength(1);
  });

  it('повтор с тем же idempotency_key: тот же reading, баланс не меняется', async () => {
    await grantCredits('tarot3', 2);
    const body = { kind: 'tarot3', idempotency_key: 'same-key-1234' };
    const first = await post('/api/readings', body);
    expect(first.status).toBe(201);
    const [second, third] = await Promise.all([
      post('/api/readings', body),
      post('/api/readings', body),
    ]);
    expect(second.status).toBe(200);
    expect(third.status).toBe(200);
    const id = (await readingOf(first)).id;
    expect((await readingOf(second)).id).toBe(id);
    expect((await readingOf(third)).id).toBe(id);
    await services.runner.idle();
    expect(await getBalance(t.db, USER, 'tarot3')).toBe(1);
  });

  it('тот же ключ для другого вида: 409', async () => {
    await grantCredits('tarot3', 1);
    await grantCredits('tarot5', 1);
    await post('/api/readings', { kind: 'tarot3', idempotency_key: 'shared-key-1' });
    const res = await post('/api/readings', { kind: 'tarot5', idempotency_key: 'shared-key-1' });
    expect(res.status).toBe(409);
    await services.runner.idle();
  });

  it('без кредита: 402 и хук invoice_url', async () => {
    const invoiceUrl = vi.fn(async () => 'https://t.me/$invoice');
    services = { ...services, invoiceUrl };
    app = createApp({ db: t.db, logger, auth: { devUserId: USER }, services });
    const res = await post('/api/readings', { kind: 'tarot5', idempotency_key: 'no-credit-1' });
    expect(res.status).toBe(402);
    expect(await res.json()).toMatchObject({
      sku: 'tarot_he_thinks',
      invoice_url: 'https://t.me/$invoice',
    });
    expect(invoiceUrl).toHaveBeenCalledWith(USER, 'tarot_he_thinks');
    expect(await t.db.select().from(readings)).toHaveLength(0);
  });

  it('успешная генерация: карты в input, разобранный output, расход записан', async () => {
    await grantCredits('tarot3', 1);
    const qid = await insertQuestion({ is_yes_no: false, topic: 'work' });
    const res = await post('/api/readings', {
      kind: 'tarot3',
      question_id: qid,
      idempotency_key: 'ok-reading-1',
    });
    expect(res.status).toBe(201);
    const created = await readingOf(res);
    expect(created).toMatchObject({ status: 'pending', source: 'credit', kind: 'tarot3' });
    expect((created.input.cards as unknown[]).length).toBe(3);
    await services.runner.idle();
    const done = await readingOf(await get(`/api/readings/${created.id}`));
    expect(done.status).toBe('done');
    expect(done.output).toEqual({
      title: 'Всё сложится',
      paragraphs: ['Первый абзац про карты.', 'Второй абзац с выводом.'],
      advice: 'Сделай маленький шаг сегодня.',
      quote: 'Маленький шаг тоже движение.',
    });
    // вопрос пошёл в промпт, карты из input
    const req = llm.requests.at(-1)!;
    expect(req.user).toContain('Вернётся ли Саша?');
    const [row] = await t.db.select().from(readings).where(eq(readings.id, created.id));
    expect(row).toMatchObject({ tokensIn: 1000, tokensOut: 500, model: 'claude-haiku-5-5' });
    expect(Number(row?.costUsd)).toBeCloseTo(0.00035, 6);
    const [spend] = await t.db.select().from(llmSpendDaily).where(eq(llmSpendDaily.bucket, 'paid'));
    expect(spend?.calls).toBe(1);
  });

  it('вопрос не подходит к раскладу: 400', async () => {
    await grantCredits('yesno', 1);
    const qid = await insertQuestion({ is_yes_no: false });
    const res = await post('/api/readings', {
      kind: 'yesno',
      question_id: qid,
      idempotency_key: 'not-yes-no-1',
    });
    expect(res.status).toBe(400);
  });

  it('упавшая генерация возвращает кредит и зовёт админов', async () => {
    await grantCredits('tarot3', 1);
    llm.set({ text: READING_TEXT, failAfterChunks: 2 });
    const res = await post('/api/readings', { kind: 'tarot3', idempotency_key: 'fail-reading-1' });
    const id = (await readingOf(res)).id;
    expect(await getBalance(t.db, USER, 'tarot3')).toBe(0);
    await services.runner.idle();
    const r = await readingOf(await get(`/api/readings/${id}`));
    expect(r.status).toBe('failed');
    expect(await getBalance(t.db, USER, 'tarot3')).toBe(1);
    const ledger = await t.db.select().from(creditLedger).where(eq(creditLedger.readingId, id));
    expect(ledger.map((l) => [l.reason, l.delta]).sort()).toEqual([
      ['consume', -1],
      ['refund_failed', 1],
    ]);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify.mock.calls[0]?.[0]).toContain(id);
    expect(await t.db.select().from(events).where(eq(events.name, 'reading_failed'))).toHaveLength(
      1,
    );
  });

  it('обрезанный по max_tokens ответ: failed и возврат', async () => {
    await grantCredits('tarot5', 1);
    llm.set({ error: new LlmError('LLM output truncated', 'truncated') });
    const id = (
      await readingOf(
        await post('/api/readings', { kind: 'tarot5', idempotency_key: 'truncated-1' }),
      )
    ).id;
    await services.runner.idle();
    expect((await readingOf(await get(`/api/readings/${id}`))).status).toBe('failed');
    expect(await getBalance(t.db, USER, 'tarot5')).toBe(1);
  });
});

describe('POST /api/readings: бесплатное', () => {
  it('да/нет: первый за сутки бесплатный, второй требует кредит', async () => {
    const first = await post('/api/readings', { kind: 'yesno', idempotency_key: 'yesno-free-1' });
    expect(first.status).toBe(201);
    const r = await readingOf(first);
    expect(r.source).toBe('free');
    const second = await post('/api/readings', { kind: 'yesno', idempotency_key: 'yesno-free-2' });
    expect(second.status).toBe(402);
    expect(((await second.json()) as { sku: string }).sku).toBe('yesno_extra');
    await grantCredits('yesno', 1);
    const third = await post('/api/readings', { kind: 'yesno', idempotency_key: 'yesno-free-3' });
    expect((await readingOf(third)).source).toBe('credit');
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

describe('GET /api/daily', () => {
  it('одна карта за локальные сутки даже при гонке', async () => {
    const [a, b, c] = await Promise.all([get('/api/daily'), get('/api/daily'), get('/api/daily')]);
    const ids = await Promise.all(
      [a, b, c].map(async (r) => ((await r.json()) as { reading: { id: string } }).reading.id),
    );
    expect(new Set(ids).size).toBe(1);
    expect(await t.db.select().from(dailyCards)).toHaveLength(1);
    expect(await t.db.select().from(readings).where(eq(readings.kind, 'daily_card'))).toHaveLength(
      1,
    );
    await services.runner.idle();
    const again = (await (await get('/api/daily')).json()) as {
      local_date: string;
      reading: ReadingJson;
    };
    expect(again.reading).toMatchObject({ id: ids[0], status: 'done', source: 'free' });
    expect(again.local_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect((again.reading.input.cards as unknown[]).length).toBe(1);
  });

  it('local_date в таймзоне пользователя', async () => {
    await t.db.update(users).set({ tz: 'Pacific/Kiritimati' }).where(eq(users.id, USER));
    const body = (await (await get('/api/daily')).json()) as { local_date: string };
    const expected = new Intl.DateTimeFormat('en-CA', { timeZone: 'Pacific/Kiritimati' }).format(
      new Date(),
    );
    expect(body.local_date).toBe(expected);
    await services.runner.idle();
  });
});

describe('GET /api/readings/:id/stream', () => {
  it('подключение к завершённому reading сразу отдаёт done', async () => {
    const id = (
      await readingOf(
        await post('/api/readings', { kind: 'yesno', idempotency_key: 'stream-done-1' }),
      )
    ).id;
    await services.runner.idle();
    const res = await get(`/api/readings/${id}/stream`);
    expect(res.headers.get('content-type')).toContain('text/event-stream');
    const evs = sseEvents(await readSse(res));
    expect(evs.map((e) => e.event)).toEqual(['cards', 'done']);
    expect((evs[1]?.data as { reading: ReadingJson }).reading.output?.title).toBe('Всё сложится');
  });

  it('подключение посреди генерации: накопленный текст, затем дельты и done', async () => {
    const gated = new GatedLlm('# Тест\nПервый ', 'абзац.\n## Совет\nДа.');
    llm.set(gated);
    await grantCredits('tarot3', 1);
    const id = (
      await readingOf(
        await post('/api/readings', { kind: 'tarot3', idempotency_key: 'stream-mid-1' }),
      )
    ).id;
    // ждём, пока runner отдаст первую часть в шину
    for (let i = 0; i < 100; i++) {
      const [row] = await t.db
        .select({ s: readings.status })
        .from(readings)
        .where(eq(readings.id, id));
      if (row?.s === 'generating') break;
      await new Promise((r) => setTimeout(r, 20));
    }
    await new Promise((r) => setTimeout(r, 50));
    const res = await get(`/api/readings/${id}/stream`);
    const textPromise = readSse(
      res,
      (s) => s.includes('event: done') || s.includes('event: error'),
    );
    await new Promise((r) => setTimeout(r, 300));
    gated.release();
    const evs = sseEvents(await textPromise);
    expect(evs[0]?.event).toBe('cards');
    const deltas = evs
      .filter((e) => e.event === 'delta')
      .map((e) => (e.data as { text: string }).text);
    expect(deltas[0]).toBe('# Тест\nПервый ');
    expect(deltas.join('')).toBe('# Тест\nПервый абзац.\n## Совет\nДа.');
    expect(evs.at(-1)?.event).toBe('done');
    await services.runner.idle();
  });

  it('упавший reading отдаёт error', async () => {
    await grantCredits('tarot3', 1);
    llm.set({ error: new LlmError('down', 'api') });
    const id = (
      await readingOf(
        await post('/api/readings', { kind: 'tarot3', idempotency_key: 'stream-fail-1' }),
      )
    ).id;
    await services.runner.idle();
    const evs = sseEvents(await readSse(await get(`/api/readings/${id}/stream`)));
    expect(evs.map((e) => e.event)).toEqual(['cards', 'error']);
  });
});

describe('чтение и история', () => {
  it('чужой reading: 404, кривой id: 404', async () => {
    await upsertUser(t.db, { id: 200, first_name: 'Другая' }, null);
    const [other] = await t.db
      .insert(readings)
      .values({ userId: 200, kind: 'tarot3', source: 'credit', status: 'done', input: {} })
      .returning({ id: readings.id });
    expect((await get(`/api/readings/${other!.id}`)).status).toBe(404);
    expect((await get(`/api/readings/${other!.id}/stream`)).status).toBe(404);
    expect((await get('/api/readings/not-a-uuid')).status).toBe(404);
  });

  it('курсорная пагинация, фильтр по kind', async () => {
    const base = Date.UTC(2026, 10, 1);
    await t.db.insert(readings).values(
      Array.from({ length: 5 }, (_, i) => ({
        userId: USER,
        kind: i % 2 === 0 ? ('tarot3' as const) : ('yesno' as const),
        source: 'credit',
        status: 'done',
        input: { n: i },
        createdAt: new Date(base + i * 1000),
      })),
    );
    const p1 = (await (await get('/api/readings?limit=2')).json()) as {
      items: ReadingJson[];
      next_cursor: string | null;
    };
    expect(p1.items.map((r) => r.input.n)).toEqual([4, 3]);
    expect(p1.next_cursor).toBeTruthy();
    const p2 = (await (
      await get(`/api/readings?limit=2&cursor=${p1.next_cursor}`)
    ).json()) as typeof p1;
    expect(p2.items.map((r) => r.input.n)).toEqual([2, 1]);
    const p3 = (await (
      await get(`/api/readings?limit=2&cursor=${p2.next_cursor}`)
    ).json()) as typeof p1;
    expect(p3.items.map((r) => r.input.n)).toEqual([0]);
    expect(p3.next_cursor).toBeNull();
    const tarot = (await (await get('/api/readings?kind=tarot3')).json()) as typeof p1;
    expect(tarot.items.map((r) => r.input.n)).toEqual([4, 2, 0]);
    expect((await get('/api/readings?cursor=bad')).status).toBe(400);
  });

  it('не прошедшей онбординг расклады недоступны', async () => {
    await t.db.update(users).set({ onboardedAt: null }).where(eq(users.id, USER));
    expect((await get('/api/daily')).status).toBe(403);
    expect(
      (await post('/api/readings', { kind: 'tarot3', idempotency_key: 'not-onb-1' })).status,
    ).toBe(403);
  });
});

describe('GET /api/me', () => {
  it('балансы и флаги бесплатных лимитов', async () => {
    await grantCredits('tarot3', 2);
    let me = (await (await get('/api/me')).json()) as {
      balances: Record<string, number>;
      limits: Record<string, unknown>;
    };
    expect(me.balances).toEqual({ tarot3: 2 });
    expect(me.limits).toEqual({
      daily_card: true,
      yesno_free: true,
      matrix_portrait: true,
      free_generations_left: 5,
    });
    await get('/api/daily');
    await post('/api/readings', { kind: 'yesno', idempotency_key: 'me-yesno-1' });
    await services.runner.idle();
    me = (await (await get('/api/me')).json()) as typeof me;
    expect(me.limits).toEqual({
      daily_card: false,
      yesno_free: false,
      matrix_portrait: true,
      free_generations_left: 3,
    });
  });
});

describe('ledger', () => {
  it('баланс считается только из ledger', async () => {
    await grantCredits('horary', 3);
    await t.db
      .insert(creditLedger)
      .values({ userId: USER, creditKind: 'horary', delta: -1, reason: 'consume' });
    const [row] = await t.db
      .select({ s: sql<string>`sum(${creditLedger.delta})` })
      .from(creditLedger)
      .where(and(eq(creditLedger.userId, USER), eq(creditLedger.creditKind, 'horary')));
    expect(Number(row?.s)).toBe(2);
    expect(await getBalance(t.db, USER, 'horary')).toBe(2);
  });
});
