import type { NatalChartResponse, NatalRequest } from '@ezokot/contracts';
import { AstroError, buildNatalChart, localToUtc, type NatalChart } from '@ezokot/core';
import type { DbOrTx } from '../../db/client';
import { AppError } from '../../errors';
import { getCity } from '../cities/cities';

/** Без времени рождения карта строится на местный полдень: Луна ошибается не больше чем на ~7°. */
const NOON = { hh: 12, mm: 0 };

/**
 * Натальная карта для бесплатного калькулятора: город из справочника (координаты и пояс),
 * местное время → UTC по истории пояса, расчёт в `core/natal`. Ничего не пишет в БД и не логирует
 * дату рождения (CLAUDE.md, правило 4).
 */
export async function natalChart(
  db: DbOrTx,
  req: NatalRequest,
  now: Date = new Date(),
): Promise<NatalChartResponse> {
  const city = await getCity(db, req.city_id);
  if (!city) throw new AppError('not_found', 'Такого города нет в справочнике', 404);
  const [y, m, d] = req.birth_date.split('-').map(Number) as [number, number, number];
  const probe = new Date(Date.UTC(y, m - 1, d));
  if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== m - 1 || probe.getUTCDate() !== d) {
    throw new AppError('validation_error', 'Такой даты не существует, проверь число и месяц', 400);
  }
  if (y < 1900 || probe.getTime() > now.getTime()) {
    throw new AppError('validation_error', 'Нужна дата с 1900 года по сегодня', 400);
  }
  const time = req.birth_time
    ? { hh: Number(req.birth_time.slice(0, 2)), mm: Number(req.birth_time.slice(3, 5)) }
    : NOON;
  try {
    const dateUtc = localToUtc({ y, m, d, ...time }, city.tz);
    const chart = buildNatalChart({
      dateUtc,
      lat: city.lat,
      lon: city.lon,
      timeKnown: req.birth_time !== null,
    });
    return natalView(chart, { id: city.id, name_ru: city.nameRu, tz: city.tz });
  } catch (err) {
    if (err instanceof AstroError) {
      throw new AppError('validation_error', 'Не получилось построить карту для этой даты', 400);
    }
    throw err;
  }
}

/** Карта из `core/natal` в формат API. */
export function natalView(chart: NatalChart, city: NatalChartResponse['city']): NatalChartResponse {
  return {
    moment_utc: chart.dateUtc,
    time_known: chart.timeKnown,
    city,
    house_system: chart.houseSystem,
    asc: chart.asc,
    mc: chart.mc,
    cusps: chart.cusps,
    points: chart.points.map((p) => ({
      id: p.id,
      lon: p.lon,
      sign: p.sign,
      degree_in_sign: p.degreeInSign,
      house: p.house,
      retrograde: p.retrograde,
    })),
    aspects: chart.aspects,
  };
}
