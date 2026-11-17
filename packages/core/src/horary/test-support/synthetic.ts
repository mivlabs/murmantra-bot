import { findAspects } from '../../astro/aspects';
import type { Chart, ChartPlanet } from '../../astro/chart';
import { houseOf } from '../../astro/houses';
import {
  PLANET_IDS,
  degreeInSign,
  essentialDignity,
  norm360,
  signOf,
  type PlanetId,
} from '../../astro/zodiac';

/**
 * Синтетические карты для тестов хорара: заданные долготы и скорости, равнодомная система от ASC
 * (если `cusps` не переданы). Без эфемерид. Не экспортируется из пакета.
 */

/** Средние суточные скорости (градусы в сутки), если в тесте скорость не важна. */
export const MEAN_SPEED: Readonly<Record<PlanetId, number>> = {
  sun: 0.9856,
  moon: 13.18,
  mercury: 1.2,
  venus: 1.1,
  mars: 0.52,
  jupiter: 0.083,
  saturn: 0.033,
};

export interface SyntheticBody {
  lon: number;
  speed?: number;
}

export interface SyntheticChartInput {
  asc: number;
  planets: Readonly<Record<PlanetId, SyntheticBody | number>>;
  cusps?: readonly number[];
}

export function syntheticChart({ asc, planets, cusps }: SyntheticChartInput): Chart {
  const c = cusps ? [...cusps] : Array.from({ length: 12 }, (_, i) => norm360(asc + 30 * i));
  const raw = {} as Record<PlanetId, { lon: number; speed: number }>;
  for (const id of PLANET_IDS) {
    const b = planets[id];
    const body = typeof b === 'number' ? { lon: b } : b;
    raw[id] = { lon: norm360(body.lon), speed: body.speed ?? MEAN_SPEED[id] };
  }
  const isDayChart = houseOf(raw.sun.lon, c) >= 7;
  const out = {} as Record<PlanetId, ChartPlanet>;
  for (const id of PLANET_IDS) {
    const { lon, speed } = raw[id];
    out[id] = {
      lon,
      lat: 0,
      speed,
      retrograde: speed < 0,
      sign: signOf(lon),
      degreeInSign: degreeInSign(lon),
      house: houseOf(lon, c),
      dignity: essentialDignity(id, lon, isDayChart),
    };
  }
  return {
    dateUtc: '2026-01-01T00:00:00.000Z',
    lat: 0,
    lon: 0,
    armc: 0,
    obliquity: 23.44,
    asc: c[0]!,
    mc: c[9]!,
    cusps: c,
    isDayChart,
    planets: out,
    aspects: findAspects(raw),
  };
}
