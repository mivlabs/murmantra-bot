import type { PlanetId } from '../../astro/zodiac';
import { syntheticChart, type SyntheticBody } from './synthetic';

/**
 * Тихий фон для тестов: ASC 15° Весов (ты = Венера, 7 дом в Овне = Марс), равные дома.
 * Посторонние планеты стоят в 29.9°+ знаков и вот-вот сменят знак, поэтому их аспекты
 * до смены знака не совершаются и не мешают проверяемому правилу. Луна в 29.999° Рыб (без курса).
 */
export const QUIET: Readonly<Record<PlanetId, SyntheticBody>> = {
  sun: { lon: 59.9 },
  moon: { lon: 359.999 },
  mercury: { lon: 89.9 },
  venus: { lon: 179.9 },
  mars: { lon: 29.9 },
  jupiter: { lon: 149.99 },
  saturn: { lon: 239.995 },
};

export const QUIET_ASC = 195;

export function chartWith(
  planets: Partial<Record<PlanetId, SyntheticBody | number>>,
  asc: number = QUIET_ASC,
  cusps?: readonly number[],
) {
  return syntheticChart({ asc, planets: { ...QUIET, ...planets }, cusps });
}
