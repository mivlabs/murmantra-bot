import { describe, expect, it } from 'vitest';
import { pluralRu } from './ru';
import { estimateTiming, houseRank, modalityRank } from './timing';

describe('estimateTiming', () => {
  it('angular + cardinal → days', () => {
    expect(estimateTiming(3.4, 1, 'aries')).toMatchObject({
      unit: 'days',
      low: 3,
      high: 4,
      approximate: true,
      text_ru: 'ориентировочно 3–4 дня',
    });
  });

  it('angular + mutable or succedent + cardinal → weeks', () => {
    expect(estimateTiming(5, 10, 'gemini')).toMatchObject({
      unit: 'weeks',
      text_ru: 'ориентировочно 5–6 недель',
    });
    expect(estimateTiming(1.2, 2, 'cancer').text_ru).toBe('ориентировочно 1–2 недели');
  });

  it('succedent + fixed and slower → months (capped, no years)', () => {
    expect(estimateTiming(7.5, 11, 'leo')).toMatchObject({ unit: 'months', low: 7, high: 8 });
    expect(estimateTiming(20.5, 12, 'scorpio').text_ru).toBe('ориентировочно 20–21 месяц');
  });

  it('less than a degree still gives 1–2 units', () => {
    expect(estimateTiming(0.3, 4, 'libra').text_ru).toBe('ориентировочно 1–2 дня');
  });

  it('ranks houses and modalities', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(houseRank)).toEqual([
      0, 1, 2, 0, 1, 2, 0, 1, 2, 0, 1, 2,
    ]);
    expect(modalityRank('capricorn')).toBe(0);
    expect(modalityRank('pisces')).toBe(1);
    expect(modalityRank('aquarius')).toBe(2);
  });
});

describe('pluralRu', () => {
  const f = ['день', 'дня', 'дней'] as const;
  it.each([
    [1, 'день'],
    [2, 'дня'],
    [4, 'дня'],
    [5, 'дней'],
    [11, 'дней'],
    [12, 'дней'],
    [21, 'день'],
    [22, 'дня'],
    [112, 'дней'],
  ])('%i → %s', (n, form) => expect(pluralRu(n, f)).toBe(form));
});
