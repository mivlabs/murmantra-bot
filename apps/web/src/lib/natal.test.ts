import type { NatalChartResponse } from '@ezokot/contracts';
import { describe, expect, it } from 'vitest';
import { bigThree, natalRows, parseTime, signOfLon } from './natal';

const chart = (asc: number | null): NatalChartResponse => ({
  moment_utc: '1985-06-12T06:40:00.000Z',
  time_known: asc !== null,
  city: { id: 1, name_ru: 'Москва', tz: 'Europe/Moscow' },
  house_system: asc !== null ? 'placidus' : null,
  asc,
  mc: asc !== null ? 40.5 : null,
  cusps: null,
  points: [
    { id: 'sun', lon: 81.2, sign: 'gemini', degree_in_sign: 21.2, house: 10, retrograde: false },
    { id: 'moon', lon: 200, sign: 'libra', degree_in_sign: 20, house: 3, retrograde: false },
    { id: 'node', lon: 50, sign: 'taurus', degree_in_sign: 20, house: 9, retrograde: true },
  ],
  aspects: [],
});

describe('натал во фронте', () => {
  it('большая тройка: асцендент только со временем', () => {
    expect(bigThree(chart(145.66))).toEqual([
      { title: 'Солнце', sign: 'Близнецы' },
      { title: 'Луна', sign: 'Весы' },
      { title: 'Асцендент', sign: 'Лев' },
    ]);
    expect(bigThree(chart(null))).toHaveLength(2);
  });
  it('строки таблицы: русские имена, градус, узел без R', () => {
    const rows = natalRows(chart(145.66));
    expect(rows[0]).toMatchObject({
      name: 'Солнце',
      sign: 'Близнецы',
      degree: '21°12′',
      house: 10,
    });
    expect(rows[2]?.retrograde).toBe(false);
  });
  it('знак по долготе', () => {
    expect(signOfLon(359.5)).toEqual({ sign: 'Рыбы', degree: '29°30′' });
  });
  it('время', () => {
    expect(parseTime('9:05')).toBe('09:05');
    expect(parseTime('23:59')).toBe('23:59');
    expect(parseTime('24:00')).toBeNull();
    expect(parseTime('')).toBeNull();
  });
});
