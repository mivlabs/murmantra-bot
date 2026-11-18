import type { NatalChartResponse } from '@ezokot/contracts';
import { formatDegree, NATAL_POINT_RU, SIGN_RU } from '@ezokot/core/browser';

/** Натал во фронте: подписи и строки таблицы. Карту считает сервер (`POST /natal`). */

export type NatalPointId = NatalChartResponse['points'][number]['id'];

export const NATAL_GLYPHS: Record<NatalPointId, string> = {
  sun: '☉',
  moon: '☽',
  mercury: '☿',
  venus: '♀',
  mars: '♂',
  jupiter: '♃',
  saturn: '♄',
  uranus: '♅',
  neptune: '♆',
  pluto: '♇',
  node: '☊',
};

const signRu = (sign: string): string =>
  Object.prototype.hasOwnProperty.call(SIGN_RU, sign)
    ? SIGN_RU[sign as keyof typeof SIGN_RU]
    : sign;

export interface NatalRow {
  id: NatalPointId;
  name: string;
  sign: string;
  degree: string;
  house: number | null;
  retrograde: boolean;
}

/** Строки таблицы «планета · знак · градус · дом». */
export function natalRows(chart: NatalChartResponse): NatalRow[] {
  return chart.points.map((p) => ({
    id: p.id,
    name: NATAL_POINT_RU[p.id],
    sign: signRu(p.sign),
    degree: formatDegree(p.degree_in_sign),
    house: p.house,
    retrograde: p.retrograde && p.id !== 'node',
  }));
}

/** Знак по долготе (для ASC и MC). */
export function signOfLon(lon: number): { sign: string; degree: string } {
  const x = ((lon % 360) + 360) % 360;
  const i = Math.min(11, Math.floor(x / 30));
  const keys = Object.keys(SIGN_RU);
  return { sign: signRu(keys[i] ?? ''), degree: formatDegree(x - i * 30) };
}

/** Большая тройка: Солнце, Луна, Асцендент (без времени только две). */
export function bigThree(chart: NatalChartResponse): { title: string; sign: string }[] {
  const of = (id: NatalPointId) => signRu(chart.points.find((p) => p.id === id)?.sign ?? '');
  const out = [
    { title: 'Солнце', sign: of('sun') },
    { title: 'Луна', sign: of('moon') },
  ];
  if (chart.asc !== null) out.push({ title: 'Асцендент', sign: signOfLon(chart.asc).sign });
  return out;
}

export function natalAriaLabel(chart: NatalChartResponse): string {
  const parts = bigThree(chart).map((b) => `${b.title} в знаке ${b.sign}`);
  return `Натальная карта: ${parts.join(', ')}`;
}

/** «ЧЧ:ММ» из ввода или null, если не похоже на время. */
export function parseTime(raw: string): string | null {
  const m = /^(\d{1,2})[:.\s]?(\d{2})$/.exec(raw.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const mm = Number(m[2]);
  if (h > 23 || mm > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}
