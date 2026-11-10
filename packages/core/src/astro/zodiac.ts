/**
 * Зодиак и эссенциальные достоинства по традиции Лилли (Christian Astrology, 1647).
 * Все таблицы данными, проверяются тестами в zodiac.test.ts.
 */

export const PLANET_IDS = ['sun', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn'] as const;
export type PlanetId = (typeof PLANET_IDS)[number];

export const SIGNS = [
  'aries',
  'taurus',
  'gemini',
  'cancer',
  'leo',
  'virgo',
  'libra',
  'scorpio',
  'sagittarius',
  'capricorn',
  'aquarius',
  'pisces',
] as const;
export type Sign = (typeof SIGNS)[number];

export type Element = 'fire' | 'earth' | 'air' | 'water';

/** Приводит угол к [0, 360). */
/** Угол в [0, 360). Отрицательный хвост вроде `-1e-15` даёт `x + 360 === 360`: это 0. */
export function norm360(deg: number): number {
  const x = deg % 360;
  if (x >= 0) return x + 0; // + 0 превращает -0 в 0
  const y = x + 360;
  return y >= 360 ? 0 : y;
}

export function signIndexOf(lon: number): number {
  return Math.min(11, Math.floor(norm360(lon) / 30));
}

export function signOf(lon: number): Sign {
  return SIGNS[signIndexOf(lon)]!;
}

/** Градус внутри знака, [0, 30). */
export function degreeInSign(lon: number): number {
  return norm360(lon) - signIndexOf(lon) * 30;
}

export const SIGN_ELEMENT: Readonly<Record<Sign, Element>> = {
  aries: 'fire',
  taurus: 'earth',
  gemini: 'air',
  cancer: 'water',
  leo: 'fire',
  virgo: 'earth',
  libra: 'air',
  scorpio: 'water',
  sagittarius: 'fire',
  capricorn: 'earth',
  aquarius: 'air',
  pisces: 'water',
};

/** Традиционные управители знаков (обители). */
export const SIGN_RULER: Readonly<Record<Sign, PlanetId>> = {
  aries: 'mars',
  taurus: 'venus',
  gemini: 'mercury',
  cancer: 'moon',
  leo: 'sun',
  virgo: 'mercury',
  libra: 'venus',
  scorpio: 'mars',
  sagittarius: 'jupiter',
  capricorn: 'saturn',
  aquarius: 'saturn',
  pisces: 'jupiter',
};

/** Экзальтации: знак и градус точной экзальтации. Падение в противоположном знаке. */
export const EXALTATION: Readonly<Record<PlanetId, { sign: Sign; degree: number }>> = {
  sun: { sign: 'aries', degree: 19 },
  moon: { sign: 'taurus', degree: 3 },
  mercury: { sign: 'virgo', degree: 15 },
  venus: { sign: 'pisces', degree: 27 },
  mars: { sign: 'capricorn', degree: 28 },
  jupiter: { sign: 'cancer', degree: 15 },
  saturn: { sign: 'libra', degree: 21 },
};

export function oppositeSign(sign: Sign): Sign {
  return SIGNS[(SIGNS.indexOf(sign) + 6) % 12]!;
}

/** Знаки обители планеты. */
export function domicilesOf(planet: PlanetId): Sign[] {
  return SIGNS.filter((s) => SIGN_RULER[s] === planet);
}

/** Знаки изгнания (напротив обителей). */
export function detrimentsOf(planet: PlanetId): Sign[] {
  return domicilesOf(planet).map(oppositeSign);
}

export function fallOf(planet: PlanetId): Sign {
  return oppositeSign(EXALTATION[planet].sign);
}

/** Управители триплицитетов по Лилли: дневной и ночной (у воды Марс в обоих случаях). */
export const TRIPLICITY: Readonly<Record<Element, { day: PlanetId; night: PlanetId }>> = {
  fire: { day: 'sun', night: 'jupiter' },
  earth: { day: 'venus', night: 'moon' },
  air: { day: 'saturn', night: 'mercury' },
  water: { day: 'mars', night: 'mars' },
};

/** Египетские термы: [планета, конечный градус терма (не включая)] по порядку. */
export const EGYPTIAN_TERMS: Readonly<Record<Sign, ReadonlyArray<readonly [PlanetId, number]>>> = {
  aries: [
    ['jupiter', 6],
    ['venus', 12],
    ['mercury', 20],
    ['mars', 25],
    ['saturn', 30],
  ],
  taurus: [
    ['venus', 8],
    ['mercury', 14],
    ['jupiter', 22],
    ['saturn', 27],
    ['mars', 30],
  ],
  gemini: [
    ['mercury', 6],
    ['jupiter', 12],
    ['venus', 17],
    ['mars', 24],
    ['saturn', 30],
  ],
  cancer: [
    ['mars', 7],
    ['venus', 13],
    ['mercury', 19],
    ['jupiter', 26],
    ['saturn', 30],
  ],
  leo: [
    ['jupiter', 6],
    ['venus', 11],
    ['saturn', 18],
    ['mercury', 24],
    ['mars', 30],
  ],
  virgo: [
    ['mercury', 7],
    ['venus', 17],
    ['jupiter', 21],
    ['mars', 28],
    ['saturn', 30],
  ],
  libra: [
    ['saturn', 6],
    ['mercury', 14],
    ['jupiter', 21],
    ['venus', 28],
    ['mars', 30],
  ],
  scorpio: [
    ['mars', 7],
    ['venus', 11],
    ['mercury', 19],
    ['jupiter', 24],
    ['saturn', 30],
  ],
  sagittarius: [
    ['jupiter', 12],
    ['venus', 17],
    ['mercury', 21],
    ['saturn', 26],
    ['mars', 30],
  ],
  capricorn: [
    ['mercury', 7],
    ['jupiter', 14],
    ['venus', 22],
    ['saturn', 26],
    ['mars', 30],
  ],
  aquarius: [
    ['mercury', 7],
    ['venus', 13],
    ['jupiter', 20],
    ['mars', 25],
    ['saturn', 30],
  ],
  pisces: [
    ['venus', 12],
    ['jupiter', 16],
    ['mercury', 19],
    ['mars', 28],
    ['saturn', 30],
  ],
};

/** Фасы (деканы) по халдейскому порядку, начиная с Марса в 0° Овна: по 3 на знак. */
export const FACES: Readonly<Record<Sign, readonly [PlanetId, PlanetId, PlanetId]>> = {
  aries: ['mars', 'sun', 'venus'],
  taurus: ['mercury', 'moon', 'saturn'],
  gemini: ['jupiter', 'mars', 'sun'],
  cancer: ['venus', 'mercury', 'moon'],
  leo: ['saturn', 'jupiter', 'mars'],
  virgo: ['sun', 'venus', 'mercury'],
  libra: ['moon', 'saturn', 'jupiter'],
  scorpio: ['mars', 'sun', 'venus'],
  sagittarius: ['mercury', 'moon', 'saturn'],
  capricorn: ['jupiter', 'mars', 'sun'],
  aquarius: ['venus', 'mercury', 'moon'],
  pisces: ['saturn', 'jupiter', 'mars'],
};

export function termRulerAt(lon: number): PlanetId {
  const sign = signOf(lon);
  const deg = degreeInSign(lon);
  const terms = EGYPTIAN_TERMS[sign];
  return (terms.find(([, end]) => deg < end) ?? terms[terms.length - 1]!)[0];
}

export function faceRulerAt(lon: number): PlanetId {
  return FACES[signOf(lon)][Math.min(2, Math.floor(degreeInSign(lon) / 10))]!;
}

export function triplicityRulerAt(lon: number, isDayChart: boolean): PlanetId {
  const t = TRIPLICITY[SIGN_ELEMENT[signOf(lon)]];
  return isDayChart ? t.day : t.night;
}

export type Dignity = 'domicile' | 'exaltation' | 'triplicity' | 'term' | 'face';
export type Debility = 'detriment' | 'fall' | 'peregrine';

/** Баллы Лилли (CA, с. 115). */
export const DIGNITY_SCORE: Readonly<Record<Dignity | Debility, number>> = {
  domicile: 5,
  exaltation: 4,
  triplicity: 3,
  term: 2,
  face: 1,
  detriment: -5,
  fall: -4,
  peregrine: -5,
};

export interface EssentialDignity {
  dignities: Dignity[];
  debilities: Debility[];
  score: number;
}

/**
 * Эссенциальные достоинства планеты в данной долготе.
 * Перегрин: ни одного достоинства (обитель, экзальтация, триплицитет, терм, фас).
 */
export function essentialDignity(
  planet: PlanetId,
  lon: number,
  isDayChart: boolean,
): EssentialDignity {
  const sign = signOf(lon);
  const dignities: Dignity[] = [];
  const debilities: Debility[] = [];
  if (SIGN_RULER[sign] === planet) dignities.push('domicile');
  if (EXALTATION[planet].sign === sign) dignities.push('exaltation');
  if (triplicityRulerAt(lon, isDayChart) === planet) dignities.push('triplicity');
  if (termRulerAt(lon) === planet) dignities.push('term');
  if (faceRulerAt(lon) === planet) dignities.push('face');
  if (detrimentsOf(planet).includes(sign)) debilities.push('detriment');
  if (fallOf(planet) === sign) debilities.push('fall');
  if (dignities.length === 0) debilities.push('peregrine');
  const score = [...dignities, ...debilities].reduce((s, k) => s + DIGNITY_SCORE[k], 0);
  return { dignities, debilities, score };
}
