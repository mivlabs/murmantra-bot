import { planetPosition } from '../astro/planets';
import { norm360, signOf, type Sign } from '../astro/zodiac';
import { OMENS, type Omen } from './omens.ru';

/**
 * Листок отрывного календаря: всё, что печатается на дне, кроме карты. Чистые функции от
 * локальной даты `YYYY-MM-DD`: номер листа в году, день недели, фаза Луны, знак Солнца, примета.
 * Небо считаем на полдень UTC этой даты: фаза за сутки меняется на ~12°, для листка этого хватает,
 * а результат не зависит от таймзоны и часа запроса.
 */

export const MOON_PHASES = [
  'new',
  'waxing_crescent',
  'first_quarter',
  'waxing_gibbous',
  'full',
  'waning_gibbous',
  'last_quarter',
  'waning_crescent',
] as const;
export type MoonPhase = (typeof MOON_PHASES)[number];

export interface MoonInfo {
  phase: MoonPhase;
  /** Элонгация Луны от Солнца, [0, 360): 0 новолуние, 180 полнолуние. */
  elongation: number;
  /** Освещённая доля диска, 0..1. */
  illumination: number;
  /** «Луна растёт». */
  label_ru: string;
  /** «первая четверть». */
  detail_ru: string;
  /** Ближайшее из двух событий впереди: полнолуние или новолуние. */
  next: { kind: 'full' | 'new'; days: number; text_ru: string };
}

export interface Almanac {
  /** Локальная дата листка, `YYYY-MM-DD`. */
  date: string;
  year: number;
  /** 1–12. */
  month: number;
  day: number;
  /** 0 = воскресенье. */
  weekday: number;
  month_ru: string;
  weekday_ru: string;
  /** Номер листа в году, с 1. */
  day_of_year: number;
  days_in_year: number;
  days_to_new_year: number;
  moon: MoonInfo;
  sun: { sign: Sign; text_ru: string };
  omen: string;
}

export const MONTHS_RU = [
  'январь',
  'февраль',
  'март',
  'апрель',
  'май',
  'июнь',
  'июль',
  'август',
  'сентябрь',
  'октябрь',
  'ноябрь',
  'декабрь',
] as const;

export const MONTHS_GENITIVE_RU = [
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

export const WEEKDAYS_RU = [
  'воскресенье',
  'понедельник',
  'вторник',
  'среда',
  'четверг',
  'пятница',
  'суббота',
] as const;

/** «Солнце в …»: знак в предложном падеже. */
const SIGN_PREPOSITIONAL_RU: Readonly<Record<Sign, string>> = {
  aries: 'Овне',
  taurus: 'Тельце',
  gemini: 'Близнецах',
  cancer: 'Раке',
  leo: 'Льве',
  virgo: 'Деве',
  libra: 'Весах',
  scorpio: 'Скорпионе',
  sagittarius: 'Стрельце',
  capricorn: 'Козероге',
  aquarius: 'Водолее',
  pisces: 'Рыбах',
};

const PHASE_TEXT: Readonly<Record<MoonPhase, { label: string; detail: string }>> = {
  new: { label: 'Новолуние', detail: 'луна прячется' },
  waxing_crescent: { label: 'Луна растёт', detail: 'молодой серп' },
  first_quarter: { label: 'Луна растёт', detail: 'первая четверть' },
  waxing_gibbous: { label: 'Луна растёт', detail: 'почти полная' },
  full: { label: 'Полнолуние', detail: 'луна в полной силе' },
  waning_gibbous: { label: 'Луна убывает', detail: 'после полнолуния' },
  last_quarter: { label: 'Луна убывает', detail: 'последняя четверть' },
  waning_crescent: { label: 'Луна убывает', detail: 'старый серп' },
};

/** Половина ширины «точных» фаз (новолуние, четверти, полнолуние): ±12° это примерно сутки. */
const EXACT_HALF_WIDTH = 12;

export class AlmanacError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AlmanacError';
  }
}

interface Ymd {
  year: number;
  month: number;
  day: number;
}

export function parseIsoDate(date: string): Ymd {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) throw new AlmanacError(`Дата в формате ГГГГ-ММ-ДД: ${date}`);
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const t = new Date(Date.UTC(year, month - 1, day));
  if (t.getUTCFullYear() !== year || t.getUTCMonth() !== month - 1 || t.getUTCDate() !== day) {
    throw new AlmanacError(`Такой даты нет: ${date}`);
  }
  return { year, month, day };
}

const DAY_MS = 86_400_000;
const noonUtc = ({ year, month, day }: Ymd) => Date.UTC(year, month - 1, day, 12);
const pad = (n: number) => String(n).padStart(2, '0');

/** Дата со сдвигом на `days` суток: `shiftIsoDate('2026-03-01', -1) === '2026-02-28'`. */
export function shiftIsoDate(date: string, days: number): string {
  const t = new Date(noonUtc(parseIsoDate(date)) + days * DAY_MS);
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

export function moonPhaseOf(elongation: number): MoonPhase {
  const e = norm360(elongation);
  const near = (center: number) => Math.abs(((e - center + 540) % 360) - 180) <= EXACT_HALF_WIDTH;
  if (near(0)) return 'new';
  if (near(90)) return 'first_quarter';
  if (near(180)) return 'full';
  if (near(270)) return 'last_quarter';
  if (e < 90) return 'waxing_crescent';
  if (e < 180) return 'waxing_gibbous';
  if (e < 270) return 'waning_gibbous';
  return 'waning_crescent';
}

function elongationAt(ms: number): number {
  const at = new Date(ms);
  return norm360(planetPosition('moon', at).lon - planetPosition('sun', at).lon);
}

/** «7 дней», «1 день», «3 дня». */
export function daysRu(n: number): string {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return `${n} дней`;
  if (b === 1) return `${n} день`;
  if (b >= 2 && b <= 4) return `${n} дня`;
  return `${n} дней`;
}

function nextMoonEvent(noon: number, elongation: number): MoonInfo['next'] {
  const phase = moonPhaseOf(elongation);
  if (phase === 'full') return { kind: 'full', days: 0, text_ru: 'сегодня полнолуние' };
  if (phase === 'new') return { kind: 'new', days: 0, text_ru: 'сегодня новолуние' };
  const kind = elongation < 180 ? 'full' : 'new';
  const target = kind === 'full' ? 180 : 360;
  // Идём по суткам, пока элонгация не перейдёт цель: синодический месяц 29.5 суток, цикл короткий.
  let days = 0;
  let prev = elongation;
  for (let i = 1; i <= 16; i++) {
    const e = elongationAt(noon + i * DAY_MS);
    const cur = kind === 'new' && e < prev ? e + 360 : e;
    days = i;
    if (cur >= target) {
      // Ближе к цели вчерашний полдень или сегодняшний?
      if (target - prev < cur - target) days = i - 1;
      break;
    }
    prev = cur;
  }
  days = Math.max(1, days);
  return {
    kind,
    days,
    text_ru: `до ${kind === 'full' ? 'полнолуния' : 'новолуния'} ${daysRu(days)}`,
  };
}

export function moonInfo(date: string): MoonInfo {
  const noon = noonUtc(parseIsoDate(date));
  const elongation = elongationAt(noon);
  const phase = moonPhaseOf(elongation);
  const text = PHASE_TEXT[phase];
  return {
    phase,
    elongation: Math.round(elongation * 10) / 10,
    illumination: Math.round(((1 - Math.cos((elongation * Math.PI) / 180)) / 2) * 100) / 100,
    label_ru: text.label,
    detail_ru: text.detail,
    next: nextMoonEvent(noon, elongation),
  };
}

const isColdMonth = (month: number) => month >= 11 || month <= 3;

/** Приметы, которые уместны в этом месяце. */
export function omensFor(month: number): readonly Omen[] {
  const cold = isColdMonth(month);
  return OMENS.filter((o) => o.season === 'any' || (o.season === 'cold') === cold);
}

/**
 * Примета на дату: одна и та же для всех в этот день, вчерашняя не повторяется (шаг взаимно
 * прост с длиной списка, так что соседние дни берут разные строки).
 */
export function omenFor(date: string): string {
  const { year, month, day } = parseIsoDate(date);
  const list = omensFor(month);
  const dayNumber = Math.floor(Date.UTC(year, month - 1, day) / DAY_MS);
  const step = list.length % 7 === 0 ? 11 : 7;
  return list[(((dayNumber * step) % list.length) + list.length) % list.length]!.text;
}

export function buildAlmanac(date: string): Almanac {
  const ymd = parseIsoDate(date);
  const { year, month, day } = ymd;
  const start = Date.UTC(year, 0, 1);
  const dayOfYear = Math.round((Date.UTC(year, month - 1, day) - start) / DAY_MS) + 1;
  const daysInYear = isLeap(year) ? 366 : 365;
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  const sign = signOf(planetPosition('sun', new Date(noonUtc(ymd))).lon);
  return {
    date,
    year,
    month,
    day,
    weekday,
    month_ru: MONTHS_RU[month - 1]!,
    weekday_ru: WEEKDAYS_RU[weekday]!,
    day_of_year: dayOfYear,
    days_in_year: daysInYear,
    days_to_new_year: daysInYear - dayOfYear + 1,
    moon: moonInfo(date),
    sun: { sign, text_ru: `Солнце в ${SIGN_PREPOSITIONAL_RU[sign]}` },
    omen: omenFor(date),
  };
}

export { OMENS, type Omen, type OmenSeason } from './omens.ru';
