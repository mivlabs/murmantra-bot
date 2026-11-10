import { lonDelta, type PlanetPosition } from './planets';
import { PLANET_IDS, degreeInSign, signIndexOf, type PlanetId } from './zodiac';

export const ASPECTS = [
  { kind: 'conjunction', angle: 0 },
  { kind: 'sextile', angle: 60 },
  { kind: 'square', angle: 90 },
  { kind: 'trine', angle: 120 },
  { kind: 'opposition', angle: 180 },
] as const;
export type AspectKind = (typeof ASPECTS)[number]['kind'];

/**
 * Моиеты (половины орбов) по Лилли. Орбы взяты из CA, с. 107 в распространённой редакции
 * (Солнце 15, Луна 12, Меркурий 7, Венера 7, Марс 7.5, Юпитер 9, Сатурн 9).
 * Орб аспекта = сумма моиет двух планет.
 */
export const MOIETY: Readonly<Record<PlanetId, number>> = {
  sun: 7.5,
  moon: 6,
  mercury: 3.5,
  venus: 3.5,
  mars: 3.75,
  jupiter: 4.5,
  saturn: 4.5,
};

export interface Aspect {
  a: PlanetId;
  b: PlanetId;
  kind: AspectKind;
  angle: number;
  /** Сколько градусов разделения осталось до точного аспекта (или прошло после него). */
  orb: number;
  /** Допустимый орб пары (сумма моиет). */
  allowedOrb: number;
  applying: boolean;
  /** Аспект по знакам: знаки планет стоят в том же отношении, что и аспект (иначе «через знак»). */
  bySign: boolean;
  /** Сутки до точного аспекта при текущих скоростях; null для расходящегося или стоящих планет. */
  daysToExact: number | null;
  /** Совершится ли до того, как любая из двух планет сменит знак (линейно по текущим скоростям). */
  perfectsBeforeSignChange: boolean;
}

type Positions = Readonly<Record<PlanetId, Pick<PlanetPosition, 'lon' | 'speed'>>>;

/** Сутки до выхода из текущего знака при текущей скорости (Infinity, если стоит). */
export function daysToSignChange(p: Pick<PlanetPosition, 'lon' | 'speed'>): number {
  if (p.speed === 0) return Infinity;
  const deg = degreeInSign(p.lon);
  return p.speed > 0 ? (30 - deg) / p.speed : deg / -p.speed;
}

/** Аспект пары, если он в орбе. Сходимость по знаку производной |разделение − угол|. */
export function aspectBetween(
  a: PlanetId,
  pa: Pick<PlanetPosition, 'lon' | 'speed'>,
  b: PlanetId,
  pb: Pick<PlanetPosition, 'lon' | 'speed'>,
): Aspect | null {
  const delta = lonDelta(pa.lon, pb.lon); // b − a, (−180, 180]
  const sep = Math.abs(delta);
  // d(sep)/dt: разделение растёт, если b уходит от a в сторону delta.
  const sepRate = (delta >= 0 ? 1 : -1) * (pb.speed - pa.speed);
  const allowedOrb = MOIETY[a] + MOIETY[b];
  const signDist = (((signIndexOf(pb.lon) - signIndexOf(pa.lon)) % 12) + 12) % 12;
  const signSep = Math.min(signDist, 12 - signDist);

  let best: Aspect | null = null;
  for (const { kind, angle } of ASPECTS) {
    const diff = sep - angle;
    const orb = Math.abs(diff);
    if (orb > allowedOrb || (best && best.orb <= orb)) continue;
    const orbRate = (diff >= 0 ? 1 : -1) * sepRate;
    const applying = orb > 0 && orbRate < 0;
    const daysToExact = applying ? orb / -orbRate : orb === 0 ? 0 : null;
    best = {
      a,
      b,
      kind,
      angle,
      orb,
      allowedOrb,
      applying,
      bySign: signSep * 30 === angle,
      daysToExact,
      perfectsBeforeSignChange:
        daysToExact !== null && daysToExact < Math.min(daysToSignChange(pa), daysToSignChange(pb)),
    };
  }
  return best;
}

/** Все мажорные аспекты между планетами септенера (каждая пара один раз, a раньше b в PLANET_IDS). */
export function findAspects(positions: Positions): Aspect[] {
  const out: Aspect[] = [];
  for (let i = 0; i < PLANET_IDS.length; i++) {
    for (let j = i + 1; j < PLANET_IDS.length; j++) {
      const a = PLANET_IDS[i]!;
      const b = PLANET_IDS[j]!;
      const asp = aspectBetween(a, positions[a], b, positions[b]);
      if (asp) out.push(asp);
    }
  }
  return out;
}
