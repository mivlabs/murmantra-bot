import type { City } from '@ezokot/contracts';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { eq, inArray, notInArray, sql } from 'drizzle-orm';
import type { Db, DbOrTx } from '../../db/client';
import { cities, users } from '../../db/schema';
import { decodeSeed, type CitySeedRow } from './geonames';
import { citySearchString, escapeLike, normalizeCityText } from './normalize';

export type CityRow = typeof cities.$inferSelect;

export const CITIES_LIMIT = 10;

/** Сид рядом с этим модулем в исходниках и рядом с `dist/db/migrate.js` в бандле. */
export const citiesSeedPath = fileURLToPath(
  new URL('../../db/seed/cities.json.gz', import.meta.url),
);

export function toCityView(c: CityRow): City {
  return {
    id: c.id,
    name_ru: c.nameRu,
    name_en: c.nameEn,
    country: c.country,
    admin1_ru: c.admin1Ru,
    tz: c.tz,
    population: c.population,
  };
}

/**
 * Поиск города (`GET /cities?q=`): подстрока или похожесть по триграммам (`%>`, word_similarity)
 * по строке поиска с алиасами. Сначала те, чьё название начинается с запроса, затем по населению.
 */
export async function searchCities(db: DbOrTx, q: string): Promise<City[]> {
  const n = normalizeCityText(q);
  if (!n) return [];
  const like = `%${escapeLike(n)}%`;
  const prefix = `${escapeLike(n)}%`;
  const rows = await db
    .select()
    .from(cities)
    .where(sql`(${cities.search} like ${like} escape '\\' or ${cities.search} %> ${n})`)
    .orderBy(
      sql`(${cities.search} like ${prefix} escape '\\') desc`,
      sql`${cities.population} desc`,
      cities.id,
    )
    .limit(CITIES_LIMIT);
  return rows.map(toCityView);
}

/**
 * Ближайший город к точке (`POST /cities/nearest`) по расстоянию на сфере, не дальше `maxKm`.
 * Координаты нигде не сохраняются: только аргументы запроса.
 */
export async function nearestCity(
  db: DbOrTx,
  lat: number,
  lon: number,
  maxKm: number,
): Promise<City | null> {
  // Гаверсинус в SQL: справочник ~30 тыс. строк, полный проход дешевле индекса по гео.
  const km = sql<number>`(12742 * asin(sqrt(
      power(sin(radians(${cities.lat} - ${lat}) / 2), 2) +
      cos(radians(${lat})) * cos(radians(${cities.lat})) *
      power(sin(radians(${cities.lon} - ${lon}) / 2), 2)
    )))`;
  const [row] = await db
    .select({ city: cities, km })
    .from(cities)
    .orderBy(km, sql`${cities.population} desc`)
    .limit(1);
  if (!row || Number(row.km) > maxKm) return null;
  return toCityView(row.city);
}

export async function getCity(db: DbOrTx, id: number): Promise<CityRow | null> {
  const [row] = await db.select().from(cities).where(eq(cities.id, id));
  return row ?? null;
}

export async function readCitiesSeed(path = citiesSeedPath): Promise<CitySeedRow[]> {
  return decodeSeed(await readFile(path));
}

export interface SeedLoadResult {
  upserted: number;
  /**
   * Пользователи, перенесённые с устаревшего города на единственный город сида с тем же
   * `name_ru` и страной.
   */
  remapped: number;
  deleted: number;
  /** Устаревшие города, которые не удалось ни перенести, ни удалить (на них ссылаются). */
  kept: number[];
}

const BATCH = 500;

/**
 * Сид меньше этой доли текущей таблицы считаем усечённым (битый файл, сборка не из того дампа):
 * загрузчик падает и ничего не трогает, иначе удалил бы большую часть справочника.
 */
export const SEED_MIN_RATIO = 0.5;

export class CitiesSeedTruncatedError extends Error {
  constructor(
    readonly seedRows: number,
    readonly tableRows: number,
  ) {
    super(
      `Сид городов подозрительно мал: ${seedRows} строк при ${tableRows} в таблице cities ` +
        `(меньше ${SEED_MIN_RATIO * 100}%). Ничего не изменено. Проверь src/db/seed/cities.json.gz ` +
        '(пересобери `pnpm -F server cities:import`) или почисти таблицу вручную, если так задумано.',
    );
    this.name = 'CitiesSeedTruncatedError';
  }
}

/**
 * Загружает сид в `cities`: upsert по id (geonameid), затем убирает города, которых нет в сиде.
 * Пользователей с устаревшим городом переносит на город с тем же `name_ru` и страной, если
 * такой в сиде ровно один; иначе старый город остаётся (`kept`).
 * Идемпотентно: повторный запуск ничего не меняет. Усечённый сид (меньше `SEED_MIN_RATIO` строк
 * таблицы) отвергается до любых изменений: `CitiesSeedTruncatedError`.
 */
export async function loadCitiesSeed(
  db: Db,
  rows: readonly CitySeedRow[],
): Promise<SeedLoadResult> {
  const ids = [...new Set(rows.map((r) => r.id))];
  if (ids.length !== rows.length) throw new Error('cities seed: повторяющиеся id');
  return db.transaction(async (tx) => {
    const [cnt] = await tx.select({ n: sql<string>`count(*)` }).from(cities);
    const tableRows = Number(cnt?.n ?? 0);
    if (rows.length < tableRows * SEED_MIN_RATIO) {
      throw new CitiesSeedTruncatedError(rows.length, tableRows);
    }
    for (let i = 0; i < rows.length; i += BATCH) {
      const values = rows.slice(i, i + BATCH).map((r) => ({
        id: r.id,
        nameRu: r.name_ru,
        nameEn: r.name_en,
        country: r.country,
        admin1Ru: r.admin1_ru ?? null,
        lat: r.lat,
        lon: r.lon,
        tz: r.tz,
        population: r.population,
        search: citySearchString(r.name_ru, r.aliases),
      }));
      await tx
        .insert(cities)
        .values(values)
        .onConflictDoUpdate({
          target: cities.id,
          set: {
            nameRu: sql`excluded.name_ru`,
            nameEn: sql`excluded.name_en`,
            country: sql`excluded.country`,
            admin1Ru: sql`excluded.admin1_ru`,
            lat: sql`excluded.lat`,
            lon: sql`excluded.lon`,
            tz: sql`excluded.tz`,
            population: sql`excluded.population`,
            search: sql`excluded.search`,
          },
        });
    }
    if (ids.length === 0) return { upserted: 0, remapped: 0, deleted: 0, kept: [] };

    const stale = await tx.select({ id: cities.id }).from(cities).where(notInArray(cities.id, ids));
    const staleIds = stale.map((s) => s.id);
    if (staleIds.length === 0) return { upserted: rows.length, remapped: 0, deleted: 0, kept: [] };

    // Переносим только при единственном кандидате: из двух тёзок в одной стране (Кировск,
    // Советск) правильный не угадать, такой пользователь остаётся на старом городе (`kept`).
    const remapped = await tx.execute(sql`
      update ${users} u set city_id = n.id
      from ${cities} o
      join ${cities} n on n.name_ru = o.name_ru and n.country = o.country and n.id <> o.id
      where u.city_id = o.id and o.id in ${staleIds} and n.id in ${ids}
        and (
          select count(*) from ${cities} c
          where c.name_ru = o.name_ru and c.country = o.country and c.id in ${ids}
        ) = 1`);
    const referenced = await tx
      .selectDistinct({ id: users.cityId })
      .from(users)
      .where(inArray(users.cityId, staleIds));
    const kept = referenced.map((r) => r.id).filter((id): id is number => id !== null);
    const removable = staleIds.filter((id) => !kept.includes(id));
    if (removable.length > 0) {
      await tx.delete(cities).where(inArray(cities.id, removable));
    }
    return {
      upserted: rows.length,
      remapped: remapped.count,
      deleted: removable.length,
      kept,
    };
  });
}
