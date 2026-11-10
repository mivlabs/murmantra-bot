import { MakeTime, SiderealTime, e_tilt } from 'astronomy-engine';
import { AstroError } from './errors';
import { assertValidDate } from './planets';
import { norm360 } from './zodiac';

/** Выше этой широты (по модулю) дома не строим: возвращаем `unsupported_latitude`. */
export const MAX_HOUSE_LATITUDE = 66;

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;

export interface Houses {
  /** Местное звёздное время (прямое восхождение MC), градусы. */
  armc: number;
  /** Истинный наклон эклиптики даты, градусы. */
  obliquity: number;
  asc: number;
  mc: number;
  /** Куспиды домов 1..12 (индекс 0 = дом 1 = ASC, индекс 9 = дом 10 = MC). */
  cusps: number[];
}

/** Истинный наклон эклиптики (с нутацией), градусы. */
export function trueObliquity(dateUtc: Date): number {
  return e_tilt(MakeTime(dateUtc)).tobl;
}

/** Местное видимое звёздное время в градусах (ARMC). Долгота восточная положительная. */
export function localSiderealDegrees(dateUtc: Date, lonDeg: number): number {
  return norm360(SiderealTime(MakeTime(dateUtc)) * 15 + lonDeg);
}

/**
 * Точка эклиптики на круге домов, который проходит через северную и южную точки горизонта
 * и пересекает экватор в прямом восхождении `ra` (полюс круга `pole`).
 * При pole = 0 это MC, при pole = широте и ra = ARMC + 90° это ASC.
 */
function eclipticOnHouseCircle(ra: number, pole: number, eps: number): number {
  const r = ra * RAD;
  const e = eps * RAD;
  return norm360(
    Math.atan2(Math.sin(r), Math.cos(r) * Math.cos(e) - Math.tan(pole * RAD) * Math.sin(e)) * DEG,
  );
}

/**
 * Куспиды Региомонтана по ARMC, наклону и широте без проверки широты.
 * Круги домов делят экватор на 30° от меридиана; полюс круга: tg φₙ = tg φ · sin(30°·k).
 */
export function regiomontanusCusps(armc: number, obliquity: number, lat: number): number[] {
  const tanLat = Math.tan(lat * RAD);
  const cusp = (offset: number) =>
    eclipticOnHouseCircle(
      armc + offset,
      Math.atan(tanLat * Math.sin(offset * RAD)) * DEG,
      obliquity,
    );
  // Восточная половина: дома 10, 11, 12, 1, 2, 3 (смещение по экватору 0..150°).
  const east = [0, 30, 60, 90, 120, 150].map(cusp);
  const [c10, c11, c12, c1, c2, c3] = east as [number, number, number, number, number, number];
  const opp = (x: number) => norm360(x + 180);
  return [c1, c2, c3, opp(c10), opp(c11), opp(c12), opp(c1), opp(c2), opp(c3), c10, c11, c12];
}

export function assertValidPlace(lat: number, lon: number): void {
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    throw new AstroError('invalid_input', 'lat must be within [-90, 90]');
  }
  if (!Number.isFinite(lon) || lon < -180 || lon > 180) {
    throw new AstroError('invalid_input', 'lon must be within [-180, 180]');
  }
}

/** ASC, MC и куспиды Региомонтана на момент и место. */
export function houses(dateUtc: Date, lat: number, lon: number): Houses {
  assertValidDate(dateUtc);
  assertValidPlace(lat, lon);
  if (Math.abs(lat) > MAX_HOUSE_LATITUDE) {
    throw new AstroError(
      'unsupported_latitude',
      `houses are not computed above ${MAX_HOUSE_LATITUDE}° latitude`,
    );
  }
  const armc = localSiderealDegrees(dateUtc, lon);
  const obliquity = trueObliquity(dateUtc);
  const cusps = regiomontanusCusps(armc, obliquity, lat);
  return { armc, obliquity, asc: cusps[0]!, mc: cusps[9]!, cusps };
}

/** Номер дома (1..12) для эклиптической долготы: от куспида дома включительно до следующего. */
export function houseOf(lon: number, cusps: readonly number[]): number {
  const x = norm360(lon);
  for (let i = 0; i < 12; i++) {
    const start = cusps[i]!;
    const span = norm360(cusps[(i + 1) % 12]! - start);
    if (norm360(x - start) < span) return i + 1;
  }
  /* v8 ignore next */
  return 12;
}
