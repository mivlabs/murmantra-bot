import { describe, expect, it } from 'vitest';
import {
  ApiError,
  CreateOrderRequest,
  CreateReadingRequest,
  OnboardingRequest,
  PatchMeRequest,
  QUESTION_MAX,
  QuestionRequest,
} from './index';

describe('OnboardingRequest', () => {
  it('принимает имя и дату, обрезает пробелы', () => {
    const r = OnboardingRequest.parse({ display_name: '  Маша ', birth_date: '1990-05-17' });
    expect(r.display_name).toBe('Маша');
  });
  it('отклоняет пустое и длинное имя, кривую дату', () => {
    expect(
      OnboardingRequest.safeParse({ display_name: ' ', birth_date: '1990-05-17' }).success,
    ).toBe(false);
    expect(
      OnboardingRequest.safeParse({ display_name: 'a'.repeat(41), birth_date: '1990-05-17' })
        .success,
    ).toBe(false);
    expect(
      OnboardingRequest.safeParse({ display_name: 'Маша', birth_date: '17.05.1990' }).success,
    ).toBe(false);
  });
});

describe('PatchMeRequest', () => {
  it('push_hour только 6–12', () => {
    expect(PatchMeRequest.safeParse({ push_hour: 5 }).success).toBe(false);
    expect(PatchMeRequest.safeParse({ push_hour: 13 }).success).toBe(false);
    expect(PatchMeRequest.safeParse({ push_hour: 9 }).success).toBe(true);
  });
  it('неизвестные поля запрещены', () => {
    expect(PatchMeRequest.safeParse({ is_admin: true }).success).toBe(false);
  });
});

describe('ApiError', () => {
  it('разбирает формат ошибки', () => {
    expect(ApiError.safeParse({ error: { code: 'unauthorized', message: 'x' } }).success).toBe(
      true,
    );
  });
});

describe('QuestionRequest', () => {
  it('обрезает пробелы и держит лимиты длины', () => {
    expect(QuestionRequest.parse({ text: '  Вернётся ли он?  ' }).text).toBe('Вернётся ли он?');
    expect(QuestionRequest.safeParse({ text: 'ну' }).success).toBe(false);
    expect(QuestionRequest.safeParse({ text: 'а'.repeat(QUESTION_MAX + 1) }).success).toBe(false);
    expect(QuestionRequest.safeParse({ text: 'а'.repeat(QUESTION_MAX) }).success).toBe(true);
  });
});

describe('CreateReadingRequest', () => {
  const key = 'abcDEF12-_';
  const ok = (body: unknown) => CreateReadingRequest.safeParse(body).success;
  it('принимает только виды MVP', () => {
    expect(ok({ kind: 'tarot3', idempotency_key: key })).toBe(true);
    expect(ok({ kind: 'horary', idempotency_key: key })).toBe(true);
    expect(
      ok({
        kind: 'compat_full',
        idempotency_key: key,
        pair_id: '0b9e3f7a-1c2d-4e5f-8a9b-0c1d2e3f4a5b',
      }),
    ).toBe(true);
    expect(ok({ kind: 'compat_teaser', idempotency_key: key })).toBe(false);
    expect(ok({ kind: 'daily_card', idempotency_key: key })).toBe(false);
  });
  it('idempotency_key обязателен и проверяется', () => {
    expect(ok({ kind: 'tarot3' })).toBe(false);
    expect(ok({ kind: 'tarot3', idempotency_key: 'short' })).toBe(false);
    expect(ok({ kind: 'tarot3', idempotency_key: 'с пробелом и кириллицей' })).toBe(false);
  });
  it('источник и цену с клиента не принимает', () => {
    expect(ok({ kind: 'tarot3', idempotency_key: key, source: 'free' })).toBe(false);
  });
});

describe('CreateOrderRequest', () => {
  const ok = (body: unknown) => CreateOrderRequest.safeParse(body).success;
  it('принимает только SKU каталога', () => {
    expect(ok({ sku: 'horary3' })).toBe(true);
    expect(ok({ sku: 'week_unlimited' })).toBe(false);
    expect(ok({})).toBe(false);
  });
  it('цену и количество с клиента не принимает', () => {
    expect(ok({ sku: 'tarot3', stars: 1 })).toBe(false);
  });
});
