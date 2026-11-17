import type { QuestionResponse } from '@ezokot/contracts';
import { describe, expect, it } from 'vitest';
import { ApiRequestError } from '../../api/client';
import {
  askButton,
  askStepFromError,
  defaultOption,
  optionViews,
  questionsWord,
  YESNO_NOT_FIT,
} from './flow';

const res = (options: QuestionResponse['options']): QuestionResponse => ({
  question_id: '00000000-0000-4000-8000-000000000001',
  classification: { normalized_question: 'q', topic: 'love', house: 7, is_yes_no: true },
  options,
});

const refusal = { title: 'Тут остановимся', paragraphs: ['Тепло.'], advice: '', quote: '' };

describe('askStepFromError', () => {
  it('422 отказ: текст отказа и флаг кризиса', () => {
    const err = new ApiRequestError(422, 'safety_refused', 'Не гадаю', { refusal, crisis: true });
    expect(askStepFromError(err)).toEqual({
      step: 'refused',
      message: 'Не гадаю',
      refusal,
      crisis: true,
    });
  });
  it('422 без текста → refusal null, не кризис', () => {
    const err = new ApiRequestError(422, 'safety_refused', 'Не гадаю');
    expect(askStepFromError(err)).toMatchObject({ refusal: null, crisis: false });
  });
  it('сеть → error', () => {
    const err = new ApiRequestError(0, 'network', 'Нет связи');
    expect(askStepFromError(err).step).toBe('error');
  });
});

describe('optionViews', () => {
  it('одна карта первой, цены с сервера, звёзды без варианта сервера недоступны', () => {
    const v = optionViews(
      res([
        { kind: 'tarot3', sku: 'tarot3', stars: 25, free: false, has_credit: true },
        { kind: 'yesno', sku: null, stars: 0, free: true, has_credit: false },
        { kind: 'tarot5', sku: 'tarot_he_thinks', stars: 50, free: false, has_credit: false },
      ]),
      { tarot3: 2, horary: 2 },
      75,
    );
    expect(v.map((o) => [o.kind, o.stars, o.free, o.credits, o.premium, o.available])).toEqual([
      ['yesno', 0, true, 0, false, true],
      ['tarot3', 25, false, 2, false, true],
      ['tarot5', 50, false, 0, false, true],
      ['horary', 75, false, 2, true, false],
    ]);
    expect(defaultOption(v)).toBe('yesno');
  });
  it('звёзды из вариантов сервера: цена сервера, доступны, последними', () => {
    const v = optionViews(
      res([
        { kind: 'horary', sku: 'horary1', stars: 80, free: false, has_credit: true },
        { kind: 'tarot3', sku: 'tarot3', stars: 25, free: false, has_credit: false },
      ]),
      {},
      75,
    );
    expect(v.map((o) => [o.kind, o.stars, o.credits, o.premium, o.available])).toEqual([
      ['yesno', 0, 0, false, false],
      ['tarot3', 25, 0, false, true],
      ['horary', 80, 1, true, true],
    ]);
    expect(defaultOption(v)).toBe('tarot3');
  });
  it('одной карты нет у сервера: строка неактивна и объясняет почему', () => {
    const opts = res([
      { kind: 'tarot3', sku: 'tarot3', stars: 25, free: false, has_credit: false },
    ]);
    expect(optionViews(opts, {}, 75, false)[0]).toMatchObject({
      kind: 'yesno',
      available: false,
      subtitle: 'Сегодня карта уже ответила. Следующая бесплатная завтра.',
    });
    expect(optionViews(opts, {}, 75, true)[0]).toMatchObject({
      kind: 'yesno',
      available: false,
      subtitle: YESNO_NOT_FIT,
    });
  });
  it('has_credit с сервера важнее устаревшего /me', () => {
    const v = optionViews(
      res([{ kind: 'tarot3', sku: 'tarot3', stars: 25, free: false, has_credit: true }]),
      {},
      75,
    );
    expect(v.find((o) => o.kind === 'tarot3')?.credits).toBe(1);
  });
});

describe('подписи', () => {
  it('склонение вопросов', () => {
    expect([1, 2, 5, 11, 21, 22].map(questionsWord)).toEqual([
      '1 вопрос',
      '2 вопроса',
      '5 вопросов',
      '11 вопросов',
      '21 вопрос',
      '22 вопроса',
    ]);
  });
  it('кнопка: бесплатно, из запаса, цена', () => {
    const base = {
      kind: 'tarot3' as const,
      title: '',
      subtitle: '',
      stars: 25,
      free: false,
      credits: 0,
      premium: false,
      available: true,
    };
    expect(askButton(base)).toMatchObject({ label: 'Спросить', price: 25 });
    expect(askButton({ ...base, credits: 2 })).toEqual({
      label: 'Спросить',
      price: 'из запаса',
      note: 'Спишем один расклад · останется 1',
    });
    expect(askButton({ ...base, free: true })).toMatchObject({ price: 'бесплатно' });
    expect(askButton({ ...base, premium: true, stars: 75 })).toMatchObject({
      label: 'Спросить звёзды',
      price: 75,
    });
  });
});
