import { Body, MakeTime } from 'astronomy-engine';
import { assertValidPlace, houseOf } from '../astro/houses';
import { assertValidDate, bodyPosition, lonDelta } from '../astro/planets';
import { degreeInSign, norm360, signOf, type Sign } from '../astro/zodiac';
import { natalHouses, type HouseSystem } from './houses';

/** Точки натальной карты в порядке показа. `node`: средний северный лунный узел. */
export const NATAL_POINT_IDS = [
  'sun',
  'moon',
  'mercury',
  'venus',
  'mars',
  'jupiter',
  'saturn',
  'uranus',
  'neptune',
  'pluto',
  'node',
] as const;
export type NatalPointId = (typeof NATAL_POINT_IDS)[number];

const BODY: Readonly<Record<Exclude<NatalPointId, 'node'>, Body>> = {
  sun: Body.Sun,
  moon: Body.Moon,
  mercury: Body.Mercury,
  venus: Body.Venus,
  mars: Body.Mars,
  jupiter: Body.Jupiter,
  saturn: Body.Saturn,
  uranus: Body.Uranus,
  neptune: Body.Neptune,
  pluto: Body.Pluto,
};

export interface NatalPoint {
  id: NatalPointId;
  lon: number;
  sign: Sign;
  degreeInSign: number;
  /** null, если время рождения неизвестно. */
  house: number | null;
  retrograde: boolean;
}

export type NatalAspectKind = 'conjunction' | 'sextile' | 'square' | 'trine' | 'opposition';

export interface NatalAspect {
  a: NatalPointId;
  b: NatalPointId;
  kind: NatalAspectKind;
  /** Отклонение от точного аспекта, градусы. */
  orb: number;
}

export interface NatalChart {
  dateUtc: string;
  /** false: время рождения неизвестно, карта на полдень без домов и асцендента. */
  timeKnown: boolean;
  houseSystem: HouseSystem | null;
  asc: number | null;
  mc: number | null;
  cusps: number[] | null;
  points: NatalPoint[];
  aspects: NatalAspect[];
}

export interface NatalInput {
  dateUtc: Date;
  lat: number;
  lon: number;
  timeKnown: boolean;
}

/**
 * Средний узел Луны (Meeus, «Astronomical Algorithms», 47.7), градусы. Время UT вместо TT
 * сдвигает его меньше чем на 0,0001°.
 */
export function meanNode(dateUtc: Date): number {
  const t = MakeTime(dateUtc).tt / 36525;
  return norm360(125.0445479 - 1934.1362891 * t + 0.0020754 * t * t + (t * t * t) / 467441);
}

const ASPECTS: readonly { kind: NatalAspectKind; angle: number; orb: number }[] = [
  { kind: 'conjunction', angle: 0, orb: 8 },
  { kind: 'opposition', angle: 180, orb: 8 },
  { kind: 'trine', angle: 120, orb: 7 },
  { kind: 'square', angle: 90, orb: 7 },
  { kind: 'sextile', angle: 60, orb: 5 },
];

/** Мажорные аспекты между планетами (узел без аспектов). С Солнцем и Луной орб шире на 2°. */
export function natalAspects(points: readonly NatalPoint[]): NatalAspect[] {
  const planets = points.filter((p) => p.id !== 'node');
  const out: NatalAspect[] = [];
  for (let i = 0; i < planets.length; i++) {
    for (let j = i + 1; j < planets.length; j++) {
      const a = planets[i]!;
      const b = planets[j]!;
      const sep = Math.abs(lonDelta(a.lon, b.lon));
      const lum = [a.id, b.id].some((id) => id === 'sun' || id === 'moon') ? 2 : 0;
      for (const asp of ASPECTS) {
        const orb = Math.abs(sep - asp.angle);
        if (orb <= asp.orb + lum) {
          out.push({ a: a.id, b: b.id, kind: asp.kind, orb: Math.round(orb * 100) / 100 });
          break;
        }
      }
    }
  }
  return out;
}

/** Натальная карта на момент и место. Чистая функция. */
export function buildNatalChart({ dateUtc, lat, lon, timeKnown }: NatalInput): NatalChart {
  assertValidDate(dateUtc);
  assertValidPlace(lat, lon);
  const h = timeKnown ? natalHouses(dateUtc, lat, lon) : null;
  const points = NATAL_POINT_IDS.map((id): NatalPoint => {
    const pos =
      id === 'node'
        ? { lon: meanNode(dateUtc), retrograde: true }
        : bodyPosition(BODY[id], dateUtc);
    return {
      id,
      lon: pos.lon,
      sign: signOf(pos.lon),
      degreeInSign: degreeInSign(pos.lon),
      house: h ? houseOf(pos.lon, h.cusps) : null,
      retrograde: pos.retrograde,
    };
  });
  return {
    dateUtc: dateUtc.toISOString(),
    timeKnown,
    houseSystem: h?.system ?? null,
    asc: h?.asc ?? null,
    mc: h?.mc ?? null,
    cusps: h?.cusps ?? null,
    points,
    aspects: natalAspects(points),
  };
}
