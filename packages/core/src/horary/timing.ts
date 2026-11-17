import type { Sign } from '../astro/zodiac';
import { pluralRu } from './ru';

export type TimeUnit = 'days' | 'weeks' | 'months';

export interface Timing {
  /** Градусы относительного движения до точного аспекта. */
  degrees: number;
  unit: TimeUnit;
  low: number;
  high: number;
  /** Всегда true: срок по градусам ориентировочный. */
  approximate: true;
  /** Готовая строка для `HoraryInput.timing`: «ориентировочно 3–4 недели». */
  text_ru: string;
}

const CARDINAL = new Set<Sign>(['aries', 'cancer', 'libra', 'capricorn']);
const FIXED = new Set<Sign>(['taurus', 'leo', 'scorpio', 'aquarius']);
const UNITS: readonly TimeUnit[] = ['days', 'weeks', 'months'];
const UNIT_FORMS: Readonly<Record<TimeUnit, readonly [string, string, string]>> = {
  days: ['день', 'дня', 'дней'],
  weeks: ['неделя', 'недели', 'недель'],
  months: ['месяц', 'месяца', 'месяцев'],
};

/** 0 угловой, 1 последующий, 2 падающий. */
export function houseRank(house: number): number {
  const r = (house - 1) % 3;
  return r === 0 ? 0 : r === 1 ? 1 : 2;
}

/** 0 кардинальный, 1 мутабельный, 2 фиксированный. */
export function modalityRank(sign: Sign): number {
  return CARDINAL.has(sign) ? 0 : FIXED.has(sign) ? 2 : 1;
}

/**
 * Срок по градусам до совершения. Единица по дому и знаку быстрой планеты пары:
 * сумма рангов 0 → дни, 1 → недели, 2 и больше → месяцы (годы не даём).
 * Число единиц = градусы, диапазон от округления вниз до округления вверх (минимум 1–2).
 */
export function estimateTiming(degrees: number, house: number, sign: Sign): Timing {
  const unit = UNITS[Math.min(2, houseRank(house) + modalityRank(sign))]!;
  const low = Math.max(1, Math.floor(degrees));
  const high = Math.max(low + 1, Math.ceil(degrees));
  return {
    degrees,
    unit,
    low,
    high,
    approximate: true,
    text_ru: `ориентировочно ${low}–${high} ${pluralRu(high, UNIT_FORMS[unit])}`,
  };
}
