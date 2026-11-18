import { localSiderealDegrees, trueObliquity } from '../astro/houses';
import { norm360 } from '../astro/zodiac';

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;

/**
 * Выше этой широты Плацид не строится (часть точек эклиптики не восходит и не заходит),
 * поэтому там дома Порфирия. Граница как у хорара.
 */
export const PLACIDUS_MAX_LATITUDE = 66;

export type HouseSystem = 'placidus' | 'porphyry';

export interface NatalHouses {
  system: HouseSystem;
  asc: number;
  mc: number;
  /** Куспиды 1..12 (индекс 0 = ASC, индекс 9 = MC). */
  cusps: number[];
}

/** Долгота точки эклиптики с прямым восхождением `ra`. */
const lonFromRa = (ra: number, eps: number) =>
  norm360(Math.atan2(Math.sin(ra * RAD), Math.cos(ra * RAD) * Math.cos(eps * RAD)) * DEG);

/**
 * Асцендент: восходящая точка эклиптики. За полярным кругом (|φ| ≥ 90° − ε) формула может дать
 * десцендент; тогда, как в Swiss Ephemeris, разворачиваем его, чтобы ASC шёл после MC.
 */
export function ascendant(armc: number, eps: number, lat: number): number {
  const r = armc * RAD;
  const e = eps * RAD;
  const asc = norm360(
    Math.atan2(Math.cos(r), -(Math.sin(r) * Math.cos(e) + Math.tan(lat * RAD) * Math.sin(e))) * DEG,
  );
  if (Math.abs(lat) >= 90 - eps) {
    const ascMinusMc = norm360(asc - lonFromRa(armc, eps));
    if (ascMinusMc > 180) return norm360(asc + 180);
  }
  return asc;
}

/**
 * Куспид Плацида: точка эклиптики, которая прошла долю `f` своей полудуги. Над горизонтом
 * (дома 11, 12) от MC: RA = ARMC + f·(90° + AD); под горизонтом (дома 2, 3) от IC назад:
 * RA = ARMC + 180° − f·(90° − AD), где AD = asin(tg φ · tg δ). Решается итерацией по δ.
 */
function placidusCusp(armc: number, eps: number, lat: number, f: number, above: boolean): number {
  const tanLat = Math.tan(lat * RAD);
  const sinEps = Math.sin(eps * RAD);
  let lon = lonFromRa(above ? armc + f * 90 : armc + 180 - f * 90, eps);
  for (let i = 0; i < 50; i++) {
    const decl = Math.asin(sinEps * Math.sin(lon * RAD));
    const ad = Math.asin(Math.max(-1, Math.min(1, tanLat * Math.tan(decl)))) * DEG;
    const ra = above ? armc + f * (90 + ad) : armc + 180 - f * (90 - ad);
    const next = lonFromRa(ra, eps);
    const diff = Math.abs(norm360(next - lon + 180) - 180);
    lon = next;
    if (diff < 1e-9) break;
  }
  return lon;
}

const opp = (x: number) => norm360(x + 180);

function fromQuadrants(asc: number, mc: number, c11: number, c12: number, c2: number, c3: number) {
  return [asc, c2, c3, opp(mc), opp(c11), opp(c12), opp(asc), opp(c2), opp(c3), mc, c11, c12];
}

export function placidusCusps(armc: number, eps: number, lat: number): number[] {
  const asc = ascendant(armc, eps, lat);
  const mc = lonFromRa(armc, eps);
  return fromQuadrants(
    asc,
    mc,
    placidusCusp(armc, eps, lat, 1 / 3, true),
    placidusCusp(armc, eps, lat, 2 / 3, true),
    placidusCusp(armc, eps, lat, 2 / 3, false),
    placidusCusp(armc, eps, lat, 1 / 3, false),
  );
}

/** Порфирий: каждый квадрант между осями делится по эклиптике на три равные части. */
export function porphyryCusps(armc: number, eps: number, lat: number): number[] {
  const asc = ascendant(armc, eps, lat);
  const mc = lonFromRa(armc, eps);
  const q1 = norm360(asc - mc);
  const q2 = norm360(opp(mc) - asc);
  return fromQuadrants(
    asc,
    mc,
    norm360(mc + q1 / 3),
    norm360(mc + (2 * q1) / 3),
    norm360(asc + q2 / 3),
    norm360(asc + (2 * q2) / 3),
  );
}

/** Дома натальной карты: Плацид, за полярным кругом Порфирий. */
export function natalHouses(dateUtc: Date, lat: number, lon: number): NatalHouses {
  const armc = localSiderealDegrees(dateUtc, lon);
  const eps = trueObliquity(dateUtc);
  const system: HouseSystem = Math.abs(lat) > PLACIDUS_MAX_LATITUDE ? 'porphyry' : 'placidus';
  const cusps =
    system === 'placidus' ? placidusCusps(armc, eps, lat) : porphyryCusps(armc, eps, lat);
  return { system, asc: cusps[0]!, mc: cusps[9]!, cusps };
}
