/**
 * Сутки пользовательницы (docs/business-processes.md 1: «сутки» в её таймзоне, `me.tz`).
 * Бесплатные лимиты считает сервер, клиенту нужно только знать, когда перезапросить `/me`
 * и как подписать дату.
 */

import { fill, S } from './text';

const MONTHS = [
  'января',
  'февраля',
  'марта',
  'апреля',
  'мая',
  'июня',
  'июля',
  'августа',
  'сентября',
  'октября',
  'ноября',
  'декабря',
] as const;
const WEEKDAYS = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'] as const;
const WEEKDAY_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export interface ZonedParts {
  year: number;
  /** 1–12. */
  month: number;
  day: number;
  /** 0 = воскресенье. */
  weekday: number;
  hour: number;
  minute: number;
  second: number;
}

/** Время в таймзоне `tz`. Неизвестная таймзона → локальное время устройства. */
export function zonedParts(now: Date, tz?: string): ZonedParts {
  try {
    const fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      weekday: 'short',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
      hourCycle: 'h23',
    });
    const get = (type: Intl.DateTimeFormatPartTypes) =>
      fmt.formatToParts(now).find((p) => p.type === type)?.value ?? '';
    return {
      year: Number(get('year')),
      month: Number(get('month')),
      day: Number(get('day')),
      weekday: Math.max(0, WEEKDAY_EN.indexOf(get('weekday'))),
      hour: Number(get('hour')) % 24,
      minute: Number(get('minute')),
      second: Number(get('second')),
    };
  } catch {
    return {
      year: now.getFullYear(),
      month: now.getMonth() + 1,
      day: now.getDate(),
      weekday: now.getDay(),
      hour: now.getHours(),
      minute: now.getMinutes(),
      second: now.getSeconds(),
    };
  }
}

/** Миллисекунды до следующей полуночи в `tz` (плюс небольшой запас, чтобы сервер точно сменил сутки). */
export function msUntilNextDay(now: Date, tz?: string, slackMs = 5_000): number {
  const p = zonedParts(now, tz);
  const passed = ((p.hour * 60 + p.minute) * 60 + p.second) * 1000 + now.getMilliseconds();
  return Math.max(1_000, 86_400_000 - passed) + slackMs;
}

/** Приветствие по времени суток: «Доброе утро, Маша». Без имени просто «Доброе утро». */
export function greeting(hour: number, name?: string | null): string {
  const tpl =
    hour < 5
      ? S.home.greeting_night
      : hour < 12
        ? S.home.greeting_morning
        : hour < 18
          ? S.home.greeting_day
          : S.home.greeting_evening;
  const n = name?.trim();
  return n ? fill(tpl, { name: n }) : tpl.replace(/,\s*\{name\}/, '');
}

/** «17 ноября» по ISO-дате листка (`YYYY-MM-DD`). Не дата → пустая строка. */
export function dateLabel(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return '';
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1] ?? ''}`;
}

/** «17 ноября» по моменту времени в поясе пользователя. Не дата → пустая строка. */
export function dateOfInstant(iso: string, tz?: string): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return '';
  const p = zonedParts(at, tz);
  return `${p.day} ${MONTHS[p.month - 1] ?? ''}`;
}

/** «10 ноября · вт». */
export function dayLabel(p: Pick<ZonedParts, 'day' | 'month' | 'weekday'>): string {
  return `${p.day} ${MONTHS[p.month - 1] ?? ''} · ${WEEKDAYS[p.weekday] ?? ''}`;
}

/** Дата для истории: «сегодня», «вчера», «7 ноября», с годом, если не текущий. */
export function historyDate(iso: string, now: Date, tz?: string): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return '';
  const a = zonedParts(at, tz);
  const n = zonedParts(now, tz);
  const dayIndex = (p: ZonedParts) => Date.UTC(p.year, p.month - 1, p.day) / 86_400_000;
  const diff = dayIndex(n) - dayIndex(a);
  if (diff === 0) return 'сегодня';
  if (diff === 1) return 'вчера';
  const base = `${a.day} ${MONTHS[a.month - 1] ?? ''}`;
  return a.year === n.year ? base : `${base} ${a.year}`;
}
