import { describe, expect, it } from 'vitest';
import {
  AlmanacError,
  buildAlmanac,
  daysRu,
  moonInfo,
  moonPhaseOf,
  omenFor,
  omensFor,
  OMENS,
  parseIsoDate,
  shiftIsoDate,
} from './index';

describe('листок календаря', () => {
  it('17 ноября 2026: лист 321 из 365, до Нового года 45 дней, вторник', () => {
    const a = buildAlmanac('2026-11-17');
    expect(a).toMatchObject({
      year: 2026,
      month: 11,
      day: 17,
      weekday: 2,
      month_ru: 'ноябрь',
      weekday_ru: 'вторник',
      day_of_year: 321,
      days_in_year: 365,
      days_to_new_year: 45,
    });
    expect(a.sun).toEqual({ sign: 'scorpio', text_ru: 'Солнце в Скорпионе' });
  });

  it('границы года и високосный год', () => {
    expect(buildAlmanac('2026-01-01')).toMatchObject({ day_of_year: 1, days_to_new_year: 365 });
    expect(buildAlmanac('2026-12-31')).toMatchObject({ day_of_year: 365, days_to_new_year: 1 });
    expect(buildAlmanac('2024-12-31')).toMatchObject({ day_of_year: 366, days_in_year: 366 });
    expect(buildAlmanac('2024-02-29')).toMatchObject({ day_of_year: 60, weekday_ru: 'четверг' });
  });

  it('знак Солнца меняется в свои даты', () => {
    expect(buildAlmanac('2026-03-19').sun.sign).toBe('pisces');
    expect(buildAlmanac('2026-03-21').sun.sign).toBe('aries');
    expect(buildAlmanac('2026-06-22').sun.text_ru).toBe('Солнце в Раке');
    expect(buildAlmanac('2026-12-25').sun.text_ru).toBe('Солнце в Козероге');
  });

  it('кривая дата: ошибка, а не тихий сдвиг', () => {
    expect(() => parseIsoDate('2026-02-30')).toThrow(AlmanacError);
    expect(() => parseIsoDate('17.11.2026')).toThrow(AlmanacError);
    expect(() => buildAlmanac('2026-13-01')).toThrow(AlmanacError);
  });

  it('shiftIsoDate ходит через границы месяца и года', () => {
    expect(shiftIsoDate('2026-03-01', -1)).toBe('2026-02-28');
    expect(shiftIsoDate('2024-03-01', -1)).toBe('2024-02-29');
    expect(shiftIsoDate('2026-01-01', -1)).toBe('2025-12-31');
    expect(shiftIsoDate('2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('Луна', () => {
  it('фаза по элонгации: точные фазы шириной ±12°', () => {
    expect(moonPhaseOf(0)).toBe('new');
    expect(moonPhaseOf(355)).toBe('new');
    expect(moonPhaseOf(13)).toBe('waxing_crescent');
    expect(moonPhaseOf(90)).toBe('first_quarter');
    expect(moonPhaseOf(120)).toBe('waxing_gibbous');
    expect(moonPhaseOf(180)).toBe('full');
    expect(moonPhaseOf(200)).toBe('waning_gibbous');
    expect(moonPhaseOf(270)).toBe('last_quarter');
    expect(moonPhaseOf(300)).toBe('waning_crescent');
    expect(moonPhaseOf(-10)).toBe('new');
  });

  it('ноябрь 2026: первая четверть 17-го, полнолуние 24-го, новолуние 9 декабря', () => {
    const q = moonInfo('2026-11-17');
    expect(q).toMatchObject({
      phase: 'first_quarter',
      label_ru: 'Луна растёт',
      detail_ru: 'первая четверть',
    });
    expect(q.next).toEqual({ kind: 'full', days: 7, text_ru: 'до полнолуния 7 дней' });
    expect(q.illumination).toBeCloseTo(0.5, 1);

    const full = moonInfo('2026-11-24');
    expect(full.phase).toBe('full');
    expect(full.next).toEqual({ kind: 'full', days: 0, text_ru: 'сегодня полнолуние' });
    expect(full.illumination).toBeGreaterThan(0.97);

    const waning = moonInfo('2026-11-26');
    expect(waning.label_ru).toBe('Луна убывает');
    expect(waning.next.kind).toBe('new');

    expect(moonInfo('2026-12-09').next.text_ru).toBe('сегодня новолуние');
  });

  it('счётчик до события убывает на день за день и не бывает нулём вне самого события', () => {
    let prev: { kind: string; days: number } | null = null;
    for (let i = 0; i < 60; i++) {
      const m = moonInfo(shiftIsoDate('2026-11-01', i));
      const exact = m.phase === 'full' || m.phase === 'new';
      if (!exact) expect(m.next.days).toBeGreaterThanOrEqual(1);
      expect(m.next.days).toBeLessThanOrEqual(16);
      if (prev && prev.kind === m.next.kind && !exact && prev.days > 1) {
        expect(prev.days - m.next.days).toBeGreaterThanOrEqual(0);
        expect(prev.days - m.next.days).toBeLessThanOrEqual(2);
      }
      prev = exact ? null : m.next;
    }
  });

  it('склонение дней', () => {
    expect([1, 2, 5, 11, 14, 21, 22].map(daysRu)).toEqual([
      '1 день',
      '2 дня',
      '5 дней',
      '11 дней',
      '14 дней',
      '21 день',
      '22 дня',
    ]);
  });
});

describe('приметы', () => {
  it('зимой нет дождя, летом нет мороза', () => {
    expect(omensFor(1).some((o) => o.season === 'warm')).toBe(false);
    expect(omensFor(7).some((o) => o.season === 'cold')).toBe(false);
    expect(omensFor(1).length).toBeGreaterThan(20);
    expect(omensFor(7).length).toBeGreaterThan(20);
  });

  it('примета одна на дату, соседние дни не повторяются', () => {
    expect(omenFor('2026-11-17')).toBe(omenFor('2026-11-17'));
    for (let i = 0; i < 400; i++) {
      const d = shiftIsoDate('2026-01-01', i);
      expect(omenFor(d)).not.toBe(omenFor(shiftIsoDate(d, 1)));
    }
  });

  it('за сезон показываются все приметы списка', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 31; i++) seen.add(omenFor(shiftIsoDate('2026-07-01', i)));
    expect(seen.size).toBe(Math.min(31, omensFor(7).length));
  });

  it('тексты короткие, с точкой, без запретных тем', () => {
    for (const o of OMENS) {
      expect(o.text.length).toBeLessThanOrEqual(64);
      expect(o.text.endsWith('.')).toBe(true);
      expect(o.text).not.toMatch(/болезн|смерт|беремен|деньг|умр|хвор/i);
    }
    expect(new Set(OMENS.map((o) => o.text)).size).toBe(OMENS.length);
  });
});
