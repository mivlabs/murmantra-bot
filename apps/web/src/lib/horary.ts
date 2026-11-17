import { HoraryTiming, StreamChart, type Reading } from '@ezokot/contracts';

/**
 * Хорар во фронте: данные колеса и ответа из `reading.input` / события `chart`, геометрия колеса
 * (долгота → точка на круге, разведение глифов) и подписи. Считает карту сервер (`core/astro`),
 * здесь только раскладка для показа.
 */

export type PlanetId = StreamChart['planets'][number]['id'];

export const PLANET_GLYPHS: Record<PlanetId, string> = {
  sun: '☉',
  moon: '☽',
  mercury: '☿',
  venus: '♀',
  mars: '♂',
  jupiter: '♃',
  saturn: '♄',
};

export const PLANET_RU: Record<PlanetId, string> = {
  sun: 'Солнце',
  moon: 'Луна',
  mercury: 'Меркурий',
  venus: 'Венера',
  mars: 'Марс',
  jupiter: 'Юпитер',
  saturn: 'Сатурн',
};

/** Знаки по порядку от Овна; индекс = floor(lon / 30). */
export const SIGN_GLYPHS = [
  '♈',
  '♉',
  '♊',
  '♋',
  '♌',
  '♍',
  '♎',
  '♏',
  '♐',
  '♑',
  '♒',
  '♓',
] as const;

const isPlanet = (v: unknown): v is PlanetId =>
  typeof v === 'string' && Object.prototype.hasOwnProperty.call(PLANET_GLYPHS, v);

/** Колесо из готового reading (`input.wheel`, его кладёт сервер) или null. */
export function wheelFromInput(input: unknown): StreamChart | null {
  if (typeof input !== 'object' || input === null) return null;
  const r = StreamChart.safeParse((input as { wheel?: unknown }).wheel);
  return r.success ? r.data : null;
}

export type TestimonyStance = 'positive' | 'negative' | 'neutral';

export interface TestimonyView {
  id: string;
  stance: TestimonyStance;
  /** Справочное (кто есть кто), без веса. */
  reference: boolean;
  text: string;
  /** Глиф планеты, о которой речь, если понятно из данных. */
  glyph: string | null;
}

/** Свидетельства движка из `input.judgement` в порядке движка (справочные первыми). */
export function testimoniesFromInput(input: unknown): TestimonyView[] {
  if (typeof input !== 'object' || input === null) return [];
  const j = (input as { judgement?: unknown }).judgement;
  if (typeof j !== 'object' || j === null) return [];
  const list = (j as { testimonies?: unknown }).testimonies;
  if (!Array.isArray(list)) return [];
  const out: TestimonyView[] = [];
  for (const t of list) {
    if (typeof t !== 'object' || t === null) continue;
    const { id, kind, weight, text_ru_short, data } = t as Record<string, unknown>;
    if (typeof id !== 'string' || typeof text_ru_short !== 'string' || !text_ru_short) continue;
    const stance: TestimonyStance = kind === 'positive' || kind === 'negative' ? kind : 'neutral';
    out.push({
      id,
      stance,
      reference: weight === 0,
      text: text_ru_short,
      glyph: glyphOf(data),
    });
  }
  return out;
}

function glyphOf(data: unknown): string | null {
  if (typeof data !== 'object' || data === null) return null;
  const d = data as Record<string, unknown>;
  for (const k of ['planet', 'by', 'a', 'from']) {
    const v = d[k];
    if (isPlanet(v)) return PLANET_GLYPHS[v];
  }
  const pair = d.pair;
  if (typeof pair === 'string') {
    const first = pair.split('-')[0];
    if (isPlanet(first)) return PLANET_GLYPHS[first];
  }
  return null;
}

/** Срок из output (готовый) или из суждения в input (известен сразу, до текста). */
export function timingOf(r: Pick<Reading, 'input' | 'output'>): HoraryTiming | null {
  if (r.output?.timing) return r.output.timing;
  const j = (r.input as { judgement?: unknown }).judgement;
  if (typeof j !== 'object' || j === null) return null;
  const t = HoraryTiming.safeParse((j as { timing?: unknown }).timing);
  return t.success ? t.data : null;
}

export type HoraryVerdict = StreamChart['verdict'];

/** Подписи вердикта как у сервера (`verdict_label`), пока текст ещё пишется. */
export const HORARY_VERDICT_LABELS: Record<HoraryVerdict, string> = {
  yes: 'Скорее да',
  no: 'Скорее нет',
  unclear: 'Пока рано',
};

/** Вердикт движка: из готового ответа, из колеса стрима или из суждения в `input`. */
export function horaryVerdictOf(
  r: Pick<Reading, 'input' | 'output'>,
  chart: StreamChart | null,
): HoraryVerdict | null {
  const v = r.output?.verdict ?? chart?.verdict ?? judgementVerdict(r.input);
  return v === 'yes' || v === 'no' || v === 'unclear' ? v : null;
}

/** Вердикт для крупной подписи: готовый `verdict_label`, иначе по вердикту движка. */
export function verdictLabelOf(
  r: Pick<Reading, 'input' | 'output'>,
  chart: StreamChart | null,
): string | null {
  if (r.output?.verdict_label) return r.output.verdict_label;
  const v = horaryVerdictOf(r, chart);
  return v ? HORARY_VERDICT_LABELS[v] : null;
}

function judgementVerdict(input: unknown): unknown {
  if (typeof input !== 'object' || input === null) return null;
  const j = (input as { judgement?: unknown }).judgement;
  return typeof j === 'object' && j !== null ? (j as { verdict?: unknown }).verdict : null;
}

/** Почему хорар не построился (за полярным кругом): текст из `input.failure`. */
export function horaryFailureOf(input: unknown): { code: string; message: string } | null {
  if (typeof input !== 'object' || input === null) return null;
  const f = (input as { failure?: unknown }).failure;
  if (typeof f !== 'object' || f === null) return null;
  const { code, message } = f as Record<string, unknown>;
  return typeof code === 'string' && typeof message === 'string' ? { code, message } : null;
}

// ---------- геометрия колеса ----------

const norm360 = (d: number) => ((d % 360) + 360) % 360;

/**
 * Экранный угол (градусы, против часовой от «3 часов») для эклиптической долготы: ASC слева
 * (180°), знаки идут против часовой, как в классической карте.
 */
export function screenAngle(lon: number, asc: number): number {
  return norm360(180 + lon - asc);
}

/** Точка на круге радиуса r для экранного угла (SVG: y вниз). */
export function polar(angleDeg: number, r: number): { x: number; y: number } {
  const a = (angleDeg * Math.PI) / 180;
  return { x: round(r * Math.cos(a)), y: round(-r * Math.sin(a)) };
}

const round = (v: number) => Math.round(v * 100) / 100 + 0;

/** Наименьшее расстояние между углами по кругу, 0..180. */
export function angularDistance(a: number, b: number): number {
  const d = Math.abs(norm360(a) - norm360(b)) % 360;
  return d > 180 ? 360 - d : d;
}

/**
 * Разводит углы по кругу так, чтобы соседние были не ближе `minGap` градусов, сдвигая каждую
 * тесную группу симметрично вокруг её центра. Порядок по кругу сохраняется. Если места не
 * хватает (`n * minGap > 360`), раскладывает равномерно.
 */
export function spreadAngles(angles: readonly number[], minGap: number): number[] {
  const n = angles.length;
  if (n < 2) return angles.map(norm360);
  if (n * minGap >= 360) {
    const order = angles.map((a, i) => ({ a: norm360(a), i })).sort((p, q) => p.a - q.a);
    const out = new Array<number>(n);
    const step = 360 / n;
    order.forEach((p, k) => (out[p.i] = norm360((order[0]?.a ?? 0) + k * step)));
    return out;
  }
  const items = angles.map((a, i) => ({ a: norm360(a), i })).sort((p, q) => p.a - q.a);
  // Режем круг в самом большом промежутке: там разведение не понадобится.
  let cut = 0;
  let widest = -1;
  for (let k = 0; k < n; k++) {
    const cur = items[k]!.a;
    const next = k + 1 < n ? items[k + 1]!.a : items[0]!.a + 360;
    if (next - cur > widest) {
      widest = next - cur;
      cut = (k + 1) % n;
    }
  }
  const base = items[cut]!.a;
  const line = items
    .slice(cut)
    .concat(items.slice(0, cut))
    .map((p) => ({ i: p.i, a: p.a < base ? p.a + 360 : p.a }));

  // Группы: [начало, конец) в line, позиция = центр группы ± шаг.
  type Group = { start: number; end: number; center: number };
  let groups: Group[] = line.map((p, k) => ({ start: k, end: k + 1, center: p.a }));
  const width = (g: Group) => (g.end - g.start - 1) * minGap;
  const lo = (g: Group) => g.center - width(g) / 2;
  const hi = (g: Group) => g.center + width(g) / 2;
  for (let changed = true; changed;) {
    changed = false;
    for (let k = 0; k + 1 < groups.length; k++) {
      const g = groups[k]!;
      const h = groups[k + 1]!;
      if (lo(h) - hi(g) < minGap - 1e-9) {
        const size = h.end - g.start;
        let sum = 0;
        for (let j = g.start; j < h.end; j++) sum += line[j]!.a;
        groups = [
          ...groups.slice(0, k),
          { start: g.start, end: h.end, center: sum / size },
          ...groups.slice(k + 2),
        ];
        changed = true;
        break;
      }
    }
    // Замыкание круга: последняя группа не должна наезжать на первую (+360).
    if (!changed && groups.length > 1) {
      const first = groups[0]!;
      const last = groups[groups.length - 1]!;
      if (lo(first) + 360 - hi(last) < minGap - 1e-9) {
        const shift = (minGap - (lo(first) + 360 - hi(last))) / 2;
        groups[0] = { ...first, center: first.center + shift };
        groups[groups.length - 1] = { ...last, center: last.center - shift };
        changed = true;
      }
    }
  }
  const out = new Array<number>(n);
  for (const g of groups) {
    const start = lo(g);
    for (let j = g.start; j < g.end; j++) out[line[j]!.i] = norm360(start + (j - g.start) * minGap);
  }
  return out;
}

/** Середина дома между куспидами (с учётом перехода через 0°). */
export function houseMidpoint(cusps: readonly number[], house: number): number {
  const a = cusps[house - 1] ?? 0;
  const b = cusps[house % 12] ?? a;
  return norm360(a + norm360(b - a) / 2);
}

export interface AspectLine {
  a: PlanetId;
  b: PlanetId;
  kind: string;
  /** Главный: сходящийся аспект сигнификаторов вопроса. */
  main: boolean;
}

/**
 * Какие аспекты рисовать: сходящиеся аспекты, где участвует хотя бы один сигнификатор. Главный
 * (подсвеченный) — сходящийся между сигнификатором спрашивающей и предмета вопроса.
 */
export function aspectLines(chart: StreamChart): AspectLine[] {
  const { querent, quesited } = chart.significators;
  const sig = new Set([querent, quesited]);
  const out: AspectLine[] = [];
  for (const asp of chart.aspects) {
    if (!asp.applying || !isPlanet(asp.a) || !isPlanet(asp.b)) continue;
    if (!sig.has(asp.a) && !sig.has(asp.b)) continue;
    const main =
      (asp.a === querent && asp.b === quesited) || (asp.a === quesited && asp.b === querent);
    out.push({ a: asp.a, b: asp.b, kind: asp.kind, main });
  }
  // Главный рисуем последним, поверх.
  return out.sort((x, y) => Number(x.main) - Number(y.main));
}

const MONTHS = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];

/** «29 окт, 17:26» в таймзоне пользователя. */
export function momentLabel(iso: string, tz?: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: tz,
      day: 'numeric',
      month: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(d);
  } catch {
    return momentLabel(iso);
  }
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const month = MONTHS[Number(get('month')) - 1] ?? '';
  return `${Number(get('day'))} ${month}, ${get('hour')}:${get('minute')}`;
}
