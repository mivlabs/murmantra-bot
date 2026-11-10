import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { citiesSeedPath } from './cities';
import {
  admin1Ids,
  buildSeed,
  MAX_ALIASES,
  parseAdmin1Line,
  decodeSeed,
  encodeSeed,
  parseAltNameLine,
  parseCityLine,
  type GeoAltName,
} from './geonames';
import { citySearchString, escapeLike, normalizeCityText } from './normalize';

const cityLine = (
  id: number,
  name: string,
  code: string,
  cc: string,
  pop: number,
  tz: string,
  admin1 = '',
) =>
  [
    id,
    name,
    name,
    '',
    '55.75',
    '37.61',
    'P',
    code,
    cc,
    '',
    admin1,
    '',
    '',
    '',
    pop,
    '',
    '144',
    tz,
    '2024-01-01',
  ].join('\t');

describe('normalize', () => {
  it('регистр, ё, дефисы и пробелы', () => {
    expect(normalizeCityText('  Ростов-на-Дону ')).toBe('ростов на дону');
    expect(normalizeCityText('Орёл')).toBe('орел');
    expect(normalizeCityText('Санкт–Петербург')).toBe('санкт петербург');
  });
  it('строка поиска: название первым, алиасы без повторов', () => {
    expect(citySearchString('Санкт-Петербург', ['Питер', 'питер', 'СПб'])).toBe(
      'санкт петербург | питер | спб',
    );
  });
  it('экранирует LIKE', () => {
    expect(escapeLike('a%b_c\\')).toBe('a\\%b\\_c\\\\');
  });
});

describe('GeoNames', () => {
  it('разбирает строку cities15000', () => {
    expect(
      parseCityLine(cityLine(524901, 'Moscow', 'PPLC', 'RU', 10381222, 'Europe/Moscow')),
    ).toEqual({
      id: 524901,
      name: 'Moscow',
      lat: 55.75,
      lon: 37.61,
      featureCode: 'PPLC',
      country: 'RU',
      admin1: '',
      population: 10381222,
      tz: 'Europe/Moscow',
    });
    expect(parseCityLine('битая строка')).toBeNull();
  });

  it('из alternateNames берёт только русские названия', () => {
    expect(parseAltNameLine('1\t498817\tru\tПитер\t\t\t1\t\t\t')).toMatchObject({
      geonameId: 498817,
      name: 'Питер',
      colloquial: true,
      preferred: false,
    });
    expect(parseAltNameLine('2\t498817\tuk\tПетербург\t\t\t\t\t\t')).toBeNull();
  });

  it('отбор: СНГ все, вне СНГ столицы и города > 500 тыс.; русское имя и алиасы', () => {
    const cities = [
      cityLine(1, 'Saint Petersburg', 'PPLA', 'RU', 5_000_000, 'Europe/Moscow'),
      cityLine(2, 'Tiny Town', 'PPL', 'RU', 16_000, 'Europe/Moscow'),
      cityLine(3, 'Bern', 'PPLC', 'CH', 120_000, 'Europe/Zurich'),
      cityLine(4, 'Lyon', 'PPLA', 'FR', 520_000, 'Europe/Paris'),
      cityLine(5, 'Graz', 'PPLA', 'AT', 290_000, 'Europe/Vienna'),
    ].map((l) => parseCityLine(l)!);
    const alt = new Map<number, GeoAltName[]>([
      [
        1,
        [
          parseAltNameLine('1\t1\tru\tЛенинград\t\t\t\t1\t\t')!,
          parseAltNameLine('2\t1\tru\tСанкт-Петербург\t1\t\t\t\t\t')!,
          parseAltNameLine('3\t1\tru\tПитер\t\t\t1\t\t\t')!,
        ],
      ],
    ]);
    const rows = buildSeed(cities, alt);
    expect(rows.map((r) => r.id)).toEqual([1, 4, 3, 2]);
    const spb = rows[0]!;
    expect(spb.name_ru).toBe('Санкт-Петербург');
    expect(spb.name_en).toBe('Saint Petersburg');
    expect(spb.aliases).toEqual(expect.arrayContaining(['Ленинград', 'Питер', 'СПб']));
    // без русского названия остаётся английское
    expect(rows.find((r) => r.id === 4)?.name_ru).toBe('Lyon');
  });

  it('ручные алиасы всегда в сиде и первыми, лимит только для алиасов GeoNames', () => {
    const spb = parseCityLine(
      cityLine(1, 'Saint Petersburg', 'PPLA', 'RU', 5_000_000, 'Europe/Moscow'),
    )!;
    const geo = Array.from({ length: 15 }, (_, i) =>
      parseAltNameLine(`${i + 10}\t1\tru\tСтарое имя ${i}\t\t\t\t\t\t`)!,
    );
    geo.push(parseAltNameLine('99\t1\tru\tСанкт-Петербург\t1\t\t\t\t\t')!);
    const [row] = buildSeed([spb], new Map([[1, geo]]));
    expect(row!.name_ru).toBe('Санкт-Петербург');
    expect(row!.aliases.slice(0, 4)).toEqual(['Питер', 'СПб', 'Петербург', 'Ленинград']);
    expect(row!.aliases).toHaveLength(4 + MAX_ALIASES);
    expect(new Set(row!.aliases).size).toBe(row!.aliases.length);
  });

  it('регион: из admin1CodesASCII и русского названия региона, чтобы различать тёзок', () => {
    const admin = [
      'RU.41\tMurmansk\tMurmansk\t524304',
      'RU.42\tKaliningrad\tKaliningrad\t554230',
    ].map((l) => parseAdmin1Line(l)!);
    expect(parseAdmin1Line('битая')).toBeNull();
    expect(admin1Ids(admin)).toEqual(new Set([524304, 554230]));
    const cities = [
      cityLine(10, 'Kirovsk', 'PPL', 'RU', 26_000, 'Europe/Moscow', '41'),
      cityLine(11, 'Sovetsk', 'PPL', 'RU', 40_000, 'Europe/Kaliningrad', '42'),
      cityLine(12, 'Nowhere', 'PPL', 'RU', 20_000, 'Europe/Moscow', '99'),
    ].map((l) => parseCityLine(l)!);
    const alt = new Map<number, GeoAltName[]>([
      [524304, [parseAltNameLine('1\t524304\tru\tМурманская область\t1\t\t\t\t\t')!]],
    ]);
    const rows = buildSeed(cities, alt, new Map(admin.map((a) => [a.key, a])));
    const by = new Map(rows.map((r) => [r.id, r.admin1_ru]));
    expect(by.get(10)).toBe('Мурманская область');
    // без русского названия региона: английское
    expect(by.get(11)).toBe('Kaliningrad');
    expect(by.get(12)).toBeNull();
  });

  it('сид кодируется и читается обратно', () => {
    const rows = [
      {
        id: 1,
        name_ru: 'Москва',
        name_en: 'Moscow',
        country: 'RU',
        lat: 55.75,
        lon: 37.61,
        tz: 'Europe/Moscow',
        population: 1,
        aliases: [],
      },
    ];
    expect(decodeSeed(encodeSeed(rows))).toEqual(rows);
  });

  it('сид в репо валиден: уникальные id, нужные города и алиасы на месте', () => {
    const rows = decodeSeed(readFileSync(citiesSeedPath));
    expect(rows.length).toBeGreaterThan(100);
    expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length);
    const byName = new Map(rows.map((r) => [r.name_ru, r]));
    expect(byName.get('Москва')?.tz).toBe('Europe/Moscow');
    expect(byName.get('Санкт-Петербург')?.aliases).toContain('Питер');
    expect(byName.get('Алматы')?.country).toBe('KZ');
    for (const r of rows) {
      expect(() => new Intl.DateTimeFormat('en', { timeZone: r.tz })).not.toThrow();
    }
  });
});
