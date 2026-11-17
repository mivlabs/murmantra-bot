import type { ReadingText } from '@ezokot/contracts';
import { buildPortrait, POINT_IDS, type Matrix, type Portrait } from '@ezokot/core/browser';

/**
 * Три энергии из `input` reading (`{matrix: {A, B, …}}`, считает сервер). Сами энергии выбирает
 * `buildPortrait` из core, клиент ничего не считает. Не тот формат → null.
 */
export function portraitFromInput(input: unknown): Portrait | null {
  if (typeof input !== 'object' || input === null) return null;
  const matrix = (input as { matrix?: unknown }).matrix;
  if (typeof matrix !== 'object' || matrix === null) return null;
  const m = matrix as Record<string, unknown>;
  for (const id of POINT_IDS) {
    if (typeof m[id] !== 'number') return null;
  }
  try {
    return buildPortrait(m as unknown as Matrix);
  } catch {
    return null;
  }
}

/**
 * Арт аркана матрицы. В матрице 8 это Справедливость, 11 это Сила, 22 это Шут: у этих трёх
 * своя гравюра с номером матрицы, остальные совпадают с колодой.
 */
const MATRIX_ART: Readonly<Record<number, string>> = {
  8: '/assets/arcana/matrix-08-justice.webp',
  11: '/assets/arcana/matrix-11-strength.webp',
  22: '/assets/arcana/matrix-22-fool.webp',
};

export function matrixArt(number: number): string | undefined {
  return MATRIX_ART[number];
}

// Как в llm/parse.ts на сервере: `\b` не понимает кириллицу, границу слова ищем lookahead.
const H2_ADVICE = /^##\s*совет(?![\p{L}\p{N}_])\s*[:.—–-]?\s*(.*)$/iu;
const H2_QUOTE = /^##\s*цитата(?![\p{L}\p{N}_])\s*[:.—–-]?\s*(.*)$/iu;
const H1 = /^#(?!#)\s*(.*)$/u;

export interface StreamSections {
  title: string;
  /** Текст основной части как пришёл (абзацы через пустую строку) для `StreamText`. */
  body: string;
  advice: string;
  quote: string;
  /** Где сейчас пишет модель. */
  section: 'body' | 'advice' | 'quote';
}

const clean = (s: string) => s.replace(/^[*_\s]+|[*_\s]+$/gu, '').trim();
const unquote = (s: string) =>
  s
    .trim()
    .replace(/^[«"“„]+|[»"”]+$/gu, '')
    .trim();
const joinParas = (lines: string[]) =>
  lines
    .join('\n')
    .split(/\n\s*\n/u)
    .map((p) => p.replace(/\s*\n\s*/g, ' ').trim())
    .filter(Boolean);

/**
 * Разметка стрима (`# Заголовок`, абзацы, `## Совет`, `## Цитата`) на части, пока текст ещё
 * дописывается. Незаконченная строка `#…` или `##…` в хвосте не показывается: иначе на долю секунды
 * мелькнёт «## Сов» в тексте. Итоговый вид берём из `reading.output` после `done`.
 */
export function splitStream(raw: string): StreamSections {
  const text = raw.replace(/\r\n?/g, '\n');
  const lines = text.split('\n');
  const lastLine = lines.at(-1) ?? '';
  // Хвост без перевода строки, похожий на начало заголовка: ждём, пока допишется.
  if (/^\s*#/.test(lastLine) && !text.endsWith('\n')) lines.pop();

  let title = '';
  let section: StreamSections['section'] = 'body';
  const body: string[] = [];
  const advice: string[] = [];
  const quote: string[] = [];
  for (const line of lines) {
    const t = line.trim();
    const a = H2_ADVICE.exec(t);
    if (a) {
      section = 'advice';
      if (a[1]) advice.push(a[1]);
      continue;
    }
    const q = H2_QUOTE.exec(t);
    if (q) {
      section = 'quote';
      if (q[1]) quote.push(q[1]);
      continue;
    }
    const h = H1.exec(t);
    if (h && !title && body.every((l) => l === '')) {
      title = clean(h[1] ?? '');
      continue;
    }
    const target = section === 'body' ? body : section === 'advice' ? advice : quote;
    target.push(t.startsWith('## ') ? t.slice(3).trim() : t);
  }
  return {
    title,
    body: joinParas(body).join('\n\n'),
    advice: joinParas(advice).join(' '),
    quote: unquote(joinParas(quote)[0] ?? ''),
    section,
  };
}

/** Готовый текст reading в тот же вид, что и стрим: экран рисует одно и то же. */
export function sectionsFromOutput(out: ReadingText): StreamSections {
  return {
    title: out.title,
    body: out.paragraphs.join('\n\n'),
    advice: out.advice,
    quote: out.quote,
    section: 'quote',
  };
}
