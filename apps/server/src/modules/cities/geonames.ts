import { gunzipSync, gzipSync } from 'node:zlib';
import { z } from 'zod';

/**
 * Справочник городов из дампа GeoNames (CC BY 4.0, https://www.geonames.org/):
 * `cities15000.txt` (города от 15 тыс. жителей), `admin1CodesASCII.txt` (регионы первого уровня)
 * и `alternateNamesV2.txt` (русские названия городов и регионов).
 * Здесь только чистые функции разбора и отбора; скачивание и загрузка в БД в
 * `scripts/cities-import.ts` и `cities.ts`.
 */

/** СНГ и бывший СССР без Балтии: все города из cities15000. */
export const CIS_COUNTRIES: ReadonlySet<string> = new Set([
  'RU',
  'BY',
  'UA',
  'KZ',
  'UZ',
  'KG',
  'TJ',
  'TM',
  'AZ',
  'AM',
  'GE',
  'MD',
]);

/** Вне СНГ берём столицы (`PPLC`) и города больше этого населения. */
export const BIG_CITY_POPULATION = 500_000;

/**
 * Алиасов из GeoNames на город не больше (разговорные, исторические, сокращения).
 * Ручные `MANUAL_ALIASES` в лимит не входят и идут первыми.
 */
export const MAX_ALIASES = 12;

export interface GeoCity {
  id: number;
  name: string;
  lat: number;
  lon: number;
  featureCode: string;
  country: string;
  /** Код региона первого уровня GeoNames (`admin1 code`, например `48`), пустой если нет. */
  admin1: string;
  population: number;
  tz: string;
}

/** Регион первого уровня из `admin1CodesASCII.txt`: ключ `страна.код` (`RU.48`). */
export interface GeoAdmin1 {
  key: string;
  name: string;
  geonameId: number;
}

export interface GeoAltName {
  geonameId: number;
  lang: string;
  name: string;
  preferred: boolean;
  short: boolean;
  colloquial: boolean;
  historic: boolean;
}

export const citySeedRow = z.object({
  id: z.number().int().positive(),
  name_ru: z.string().min(1),
  name_en: z.string().min(1),
  country: z.string().length(2),
  /** Регион по-русски (область, край, республика), чтобы различать тёзок. В старом сиде нет. */
  admin1_ru: z.string().min(1).nullable().optional(),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  tz: z.string().min(1),
  population: z.number().int().nonnegative(),
  aliases: z.array(z.string()),
});
export type CitySeedRow = z.infer<typeof citySeedRow>;

/** Строка `cities15000.txt` (geoname table, 19 колонок через табуляцию). null: битая строка. */
export function parseCityLine(line: string): GeoCity | null {
  const f = line.split('\t');
  if (f.length < 18) return null;
  const id = Number(f[0]);
  const lat = Number(f[4]);
  const lon = Number(f[5]);
  const population = Number(f[14]);
  const tz = f[17] ?? '';
  if (!Number.isInteger(id) || !Number.isFinite(lat) || !Number.isFinite(lon) || !tz) return null;
  return {
    id,
    name: f[1] ?? '',
    lat,
    lon,
    featureCode: f[7] ?? '',
    country: f[8] ?? '',
    admin1: f[10] ?? '',
    population: Number.isFinite(population) ? population : 0,
    tz,
  };
}

/** Строка `admin1CodesASCII.txt`: `RU.48\tMoscow\tMoscow\t524894`. null: битая строка. */
export function parseAdmin1Line(line: string): GeoAdmin1 | null {
  const f = line.split('\t');
  if (f.length < 4) return null;
  const key = f[0] ?? '';
  const geonameId = Number(f[3]);
  if (!/^[A-Z]{2}\..+/.test(key) || !Number.isInteger(geonameId) || !f[1]) return null;
  return { key, name: f[1], geonameId };
}

/** Строка `alternateNamesV2.txt`. Нужны только русские названия, остальное отбрасываем (null). */
export function parseAltNameLine(line: string, lang = 'ru'): GeoAltName | null {
  const f = line.split('\t');
  if (f.length < 8 || f[2] !== lang) return null;
  const geonameId = Number(f[1]);
  const name = (f[3] ?? '').trim();
  if (!Number.isInteger(geonameId) || !name) return null;
  return {
    geonameId,
    lang,
    name,
    preferred: f[4] === '1',
    short: f[5] === '1',
    colloquial: f[6] === '1',
    historic: f[7] === '1',
  };
}

export function isSelected(c: GeoCity): boolean {
  return (
    CIS_COUNTRIES.has(c.country) || c.featureCode === 'PPLC' || c.population > BIG_CITY_POPULATION
  );
}

/**
 * Ручные алиасы поверх GeoNames (там разговорных форм мало): ключ `страна:русское название`.
 * Ключ по названию, а не по geonameid, чтобы список переживал пересборку сида.
 */
export const MANUAL_ALIASES: Readonly<Record<string, readonly string[]>> = {
  'RU:Москва': ['Мск'],
  'RU:Санкт-Петербург': ['Питер', 'СПб', 'Петербург', 'Ленинград'],
  'RU:Екатеринбург': ['Екб', 'Ебург', 'Свердловск'],
  'RU:Новосибирск': ['Нск', 'Новосиб'],
  'RU:Нижний Новгород': ['Нижний', 'Горький'],
  'RU:Ростов-на-Дону': ['Ростов'],
  'RU:Набережные Челны': ['Челны'],
  'RU:Великий Новгород': ['Новгород'],
  'RU:Петропавловск-Камчатский': ['Петропавловск', 'Камчатка'],
  'RU:Самара': ['Куйбышев'],
  'RU:Тольятти': ['Тлт'],
  'RU:Краснодар': ['Кдр'],
  'RU:Владивосток': ['Влад'],
  'KZ:Алматы': ['Алма-Ата', 'Алмата'],
  'KZ:Астана': ['Нур-Султан', 'Акмола', 'Целиноград'],
  'KZ:Шымкент': ['Чимкент'],
  'KZ:Усть-Каменогорск': ['Оскемен'],
  'KZ:Семей': ['Семипалатинск'],
  'KZ:Актобе': ['Актюбинск'],
  'KG:Бишкек': ['Фрунзе'],
  'UA:Днепр': ['Днепропетровск'],
  'MD:Кишинёв': ['Кишинев'],
  'US:Нью-Йорк': ['Нью Йорк', 'НЙ'],
  'IN:Дели': ['Нью-Дели'],
};

function pickNameRu(fallback: string, alts: readonly GeoAltName[]): string {
  const live = alts.filter((a) => !a.historic);
  return (
    live.find((a) => a.preferred && !a.colloquial && !a.short)?.name ??
    live.find((a) => !a.colloquial && !a.short)?.name ??
    fallback
  );
}

/** geonameid регионов, для которых нужны русские названия из alternateNames. */
export function admin1Ids(admin1: Iterable<GeoAdmin1>): Set<number> {
  return new Set([...admin1].map((a) => a.geonameId));
}

/**
 * Отбор и сборка строк сида. Сортировка по населению (по убыванию), затем по id.
 * `altNames` содержит русские названия и городов, и регионов (по их geonameid).
 */
export function buildSeed(
  cities: Iterable<GeoCity>,
  altNames: ReadonlyMap<number, readonly GeoAltName[]>,
  admin1: ReadonlyMap<string, GeoAdmin1> = new Map(),
): CitySeedRow[] {
  const rows: CitySeedRow[] = [];
  for (const c of cities) {
    if (!isSelected(c)) continue;
    const alts = altNames.get(c.id) ?? [];
    const nameRu = pickNameRu(c.name, alts);
    const region = c.admin1 ? admin1.get(`${c.country}.${c.admin1}`) : undefined;
    const admin1Ru = region ? pickNameRu(region.name, altNames.get(region.geonameId) ?? []) : null;
    const manual = (MANUAL_ALIASES[`${c.country}:${nameRu}`] ?? []).filter((a) => a !== nameRu);
    const geo = new Set<string>();
    for (const a of alts) if (a.name !== nameRu && !manual.includes(a.name)) geo.add(a.name);
    const aliases = [...new Set(manual), ...[...geo].slice(0, MAX_ALIASES)];
    rows.push({
      id: c.id,
      name_ru: nameRu,
      name_en: c.name,
      country: c.country,
      admin1_ru: admin1Ru,
      lat: c.lat,
      lon: c.lon,
      tz: c.tz,
      population: Math.round(c.population),
      aliases,
    });
  }
  return rows.sort((a, b) => b.population - a.population || a.id - b.id);
}

/** Сид: JSON-массив строк, сжатый gzip (файл `src/db/seed/cities.json.gz` в репо). */
export function encodeSeed(rows: readonly CitySeedRow[]): Buffer {
  return gzipSync(Buffer.from(`${JSON.stringify(rows)}\n`, 'utf8'), { level: 9 });
}

export function decodeSeed(buf: Buffer): CitySeedRow[] {
  const raw: unknown = JSON.parse(gunzipSync(buf).toString('utf8'));
  return z.array(citySeedRow).parse(raw);
}
