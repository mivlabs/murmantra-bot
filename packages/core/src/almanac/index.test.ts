import { describe, expect, it } from 'vitest';
import {
  AlmanacError,
  buildAlmanac,
  daysRu,
  moonInfo,
  omenFor,
  omensFor,
  parseIsoDate,
  shiftIsoDate,
  skyEventOn,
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
  it('ноябрь 2026: первая четверть 17-го, полнолуние 24-го, новолуние 9 декабря', () => {
    const q = moonInfo('2026-11-17', { tz: 'Europe/Moscow' });
    expect(q).toMatchObject({
      phase: 'first_quarter',
      label_ru: 'Луна растёт',
      detail_ru: 'первая четверть',
    });
    expect(q.next).toEqual({ kind: 'full', days: 7, text_ru: 'до полнолуния 7 дней' });
    expect(q.illumination).toBeCloseTo(0.5, 1);
    // Точная фаза держится один день: накануне и назавтра обычная растущая луна.
    expect(moonInfo('2026-11-16', { tz: 'Europe/Moscow' }).phase).toBe('waxing_crescent');
    expect(moonInfo('2026-11-18', { tz: 'Europe/Moscow' }).phase).toBe('waxing_gibbous');

    expect(moonInfo('2026-11-23', { tz: 'Europe/Moscow' }).next).toEqual({
      kind: 'full',
      days: 1,
      text_ru: 'завтра полнолуние',
    });
    const full = moonInfo('2026-11-24', { tz: 'Europe/Moscow' });
    expect(full.phase).toBe('full');
    expect(full.label_ru).toBe('Полнолуние');
    expect(full.next).toEqual({ kind: 'full', days: 0, text_ru: 'сегодня полнолуние' });
    expect(full.illumination).toBeGreaterThan(0.97);

    const waning = moonInfo('2026-11-26', { tz: 'Europe/Moscow' });
    expect(waning.label_ru).toBe('Луна убывает');
    expect(waning.next.kind).toBe('new');

    expect(moonInfo('2026-12-09', { tz: 'Europe/Moscow' }).next.text_ru).toBe('сегодня новолуние');
  });

  it('контрольные даты первого сезона (astronomy-engine, московское время)', () => {
    const control: [string, 'new_moon' | 'full_moon', string][] = [
      ['2026-11-24', 'full_moon', 'gemini'],
      ['2026-12-09', 'new_moon', 'sagittarius'],
      ['2026-12-24', 'full_moon', 'cancer'],
      ['2027-01-07', 'new_moon', 'capricorn'],
      ['2027-01-22', 'full_moon', 'leo'],
      ['2027-02-06', 'new_moon', 'aquarius'],
      ['2027-02-21', 'full_moon', 'virgo'],
      ['2027-03-08', 'new_moon', 'pisces'],
      ['2027-03-22', 'full_moon', 'libra'],
    ];
    for (const [date, kind, sign] of control) {
      const e = skyEventOn(date, { tz: 'Europe/Moscow' });
      expect([date, e?.kind, e?.sign]).toEqual([date, kind, sign]);
      expect(skyEventOn(shiftIsoDate(date, -1), { tz: 'Europe/Moscow' })).toBeNull();
      expect(skyEventOn(shiftIsoDate(date, 1), { tz: 'Europe/Moscow' })).toBeNull();
    }
  });

  it('событие живёт в часовом поясе: новолуние 7 января в 23:25 по Москве в Екатеринбурге уже 8-го', () => {
    expect(skyEventOn('2027-01-07', { tz: 'Europe/Moscow' })?.kind).toBe('new_moon');
    expect(skyEventOn('2027-01-07', { tz: 'Asia/Yekaterinburg' })).toBeNull();
    expect(skyEventOn('2027-01-08', { tz: 'Asia/Yekaterinburg' })?.kind).toBe('new_moon');
    // Незнакомый пояс не роняет листок: считаем по UTC.
    expect(buildAlmanac('2027-01-07', { tz: 'Mars/Olympus' }).date).toBe('2027-01-07');
  });

  it('за год 24–26 событий, новолуния и полнолуния чередуются через 13–16 суток', () => {
    let date = '2026-01-01';
    const events: { kind: string; index: number }[] = [];
    for (let i = 0; i < 365; i++) {
      const e = skyEventOn(date);
      if (e) events.push({ kind: e.kind, index: i });
      date = shiftIsoDate(date, 1);
    }
    expect(events.length).toBeGreaterThanOrEqual(24);
    expect(events.length).toBeLessThanOrEqual(26);
    for (let i = 1; i < events.length; i++) {
      expect(events[i]!.kind).not.toBe(events[i - 1]!.kind);
      const gap = events[i]!.index - events[i - 1]!.index;
      expect(gap).toBeGreaterThanOrEqual(13);
      expect(gap).toBeLessThanOrEqual(16);
    }
  });

  it('отсчёт убывает на день за день и сходится с самим событием', () => {
    let date = '2026-11-01';
    let prev: { kind: string; days: number } | null = null;
    for (let i = 0; i < 60; i++) {
      const m = moonInfo(date);
      expect(m.next.days).toBeLessThanOrEqual(16);
      const target = skyEventOn(shiftIsoDate(date, m.next.days));
      expect(target?.kind).toBe(m.next.kind === 'full' ? 'full_moon' : 'new_moon');
      if (prev && prev.days > 0) expect(prev.days - m.next.days).toBe(1);
      prev = m.next;
      date = shiftIsoDate(date, 1);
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

describe('красные дни', () => {
  it('воскресенье или событие неба', () => {
    const sunday = buildAlmanac('2026-11-22', { tz: 'Europe/Moscow' });
    expect(sunday.weekday).toBe(0);
    expect(sunday.red).toBe(true);
    const tuesday = buildAlmanac('2026-11-17', { tz: 'Europe/Moscow' });
    expect(tuesday.event).toBeNull();
    expect(tuesday.red).toBe(false);
    const full = buildAlmanac('2026-11-24', { tz: 'Europe/Moscow' });
    expect(full.event).toMatchObject({ kind: 'full_moon', title_ru: 'Полнолуние в Близнецах' });
    expect(full.event?.text_ru).toContain('Луна в полной силе');
    expect(full.red).toBe(true);
    expect(buildAlmanac('2026-12-09', { tz: 'Europe/Moscow' }).event?.title_ru).toBe(
      'Новолуние в Стрельце',
    );
  });
});

describe('примета дня', () => {
  it('именной день народного календаря берётся из списка', () => {
    expect(omenFor('2027-01-07')).toBe('Иней на Рождество: к урожайному году.');
    expect(omenFor('2026-01-07')).toBe(omenFor('2027-01-07'));
  });

  it('одна на день, детерминирована, внутри сезона не повторяется', () => {
    expect(omenFor('2026-11-17')).toBe(omenFor('2026-11-17'));
    for (const [from, days, season] of [
      ['2026-12-01', 90, 'winter'],
      ['2027-03-01', 92, 'spring'],
      ['2027-06-01', 92, 'summer'],
      ['2026-09-01', 91, 'autumn'],
    ] as const) {
      const seen: string[] = [];
      let date: string = from;
      for (let i = 0; i < days; i++) {
        seen.push(omenFor(date));
        date = shiftIsoDate(date, 1);
      }
      // Повтор возможен, только когда пул сезона короче самого сезона (весной 88 примет на 92 дня).
      expect(new Set(seen).size).toBeGreaterThanOrEqual(
        Math.min(seen.length, omensFor(season).length),
      );
      for (let i = 1; i < seen.length; i++) expect(seen[i]).not.toBe(seen[i - 1]);
    }
  });

  it('сезонные приметы не уходят в чужой сезон', () => {
    const winter = new Set(omensFor('winter'));
    const summer = new Set(omensFor('summer'));
    expect(winter.size).toBeGreaterThanOrEqual(80);
    expect([...winter].some((t) => !summer.has(t))).toBe(true);
    for (let i = 0; i < 28; i++) {
      const date = shiftIsoDate('2027-02-01', i);
      const omen = omenFor(date);
      expect(omen.length).toBeGreaterThan(8);
    }
  });

  it('в приметах нет запретных тем', () => {
    const all = [
      ...omensFor('winter'),
      ...omensFor('spring'),
      ...omensFor('summer'),
      ...omensFor('autumn'),
    ];
    for (const t of all) expect(t).not.toMatch(/смерт|умр|болезн|покойник|похорон/i);
  });
});
