import { findAspects, type Aspect } from './aspects';
import { houseOf, houses } from './houses';
import { planetPositions, type PlanetPosition } from './planets';
import {
  PLANET_IDS,
  degreeInSign,
  essentialDignity,
  signOf,
  type EssentialDignity,
  type PlanetId,
  type Sign,
} from './zodiac';

export interface ChartInput {
  dateUtc: Date;
  /** Широта, градусы, север положительный. |lat| > 66 → AstroError('unsupported_latitude'). */
  lat: number;
  /** Долгота, градусы, восток положительный. */
  lon: number;
}

export interface ChartPlanet extends PlanetPosition {
  sign: Sign;
  degreeInSign: number;
  house: number;
  dignity: EssentialDignity;
}

export interface Chart {
  dateUtc: string;
  lat: number;
  lon: number;
  armc: number;
  obliquity: number;
  asc: number;
  mc: number;
  /** Куспиды домов 1..12 по Региомонтану. */
  cusps: number[];
  /** Дневная карта: Солнце над горизонтом (в домах 7–12). */
  isDayChart: boolean;
  planets: Readonly<Record<PlanetId, ChartPlanet>>;
  aspects: Aspect[];
}

/** Полная хорарная карта на момент и место. Чистая функция. */
export function buildChart({ dateUtc, lat, lon }: ChartInput): Chart {
  const h = houses(dateUtc, lat, lon);
  const pos = planetPositions(dateUtc);
  const isDayChart = houseOf(pos.sun.lon, h.cusps) >= 7;
  const planets = {} as Record<PlanetId, ChartPlanet>;
  for (const id of PLANET_IDS) {
    const p = pos[id];
    planets[id] = {
      ...p,
      sign: signOf(p.lon),
      degreeInSign: degreeInSign(p.lon),
      house: houseOf(p.lon, h.cusps),
      dignity: essentialDignity(id, p.lon, isDayChart),
    };
  }
  return {
    dateUtc: dateUtc.toISOString(),
    lat,
    lon,
    ...h,
    isDayChart,
    planets,
    aspects: findAspects(pos),
  };
}
