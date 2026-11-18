import { Body, Ecliptic, GeoVector, MakeTime } from 'astronomy-engine';
import { AstroError } from './errors';
import { PLANET_IDS, norm360, type PlanetId } from './zodiac';

export interface PlanetPosition {
  /** Видимая геоцентрическая эклиптическая долгота, тропическая, истинная эклиптика и равноденствие даты, [0, 360). */
  lon: number;
  /** Эклиптическая широта, градусы. */
  lat: number;
  /** Скорость по долготе, градусы в сутки (численная производная). */
  speed: number;
  retrograde: boolean;
}

export type PlanetPositions = Readonly<Record<PlanetId, PlanetPosition>>;

const BODY: Readonly<Record<PlanetId, Body>> = {
  sun: Body.Sun,
  moon: Body.Moon,
  mercury: Body.Mercury,
  venus: Body.Venus,
  mars: Body.Mars,
  jupiter: Body.Jupiter,
  saturn: Body.Saturn,
};

/** Шаг центральной разности для скорости, сутки (1 час). */
const SPEED_STEP_DAYS = 1 / 24;
const DAY_MS = 86_400_000;

export function assertValidDate(dateUtc: Date): void {
  if (!(dateUtc instanceof Date) || Number.isNaN(dateUtc.getTime())) {
    throw new AstroError('invalid_input', 'dateUtc must be a valid Date');
  }
}

/**
 * `GeoVector(..., aberration = true)` даёт видимый геоцентрический вектор (световое время и аберрация)
 * в осях J2000 (EQJ), `Ecliptic` переводит его в истинную эклиптику даты (прецессия + нутация).
 */
function eclipticOfDate(body: Body, date: Date): { lon: number; lat: number } {
  const ecl = Ecliptic(GeoVector(body, MakeTime(date), true));
  return { lon: ecl.elon, lat: ecl.elat };
}

/** Разность долгот b − a в (−180, 180]. */
export function lonDelta(a: number, b: number): number {
  const d = norm360(b - a);
  return d > 180 ? d - 360 : d;
}

export function planetPosition(planet: PlanetId, dateUtc: Date): PlanetPosition {
  return bodyPosition(BODY[planet], dateUtc);
}

/** Положение любого тела astronomy-engine (натал берёт отсюда Уран, Нептун, Плутон). */
export function bodyPosition(body: Body, dateUtc: Date): PlanetPosition {
  assertValidDate(dateUtc);
  const t = dateUtc.getTime();
  const now = eclipticOfDate(body, dateUtc);
  const before = eclipticOfDate(body, new Date(t - SPEED_STEP_DAYS * DAY_MS));
  const after = eclipticOfDate(body, new Date(t + SPEED_STEP_DAYS * DAY_MS));
  const speed = lonDelta(before.lon, after.lon) / (2 * SPEED_STEP_DAYS);
  return { lon: norm360(now.lon), lat: now.lat, speed, retrograde: speed < 0 };
}

/** Положения планет септенера на момент `dateUtc`. */
export function planetPositions(dateUtc: Date): PlanetPositions {
  const out = {} as Record<PlanetId, PlanetPosition>;
  for (const id of PLANET_IDS) out[id] = planetPosition(id, dateUtc);
  return out;
}
