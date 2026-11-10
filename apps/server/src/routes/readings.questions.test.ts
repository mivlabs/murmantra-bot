import { eq } from 'drizzle-orm';
import { events, llmSpendDaily, questions } from '../db/schema';
import { LlmError } from '../llm/types';
import { describe, expect, it } from 'vitest';
import { USER, t, okClassification, post, llm } from '../test/readings-harness';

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
    ]);
    // хорар пока не создаётся через POST /readings (кусок 17), поэтому не предлагаем
    expect(body.options.map((o) => o.kind)).not.toContain('horary');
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
    expect(body.options.map((o) => o.kind)).toEqual(['tarot3']);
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
