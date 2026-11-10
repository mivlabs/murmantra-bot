import { describe, expect, it } from 'vitest';
import { dayLabel, greeting, historyDate, msUntilNextDay, zonedParts } from './day';

describe('greeting', () => {
  it('по времени суток и с именем строчными', () => {
    expect(greeting(3)).toBe('доброй ночи');
    expect(greeting(9, 'Маша')).toBe('доброе утро, маша');
    expect(greeting(12, ' ')).toBe('добрый день');
    expect(greeting(23, 'Аня')).toBe('добрый вечер, аня');
  });
});

describe('zonedParts / dayLabel', () => {
  it('считает дату в таймзоне пользовательницы, а не устройства', () => {
    // 22:30 UTC 10 ноября = 01:30 11 ноября в Москве (UTC+3)
    const at = new Date('2026-11-10T22:30:00Z');
    const p = zonedParts(at, 'Europe/Moscow');
    expect([p.day, p.month, p.hour, p.minute]).toEqual([11, 11, 1, 30]);
    expect(dayLabel(p)).toBe('11 ноября · ср');
  });
  it('неизвестная таймзона не роняет', () => {
    expect(zonedParts(new Date('2026-11-10T10:00:00Z'), 'Mars/Olympus').year).toBe(2026);
  });
});

describe('msUntilNextDay', () => {
  it('до полуночи в tz плюс запас', () => {
    const at = new Date('2026-11-10T20:00:00Z'); // 23:00 в Москве
    expect(msUntilNextDay(at, 'Europe/Moscow', 0)).toBe(3_600_000);
    expect(msUntilNextDay(at, 'Europe/Moscow')).toBe(3_605_000);
  });
});

describe('historyDate', () => {
  const now = new Date('2026-11-10T12:00:00Z');
  it('сегодня, вчера, дата и год', () => {
    expect(historyDate('2026-11-10T08:00:00Z', now, 'Europe/Moscow')).toBe('сегодня');
    expect(historyDate('2026-11-09T08:00:00Z', now, 'Europe/Moscow')).toBe('вчера');
    expect(historyDate('2026-11-02T08:00:00Z', now, 'Europe/Moscow')).toBe('2 ноября');
    expect(historyDate('2025-12-31T08:00:00Z', now, 'Europe/Moscow')).toBe('31 декабря 2025');
    expect(historyDate('not a date', now)).toBe('');
  });
  it('граница суток по таймзоне', () => {
    // 21:30 UTC 9 ноября = 00:30 10 ноября в Москве: это уже «сегодня»
    expect(historyDate('2026-11-09T21:30:00Z', now, 'Europe/Moscow')).toBe('сегодня');
  });
});
