import { AstroError } from '../astro/errors';

export interface LocalDateTime {
  y: number;
  m: number;
  d: number;
  hh: number;
  mm: number;
}

/** Смещение пояса `tz` от UTC в минутах на момент `utcMs` (с историей по базе IANA). */
export function tzOffsetMinutes(utcMs: number, tz: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(utcMs));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour'),
    get('minute'),
    get('second'),
  );
  return Math.round((asUtc - Math.floor(utcMs / 1000) * 1000) / 60000);
}

/**
 * Местное время рождения в поясе города → момент UTC. Учитывает исторические смещения
 * (декретное и летнее время СССР есть в базе IANA). В час перевода стрелок берётся первое
 * из двух возможных значений, в «пропавший» час сдвиг пояса до перевода.
 */
export function localToUtc(local: LocalDateTime, tz: string): Date {
  const { y, m, d, hh, mm } = local;
  const wall = Date.UTC(y, m - 1, d, hh, mm);
  if (Number.isNaN(wall)) throw new AstroError('invalid_input', 'invalid local time');
  let t: number;
  try {
    t = wall - tzOffsetMinutes(wall, tz) * 60000;
    t = wall - tzOffsetMinutes(t, tz) * 60000;
  } catch {
    throw new AstroError('invalid_input', 'unknown time zone');
  }
  return new Date(t);
}
