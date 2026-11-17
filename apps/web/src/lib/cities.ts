import type { City } from '@ezokot/contracts';

/** Страны справочника, которые чаще встречаются у аудитории; остальные по коду через Intl. */
const COUNTRY_RU: Record<string, string> = {
  RU: 'Россия',
  BY: 'Беларусь',
  KZ: 'Казахстан',
  UA: 'Украина',
  UZ: 'Узбекистан',
  KG: 'Киргизия',
  AM: 'Армения',
  GE: 'Грузия',
  AZ: 'Азербайджан',
  RS: 'Сербия',
  TR: 'Турция',
};

type CityLike = Pick<City, 'name_ru' | 'country' | 'admin1_ru'>;

export function countryName(code: string): string {
  const known = COUNTRY_RU[code];
  if (known) return known;
  try {
    return new Intl.DisplayNames(['ru'], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

/**
 * Вторая строка города: регион («Мурманская область»), а за пределами России ещё и страна.
 * Для российского города без региона (временный сид) — null.
 */
export function citySubtitle(c: CityLike): string | null {
  const parts: string[] = [];
  if (c.admin1_ru && c.admin1_ru !== c.name_ru) parts.push(c.admin1_ru);
  if (c.country !== 'RU') parts.push(countryName(c.country));
  return parts.length > 0 ? parts.join(', ') : null;
}

/** «Кировск, Мурманская область», «Алматы, Казахстан», «Москва». */
export function cityLabel(c: CityLike): string {
  const sub = citySubtitle(c);
  return sub ? `${c.name_ru}, ${sub}` : c.name_ru;
}
