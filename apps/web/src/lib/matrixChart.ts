import { POINT_IDS, type Matrix, type PointId } from '@ezokot/core/browser';

/**
 * Раскладка классической схемы матрицы (октаграмма из двух квадратов) в координатах viewBox
 * 0..SIZE. Только геометрия: числа считает `calcMatrix` из core, тут их лишь расставляем.
 * Формулы и смысл точек: docs/matrix-method.md.
 */
export const SIZE = 340;
export const CENTER = SIZE / 2;
/** Радиус вершин обоих квадратов. */
export const OUTER_R = 128;

export type PointTier = 'center' | 'personal' | 'ancestral' | 'inner' | 'line';

export interface ChartPoint {
  id: PointId;
  x: number;
  y: number;
  /** Радиус кружка. */
  r: number;
  tier: PointTier;
}

/** Угол на экране (градусы от правой оси по часовой) и вершина каждого угла схемы. */
const VERTEX_ANGLE: Readonly<Record<'A' | 'B' | 'C' | 'D' | 'F' | 'G' | 'H' | 'I', number>> = {
  A: 180, // слева: день
  F: 225, // слева сверху
  B: 270, // сверху: месяц
  G: 315,
  C: 0, // справа: год
  H: 45,
  D: 90, // снизу
  I: 135,
};

/** Точки на луче от центра к углу, доля радиуса: X+E ближе к центру, вторая точка ближе к углу. */
const RAY_NEAR = 0.5;
const RAY_FAR = 0.72;

const polar = (angleDeg: number, k: number) => {
  const a = (angleDeg * Math.PI) / 180;
  const round = (n: number) => Math.round(n * 100) / 100;
  return {
    x: round(CENTER + OUTER_R * k * Math.cos(a)),
    y: round(CENTER + OUTER_R * k * Math.sin(a)),
  };
};

const lerp = (p: { x: number; y: number }, q: { x: number; y: number }, t: number) => ({
  x: Math.round((p.x + (q.x - p.x) * t) * 100) / 100,
  y: Math.round((p.y + (q.y - p.y) * t) * 100) / 100,
});

const R_CENTER = 21;
const R_PERSONAL = 17;
const R_ANCESTRAL = 15;
const R_INNER = 11.5;
const R_LINE = 8.5;

function build(): readonly ChartPoint[] {
  const pts: ChartPoint[] = [{ id: 'E', x: CENTER, y: CENTER, r: R_CENTER, tier: 'center' }];
  for (const id of ['A', 'B', 'C', 'D'] as const) {
    pts.push({ id, ...polar(VERTEX_ANGLE[id], 1), r: R_PERSONAL, tier: 'personal' });
  }
  for (const id of ['F', 'G', 'H', 'I'] as const) {
    pts.push({ id, ...polar(VERTEX_ANGLE[id], 1), r: R_ANCESTRAL, tier: 'ancestral' });
  }
  // Лучи зон: детско-родительский (A), таланты (B), хвост (D), материальная карма (C).
  const rays = [
    ['A', 'parent1', 'parent2'],
    ['B', 'talent1', 'talent2'],
    ['D', 'tail1', 'tail2'],
  ] as const;
  for (const [corner, near, far] of rays) {
    pts.push({ id: near, ...polar(VERTEX_ANGLE[corner], RAY_NEAR), r: R_INNER, tier: 'inner' });
    pts.push({ id: far, ...polar(VERTEX_ANGLE[corner], RAY_FAR), r: R_INNER, tier: 'inner' });
  }
  pts.push({
    id: 'materialKarma',
    ...polar(VERTEX_ANGLE.C, RAY_NEAR),
    r: R_INNER,
    tier: 'inner',
  });
  // Линия благополучия: от tail1 к materialKarma, посередине пересечение каналов.
  // Ключ денег tail1 – moneyCenter – wealthCross, ключ отношений materialKarma – relationsCenter – wealthCross.
  const tail1 = polar(VERTEX_ANGLE.D, RAY_NEAR);
  const karma = polar(VERTEX_ANGLE.C, RAY_NEAR);
  pts.push({ id: 'moneyCenter', ...lerp(tail1, karma, 0.25), r: R_LINE, tier: 'line' });
  pts.push({ id: 'wealthCross', ...lerp(tail1, karma, 0.5), r: R_LINE, tier: 'line' });
  pts.push({ id: 'relationsCenter', ...lerp(tail1, karma, 0.75), r: R_LINE, tier: 'line' });
  return pts;
}

/** Все кружки схемы. Предназначения (небо, земля и т.д.) идут таблицей под схемой. */
export const CHART_POINTS: readonly ChartPoint[] = build();

/** Возраст у вершин: по кругу от A через B, шаг 10 лет. */
export const AGE_MARKS: readonly { age: number; x: number; y: number }[] = (
  ['A', 'F', 'B', 'G', 'C', 'H', 'D', 'I'] as const
).map((id, i) => ({ age: i * 10, ...polar(VERTEX_ANGLE[id], 1.27) }));

/** Квадраты октаграммы: личный (ромб A-B-C-D) и родовой (F-G-H-I). */
export const SQUARES: readonly (readonly { x: number; y: number }[])[] = [
  (['A', 'B', 'C', 'D'] as const).map((id) => polar(VERTEX_ANGLE[id], 1)),
  (['F', 'G', 'H', 'I'] as const).map((id) => polar(VERTEX_ANGLE[id], 1)),
];

/** Оси через центр: A–C, B–D, F–H, G–I. */
export const AXES: readonly [{ x: number; y: number }, { x: number; y: number }][] = (
  [
    ['A', 'C'],
    ['B', 'D'],
    ['F', 'H'],
    ['G', 'I'],
  ] as const
).map(([p, q]) => [polar(VERTEX_ANGLE[p], 1), polar(VERTEX_ANGLE[q], 1)]);

/** Отрезок линии благополучия. */
export const WEALTH_LINE = [
  polar(VERTEX_ANGLE.D, RAY_NEAR),
  polar(VERTEX_ANGLE.C, RAY_NEAR),
] as const;

/** Подписи «деньги» и «любовь» вдоль линии благополучия, на 17 px наружу от неё. */
export const WEALTH_LABELS: readonly { text: string; x: number; y: number }[] = (
  [
    ['ДЕНЬГИ', 0.2],
    ['ЛЮБОВЬ', 0.8],
  ] as const
).map(([text, t]) => {
  const at = lerp(WEALTH_LINE[0], WEALTH_LINE[1], t);
  const off = 17 / Math.SQRT2;
  return { text, x: at.x + off, y: at.y + off };
});

/** Строки расшифровки под схемой: название зоны и её точки по порядку чтения. */
export interface ChartRow {
  title: string;
  ids: readonly PointId[];
}

export const KEY_ROWS: readonly ChartRow[] = [
  { title: 'Личность', ids: ['A'] },
  { title: 'Таланты', ids: ['B'] },
  { title: 'Материальная карма', ids: ['C'] },
  { title: 'Кармическая задача', ids: ['D'] },
  { title: 'Центр', ids: ['E'] },
  { title: 'Кармический хвост', ids: ['tail1', 'tail2', 'D'] },
  { title: 'Канал денег', ids: ['tail1', 'moneyCenter', 'wealthCross'] },
  { title: 'Канал отношений', ids: ['materialKarma', 'relationsCenter', 'wealthCross'] },
  { title: 'Род отца', ids: ['F', 'H'] },
  { title: 'Род матери', ids: ['G', 'I'] },
];

export const PURPOSE_ROWS: readonly ChartRow[] = [
  { title: 'Небо', ids: ['sky'] },
  { title: 'Земля', ids: ['earth'] },
  { title: 'Личное', ids: ['purposePersonal'] },
  { title: 'Мужское', ids: ['male'] },
  { title: 'Женское', ids: ['female'] },
  { title: 'Социальное', ids: ['purposeSocial'] },
  { title: 'Духовное', ids: ['purposeSpiritual'] },
  { title: 'Планетарное', ids: ['purposePlanetary'] },
];

/** «21 – 4 – 10» для строки расшифровки. */
export const rowNumbers = (m: Matrix, row: ChartRow): string =>
  row.ids.map((id) => m[id]).join(' – ');

export interface DateCheck {
  ok: boolean;
  /** Текст ошибки, только когда дата набрана целиком, но не годится. */
  error?: string;
  date?: { y: number; m: number; d: number };
}

/**
 * Дата для калькулятора. Мягче, чем дата рождения в профиле: считают и детей, и подруг, и
 * родителей, поэтому разрешаем любой реальный день с 1900 года по сегодня.
 */
export function checkCalcDate(
  p: { day: string; month: string; year: string },
  now: Date = new Date(),
): DateCheck {
  if (!p.day || !p.month || p.year.length !== 4) return { ok: false };
  const d = Number(p.day);
  const mo = Number(p.month);
  const y = Number(p.year);
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (
    !d ||
    !mo ||
    date.getUTCFullYear() !== y ||
    date.getUTCMonth() !== mo - 1 ||
    date.getUTCDate() !== d
  ) {
    return { ok: false, error: 'Такой даты не существует, проверь число и месяц' };
  }
  if (y < 1900 || date.getTime() > now.getTime()) {
    return { ok: false, error: 'Проверь год: нужна дата с 1900 года по сегодня' };
  }
  return { ok: true, date: { y, m: mo, d } };
}

/**
 * Матрица из `reading.input` (`{matrix: {A, B, …}}`, считает сервер). Не тот формат → null:
 * старый или чужой input просто остаётся без схемы.
 */
export function matrixFromInput(input: unknown): Matrix | null {
  if (typeof input !== 'object' || input === null) return null;
  const raw = (input as { matrix?: unknown }).matrix;
  if (typeof raw !== 'object' || raw === null) return null;
  const m = raw as Record<string, unknown>;
  for (const id of POINT_IDS) {
    const v = m[id];
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 1 || v > 22) return null;
  }
  return m as unknown as Matrix;
}
