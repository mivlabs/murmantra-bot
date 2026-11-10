import type { AspectKind } from '../astro/aspects';
import type { PlanetId, Sign } from '../astro/zodiac';

/** Русские подписи для формулировок свидетельств (их пересказывает LLM). */

export const PLANET_RU: Readonly<Record<PlanetId, string>> = {
  sun: 'Солнце',
  moon: 'Луна',
  mercury: 'Меркурий',
  venus: 'Венера',
  mars: 'Марс',
  jupiter: 'Юпитер',
  saturn: 'Сатурн',
};

/** Падежи названий планет: родительный, дательный, винительный, творительный. */
export const PLANET_CASE_RU: Readonly<
  Record<PlanetId, { gen: string; dat: string; acc: string; ins: string }>
> = {
  sun: { gen: 'Солнца', dat: 'Солнцу', acc: 'Солнце', ins: 'Солнцем' },
  moon: { gen: 'Луны', dat: 'Луне', acc: 'Луну', ins: 'Луной' },
  mercury: { gen: 'Меркурия', dat: 'Меркурию', acc: 'Меркурий', ins: 'Меркурием' },
  venus: { gen: 'Венеры', dat: 'Венере', acc: 'Венеру', ins: 'Венерой' },
  mars: { gen: 'Марса', dat: 'Марсу', acc: 'Марс', ins: 'Марсом' },
  jupiter: { gen: 'Юпитера', dat: 'Юпитеру', acc: 'Юпитер', ins: 'Юпитером' },
  saturn: { gen: 'Сатурна', dat: 'Сатурну', acc: 'Сатурн', ins: 'Сатурном' },
};

/** Аспект в творительном падеже: «сходятся трином». */
export const ASPECT_INSTR_RU: Readonly<Record<AspectKind, string>> = {
  conjunction: 'соединением',
  sextile: 'секстилем',
  square: 'квадратом',
  trine: 'трином',
  opposition: 'оппозицией',
};

/** Знак в предложном падеже с предлогом: «во Льве». */
export const SIGN_IN_RU: Readonly<Record<Sign, string>> = {
  aries: 'в Овне',
  taurus: 'в Тельце',
  gemini: 'в Близнецах',
  cancer: 'в Раке',
  leo: 'во Льве',
  virgo: 'в Деве',
  libra: 'в Весах',
  scorpio: 'в Скорпионе',
  sagittarius: 'в Стрельце',
  capricorn: 'в Козероге',
  aquarius: 'в Водолее',
  pisces: 'в Рыбах',
};

/**
 * Темы домов для подписи «Сфера вопроса» (`HoraryInput.houseLabel`).
 * Без запретных тем (2.9): здоровье 6 дома и смерть 8 дома не называем.
 */
export const HOUSE_TOPIC_RU: Readonly<Record<number, string>> = {
  1: 'ты сама, твои начинания',
  2: 'деньги, имущество',
  3: 'братья и сёстры, соседи, короткие поездки, письма',
  4: 'дом, родители, недвижимость',
  5: 'дети, романы, удовольствия',
  6: 'повседневная работа, коллеги, питомцы',
  7: 'отношения, партнёр, оппонент',
  8: 'общие и чужие деньги, долги',
  9: 'дальние поездки, учёба, вера',
  10: 'карьера, начальство, репутация',
  11: 'друзья, надежды, поддержка',
  12: 'тайное, скрытые недоброжелатели, уединение',
};

/** «отношения, партнёр, оппонент (7 дом)» или «бывший партнёр (7 дом)», если есть ярлык из классификации. */
export function houseLabelRu(house: number, quesitedLabel?: string): string {
  const topic = quesitedLabel?.trim() || HOUSE_TOPIC_RU[house] || 'вопрос';
  return `${topic} (${house} дом)`;
}

/** Форма существительного по числу: [1, 2–4, 5+]. */
export function pluralRu(n: number, forms: readonly [string, string, string]): string {
  const abs = Math.abs(Math.trunc(n));
  const mod10 = abs % 10;
  const mod100 = abs % 100;
  if (mod10 === 1 && mod100 !== 11) return forms[0];
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return forms[1];
  return forms[2];
}
