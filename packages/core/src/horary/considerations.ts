import { daysToSignChange } from '../astro/aspects';
import type { Chart } from '../astro/chart';
import { PLANET_IDS, degreeInSign, norm360 } from '../astro/zodiac';
import { nextPerfection } from './motion';

export type ConsiderationId =
  'early_asc' | 'late_asc' | 'void_moon' | 'saturn_in_1' | 'saturn_in_7' | 'via_combusta';

export interface Consideration {
  id: ConsiderationId;
  /** Блокирующее: карта нерадикальна, вердикт `unclear`. Остальные только предупреждают. */
  blocking: boolean;
  text_ru: string;
  data: Readonly<Record<string, number>>;
}

export const EARLY_ASC_DEG = 3;
export const LATE_ASC_DEG = 27;
/** Via combusta: 15° Весов (195°) – 15° Скорпиона (225°). */
export const VIA_COMBUSTA: readonly [number, number] = [195, 225];

/** Луна без курса: не совершит ни одного мажорного аспекта до выхода из своего знака. */
export function isMoonVoid(chart: Chart): boolean {
  const moon = chart.planets.moon;
  const window = daysToSignChange(moon);
  return PLANET_IDS.every(
    (id) => id === 'moon' || nextPerfection(moon, chart.planets[id], window) === null,
  );
}

/** Предупреждения перед суждением (Лилли, «Considerations before judgement»). */
export function findConsiderations(chart: Chart): Consideration[] {
  const out: Consideration[] = [];
  const ascDeg = degreeInSign(chart.asc);
  if (ascDeg < EARLY_ASC_DEG) {
    out.push({
      id: 'early_asc',
      blocking: true,
      text_ru: 'Асцендент в самом начале знака: ситуация ещё не созрела, пока рано спрашивать.',
      data: { ascDegree: round3(ascDeg) },
    });
  } else if (ascDeg > LATE_ASC_DEG) {
    out.push({
      id: 'late_asc',
      blocking: true,
      text_ru:
        'Асцендент в последних градусах знака: вопрос, похоже, уже решился или спрашивать поздно.',
      data: { ascDegree: round3(ascDeg) },
    });
  }
  if (isMoonVoid(chart)) {
    out.push({
      id: 'void_moon',
      blocking: false,
      text_ru:
        'Луна без курса: до выхода из знака она не образует ни одного аспекта, дело движется вяло и часто ничем не кончается.',
      data: { moonDegree: round3(chart.planets.moon.degreeInSign) },
    });
  }
  const saturnHouse = chart.planets.saturn.house;
  if (saturnHouse === 1) {
    out.push({
      id: 'saturn_in_1',
      blocking: false,
      text_ru: 'Сатурн в 1 доме: дело даётся тяжело, с задержками.',
      data: { house: 1 },
    });
  } else if (saturnHouse === 7) {
    out.push({
      id: 'saturn_in_7',
      blocking: false,
      text_ru:
        'Сатурн в 7 доме: традиция предупреждает, что суждение по такой карте может ошибаться.',
      data: { house: 7 },
    });
  }
  const moonLon = norm360(chart.planets.moon.lon);
  if (moonLon >= VIA_COMBUSTA[0] && moonLon < VIA_COMBUSTA[1]) {
    out.push({
      id: 'via_combusta',
      blocking: false,
      text_ru:
        'Луна на «сожжённом пути» (середина Весов – середина Скорпиона): обстоятельства неспокойные и непредсказуемые.',
      data: { moonLon: round3(moonLon) },
    });
  }
  return out;
}

export function round3(x: number): number {
  return Math.round(x * 1000) / 1000;
}
