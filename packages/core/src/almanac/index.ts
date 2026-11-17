import { planetPosition } from '../astro/planets';
import { norm360, signOf, type Sign } from '../astro/zodiac';
import { SIGN_IN_RU } from '../horary/ru';
import almanacContent from './almanac.ru.json';
import eventsContent from './events.ru.json';

/**
 * Листок отрывного календаря: всё, что печатается на дне, кроме карты. Чистые функции от
 * местной даты `YYYY-MM-DD` и часового пояса: номер листа в году, день недели, фаза Луны, знак
 * Солнца, примета, событие неба. Небо считаем на местный полдень: событие (новолуние, полнолуние,
 * четверть) попадает на ту местную дату, на которую приходится его точный момент.
 *
 * Тексты (приметы, подписи фаз, события) лежат рядом в `almanac.ru.json` и `events.ru.json`:
 * это контент реконцепта «Личный альманах», код их только подставляет.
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

export type SkyEventKind = 'new_moon' | 'full_moon';

export interface SkyEvent {
  kind: SkyEventKind;
  /** Знак, в котором Луна в момент события. */
  sign: Sign;
  /** «Полнолуние в Близнецах». */
  title_ru: string;
  /** Одна-две фразы на листок. */
  text_ru: string;
}

export interface Almanac {
  /** Местная дата листка, `YYYY-MM-DD`. */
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
  /** Событие неба в этот день (новолуние, полнолуние); null в обычный день. */
  event: SkyEvent | null;
  /** Красный день календаря: воскресенье или событие неба. */
  red: boolean;
}

export interface AlmanacOptions {
  /** Часовой пояс IANA, в котором живёт листок. По умолчанию UTC. */
  tz?: string;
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

/** Смещение пояса от UTC в мс на момент `utcMs`. Незнакомый пояс считаем UTC. */
function tzOffsetMs(tz: string, utcMs: number): number {
  try {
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
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
    const wall = Date.UTC(
      get('year'),
      get('month') - 1,
      get('day'),
      get('hour'),
      get('minute'),
      get('second'),
    );
    return wall - Math.floor(utcMs / 1000) * 1000;
  } catch {
    return 0;
  }
}

/** Местный полдень даты в мс UTC. */
function localNoon(ymd: Ymd, tz: string | undefined): number {
  const guess = noonUtc(ymd);
  return tz ? guess - tzOffsetMs(tz, guess) : guess;
}

/** Дата со сдвигом на `days` суток: `shiftIsoDate('2026-03-01', -1) === '2026-02-28'`. */
export function shiftIsoDate(date: string, days: number): string {
  const t = new Date(noonUtc(parseIsoDate(date)) + days * DAY_MS);
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

// ---------- Луна ----------

function elongationAt(ms: number): number {
  const at = new Date(ms);
  return norm360(planetPosition('moon', at).lon - planetPosition('sun', at).lon);
}

/** Знаковая разница углов `to - from` в (-180, 180]. */
const signedDiff = (to: number, from: number) => ((to - from + 540) % 360) - 180;

const EXACT_PHASES = [
  ['new', 0],
  ['first_quarter', 90],
  ['full', 180],
  ['last_quarter', 270],
] as const;
type ExactPhase = (typeof EXACT_PHASES)[number][0];

/**
 * Точная фаза на сутки вокруг полудня `noon`: полдень этого дня ближе к моменту фазы, чем соседние,
 * то есть момент попадает на эту дату. Возвращает фазу и её точный момент (линейная интерполяция
 * по скорости за двое суток: ошибка минуты, для знака Луны хватает).
 */
function exactPhaseAt(noon: number, elongation: number): { phase: ExactPhase; at: number } | null {
  for (const [phase, target] of EXACT_PHASES) {
    const diff = signedDiff(target, elongation);
    // За сутки элонгация уходит на 11–14°: дальше 8° этот полдень точно не ближайший.
    if (Math.abs(diff) > 8) continue;
    const before = elongationAt(noon - DAY_MS);
    const after = elongationAt(noon + DAY_MS);
    const d = Math.abs(diff);
    if (d > Math.abs(signedDiff(target, before)) || d >= Math.abs(signedDiff(target, after))) {
      continue;
    }
    const ratePerMs = signedDiff(after, before) / (2 * DAY_MS);
    return { phase, at: noon + diff / ratePerMs };
  }
  return null;
}

function quadrantPhase(elongation: number): MoonPhase {
  const e = norm360(elongation);
  if (e < 90) return 'waxing_crescent';
  if (e < 180) return 'waxing_gibbous';
  if (e < 270) return 'waning_gibbous';
  return 'waning_crescent';
}

/** «7 дней», «1 день», «3 дня». */
export function daysRu(n: number): string {
  const forms = eventsContent.sky_line.days_plural;
  const a = Math.abs(n) % 100;
  const b = a % 10;
  const form =
    a > 10 && a < 20 ? forms.many : b === 1 ? forms.one : b >= 2 && b <= 4 ? forms.few : forms.many;
  return form.replace('{n}', String(n));
}

function nextMoonEvent(noon: number, today: ExactPhase | null): MoonInfo['next'] {
  const c = eventsContent.sky_line.countdown;
  if (today === 'full') return { kind: 'full', days: 0, text_ru: c.today_full };
  if (today === 'new') return { kind: 'new', days: 0, text_ru: c.today_new };
  // Идём по суткам до ближайшего события: синодический месяц 29.5 суток, цикл короткий.
  for (let i = 1; i <= 17; i++) {
    const at = noon + i * DAY_MS;
    const phase = exactPhaseAt(at, elongationAt(at))?.phase;
    if (phase !== 'full' && phase !== 'new') continue;
    const text =
      i === 1
        ? phase === 'full'
          ? c.tomorrow_full
          : c.tomorrow_new
        : (phase === 'full' ? c.to_full : c.to_new).replace('{days}', daysRu(i));
    return { kind: phase, days: i, text_ru: text };
  }
  throw new AlmanacError('не нашла ближайшее событие Луны');
}

interface MoonDay {
  info: MoonInfo;
  exact: { phase: ExactPhase; at: number } | null;
}

function moonDay(date: string, tz: string | undefined): MoonDay {
  const noon = localNoon(parseIsoDate(date), tz);
  const elongation = elongationAt(noon);
  const exact = exactPhaseAt(noon, elongation);
  const phase: MoonPhase = exact?.phase ?? quadrantPhase(elongation);
  const text = eventsContent.sky_line.moon_phases[phase];
  return {
    exact,
    info: {
      phase,
      elongation: Math.round(elongation * 10) / 10,
      illumination: Math.round(((1 - Math.cos((elongation * Math.PI) / 180)) / 2) * 100) / 100,
      label_ru: text.line1,
      detail_ru: text.line2,
      next: nextMoonEvent(noon, exact?.phase ?? null),
    },
  };
}

export function moonInfo(date: string, opts: AlmanacOptions = {}): MoonInfo {
  return moonDay(date, opts.tz).info;
}

function eventOf(exact: MoonDay['exact']): SkyEvent | null {
  if (!exact || (exact.phase !== 'new' && exact.phase !== 'full')) return null;
  const kind: SkyEventKind = exact.phase === 'new' ? 'new_moon' : 'full_moon';
  const sign = signOf(planetPosition('moon', new Date(exact.at)).lon);
  const c = eventsContent.astro[kind];
  return {
    kind,
    sign,
    title_ru: c.title.replace('{sign_in}', SIGN_IN_RU[sign]),
    text_ru: `${c.banner} ${c.by_sign[sign]}`,
  };
}

/** Событие неба на местную дату: новолуние или полнолуние, ровно один день на событие. */
export function skyEventOn(date: string, opts: AlmanacOptions = {}): SkyEvent | null {
  return eventOf(moonDay(date, opts.tz).exact);
}

/**
 * Точные моменты новолуний и полнолуний в окне `±days` суток вокруг `now`. Нужны там, где местную
 * дату события считает не этот код (SQL рассылки: `(момент at time zone tz)::date`).
 */
export function moonEventMoments(now: Date, days = 2): { kind: SkyEventKind; at: Date }[] {
  const base = Math.floor(now.getTime() / DAY_MS) * DAY_MS + DAY_MS / 2;
  const out: { kind: SkyEventKind; at: Date }[] = [];
  for (let i = -days; i <= days; i++) {
    const noon = base + i * DAY_MS;
    const exact = exactPhaseAt(noon, elongationAt(noon));
    if (exact?.phase === 'new') out.push({ kind: 'new_moon', at: new Date(exact.at) });
    if (exact?.phase === 'full') out.push({ kind: 'full_moon', at: new Date(exact.at) });
  }
  return out;
}

// ---------- Примета дня ----------

export type OmenSeason = 'winter' | 'spring' | 'summer' | 'autumn';

const FIXED_OMENS: Readonly<Record<string, string>> = almanacContent.fixed;
const OMEN_POOL: readonly { t: string; s: readonly string[] }[] = almanacContent.pool;

/** Сезон даты, дата его начала и «год сезона» (зима считается по году своего декабря). */
function seasonOf({ year, month }: Ymd): { season: OmenSeason; start: number; seed: string } {
  if (month === 12) return { season: 'winter', start: Date.UTC(year, 11, 1), seed: `${year}` };
  if (month <= 2) {
    return { season: 'winter', start: Date.UTC(year - 1, 11, 1), seed: `${year - 1}` };
  }
  const season: OmenSeason = month <= 5 ? 'spring' : month <= 8 ? 'summer' : 'autumn';
  const first = month <= 5 ? 2 : month <= 8 ? 5 : 8;
  return { season, start: Date.UTC(year, first, 1), seed: `${year}` };
}

function fnv(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Детерминированная перестановка (mulberry32 + Фишер-Йетс): один порядок на сезон года. */
function shuffled<T>(list: readonly T[], seed: number): T[] {
  let a = seed >>> 0;
  const next = (): number => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    const x = out[i] as T;
    out[i] = out[j] as T;
    out[j] = x;
  }
  return out;
}

/** Приметы пула, уместные в этом сезоне. */
export function omensFor(season: OmenSeason): string[] {
  return OMEN_POOL.filter((o) => o.s.includes(season) || o.s.includes('any')).map((o) => o.t);
}

/**
 * Примета на дату: одна на всех в этот день (общий слой листка, им делятся). Именной день
 * народного календаря берётся из `fixed`, иначе идём по перемешанному пулу сезона по номеру дня:
 * примета не повторяется, пока список не кончится.
 */
export function omenFor(date: string): string {
  const ymd = parseIsoDate(date);
  const fixed = FIXED_OMENS[`${pad(ymd.month)}-${pad(ymd.day)}`];
  if (fixed) return fixed;
  const { season, start, seed } = seasonOf(ymd);
  const list = shuffled(omensFor(season), fnv(`${seed}:${season}`));
  const dayInSeason = Math.round((Date.UTC(ymd.year, ymd.month - 1, ymd.day) - start) / DAY_MS);
  return list[dayInSeason % list.length] as string;
}

// ---------- Листок ----------

export function buildAlmanac(date: string, opts: AlmanacOptions = {}): Almanac {
  const ymd = parseIsoDate(date);
  const { year, month, day } = ymd;
  const start = Date.UTC(year, 0, 1);
  const dayOfYear = Math.round((Date.UTC(year, month - 1, day) - start) / DAY_MS) + 1;
  const daysInYear = isLeap(year) ? 366 : 365;
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  const sign = signOf(planetPosition('sun', new Date(localNoon(ymd, opts.tz))).lon);
  const moon = moonDay(date, opts.tz);
  const event = eventOf(moon.exact);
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
    moon: moon.info,
    sun: { sign, text_ru: eventsContent.sky_line.sun.replace('{sign_in}', SIGN_IN_RU[sign]) },
    omen: omenFor(date),
    event,
    red: weekday === 0 || event !== null,
  };
}
