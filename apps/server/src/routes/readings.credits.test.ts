import { eq } from 'drizzle-orm';
import { creditLedger, events, llmSpendDaily, readings } from '../db/schema';
import { LlmError } from '../llm/types';
import { getBalance } from '../modules/credits/credits';
import { READING_TEXT } from '../test/llm';
import { describe, expect, it, vi } from 'vitest';
import {
  USER,
  t,
  post,
  get,
  readingOf,
  llm,
  notify,
  services,
  useServices,
  grantCredits,
  insertQuestion,
} from '../test/readings-harness';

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
      // Покупок ещё не было: талон предлагает стартовый набор.
      sku: 'tarot3_start',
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
    useServices({ ...services, invoiceUrl });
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
    // Баланс сразу после POST не проверяем: на быстрой БД возврат успевает раньше. Списание
    // видно по журналу ниже (consume -1 и refund_failed +1).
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
