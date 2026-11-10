import type { QuestionResponse } from '@ezokot/contracts';
import { describe, expect, it } from 'vitest';
import { ApiRequestError } from '../../api/client';
import { stepFromError, yesNoOffer } from './flow';

const res = (options: QuestionResponse['options']): QuestionResponse => ({
  question_id: '00000000-0000-4000-8000-000000000001',
  classification: { normalized_question: 'q', topic: 'love', house: 7, is_yes_no: true },
  options,
});

describe('yesNoOffer', () => {
  it('берёт цену и флаги из варианта сервера', () => {
    const o = yesNoOffer(
      res([
        { kind: 'yesno', sku: 'yesno_extra', stars: 15, free: false, has_credit: true },
        { kind: 'tarot3', sku: 'tarot3', stars: 25, free: false, has_credit: false },
      ]),
    );
    expect(o).toEqual({
      questionId: '00000000-0000-4000-8000-000000000001',
      stars: 15,
      free: false,
      hasCredit: true,
    });
  });
  it('открытый вопрос без yesno → null', () => {
    expect(
      yesNoOffer(
        res([{ kind: 'tarot3', sku: 'tarot3', stars: 25, free: false, has_credit: false }]),
      ),
    ).toBeNull();
  });
});

describe('stepFromError', () => {
  it('402 → paywall с ссылкой на инвойс', () => {
    const err = new ApiRequestError(402, 'payment_required', 'Нужна оплата', {
      sku: 'yesno_extra',
      invoice_url: 'https://t.me/$abc',
    });
    expect(stepFromError(err, 15)).toEqual({
      step: 'paywall',
      stars: 15,
      sku: 'yesno_extra',
      invoiceUrl: 'https://t.me/$abc',
    });
  });
  it('402 без ссылки → paywall с null', () => {
    const err = new ApiRequestError(402, 'payment_required', 'x', { invoice_url: null });
    expect(stepFromError(err, 15)).toMatchObject({
      step: 'paywall',
      invoiceUrl: null,
      sku: 'yesno_extra',
    });
  });
  it('422 safety → отказ с текстом сервера', () => {
    const refusal = { title: 'Тут не помогу', paragraphs: ['Абзац'], advice: 'Совет', quote: 'Ц' };
    const err = new ApiRequestError(422, 'safety_refused', 'Не гадаю', { refusal, crisis: false });
    expect(stepFromError(err, 15)).toEqual({ step: 'refused', message: 'Не гадаю', refusal });
  });
  it('сеть → ошибка network', () => {
    const err = new ApiRequestError(0, 'network', 'Нет связи');
    expect(stepFromError(err, 15)).toEqual({
      step: 'error',
      error: { kind: 'network', message: 'Нет связи' },
    });
  });
});
