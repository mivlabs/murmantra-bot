import type { Sign } from '../astro/zodiac';
import type { NatalAspectKind, NatalPointId } from './chart';
import type { HouseSystem } from './houses';

/** Русские подписи натальной карты (таблица на экране, позже промпт толкования). */

export const NATAL_POINT_RU: Readonly<Record<NatalPointId, string>> = {
  sun: 'Солнце',
  moon: 'Луна',
  mercury: 'Меркурий',
  venus: 'Венера',
  mars: 'Марс',
  jupiter: 'Юпитер',
  saturn: 'Сатурн',
  uranus: 'Уран',
  neptune: 'Нептун',
  pluto: 'Плутон',
  node: 'Северный узел',
};

export const SIGN_RU: Readonly<Record<Sign, string>> = {
  aries: 'Овен',
  taurus: 'Телец',
  gemini: 'Близнецы',
  cancer: 'Рак',
  leo: 'Лев',
  virgo: 'Дева',
  libra: 'Весы',
  scorpio: 'Скорпион',
  sagittarius: 'Стрелец',
  capricorn: 'Козерог',
  aquarius: 'Водолей',
  pisces: 'Рыбы',
};

export const NATAL_ASPECT_RU: Readonly<Record<NatalAspectKind, string>> = {
  conjunction: 'соединение',
  sextile: 'секстиль',
  square: 'квадрат',
  trine: 'тригон',
  opposition: 'оппозиция',
};

export const HOUSE_SYSTEM_RU: Readonly<Record<HouseSystem, string>> = {
  placidus: 'Плацидус',
  porphyry: 'Порфирий',
};

/** «14°05′» внутри знака. */
export function formatDegree(degreeInSign: number): string {
  let d = Math.floor(degreeInSign);
  let m = Math.round((degreeInSign - d) * 60);
  if (m === 60) {
    d += 1;
    m = 0;
  }
  return `${d}°${String(m).padStart(2, '0')}′`;
}
