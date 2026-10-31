import { describe, expect, it } from 'vitest';
import { ApiError, OnboardingRequest, PatchMeRequest } from './index';

describe('OnboardingRequest', () => {
  it('принимает имя и дату, обрезает пробелы', () => {
    const r = OnboardingRequest.parse({ display_name: '  Маша ', birth_date: '1990-05-17' });
    expect(r.display_name).toBe('Маша');
  });
  it('отклоняет пустое и длинное имя, кривую дату', () => {
    expect(OnboardingRequest.safeParse({ display_name: ' ', birth_date: '1990-05-17' }).success).toBe(false);
    expect(OnboardingRequest.safeParse({ display_name: 'a'.repeat(41), birth_date: '1990-05-17' }).success).toBe(false);
    expect(OnboardingRequest.safeParse({ display_name: 'Маша', birth_date: '17.05.1990' }).success).toBe(false);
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
    expect(ApiError.safeParse({ error: { code: 'unauthorized', message: 'x' } }).success).toBe(true);
  });
});
