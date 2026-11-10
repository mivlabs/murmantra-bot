export interface ParsedReading {
  title: string;
  paragraphs: string[];
  advice: string;
  quote: string;
}

export const QUOTE_MAX = 120;

/** Обрезает по границе слова до `max` символов (с учётом «…»). */
export function truncateAtWord(text: string, max = QUOTE_MAX): string {
  const t = text.trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(' ');
  const base = lastSpace > max / 3 ? cut.slice(0, lastSpace) : cut;
  return `${base.replace(/[\s,;:\-–—]+$/u, '')}…`;
}

/** Первое предложение текста (до . ! ? …), иначе весь текст. */
export function firstSentence(text: string): string {
  const t = text.trim();
  const m = /^[\s\S]*?[.!?…](?=\s|$)/u.exec(t);
  return (m ? m[0] : t).trim();
}

function cleanInline(s: string): string {
  return s.replace(/^[*_\s]+|[*_\s]+$/gu, '').trim();
}

function stripQuoteMarks(s: string): string {
  return s
    .trim()
    .replace(/^[«"“„]+|[»"”]+$/gu, '')
    .trim();
}

type Section = 'body' | 'advice' | 'quote';

// `\b` в JS не понимает кириллицу, поэтому граница слова через lookahead.
const H2_ADVICE = /^##\s*совет(?![\p{L}\p{N}_])/iu;
const H2_QUOTE = /^##\s*цитата(?![\p{L}\p{N}_])/iu;
const H1 = /^#(?!#)\s*(.*)$/u;

/**
 * Размеченный текст (`# Заголовок`, абзацы, `## Совет`, `## Цитата`) в структуру.
 * Не бросает исключений: что не удалось разобрать, остаётся в `paragraphs`.
 * Если цитаты нет или она пустая, берём первое предложение первого абзаца (для карточки шеринга).
 */
export function parseReading(raw: string): ParsedReading {
  const lines = raw.replace(/\r\n?/g, '\n').split('\n');
  let title = '';
  let section: Section = 'body';
  const body: string[] = [];
  const advice: string[] = [];
  const quote: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (H2_ADVICE.test(trimmed)) {
      section = 'advice';
      continue;
    }
    if (H2_QUOTE.test(trimmed)) {
      section = 'quote';
      continue;
    }
    const h1 = H1.exec(trimmed);
    if (h1 && !title && body.every((l) => l === '')) {
      title = cleanInline(h1[1] ?? '');
      continue;
    }
    if (trimmed.startsWith('## ')) {
      // неизвестный подзаголовок: оставляем его текст абзацем, а не теряем
      (section === 'body' ? body : section === 'advice' ? advice : quote).push(
        trimmed.slice(3).trim(),
      );
      continue;
    }
    (section === 'body' ? body : section === 'advice' ? advice : quote).push(trimmed);
  }

  const toParagraphs = (ls: string[]) =>
    ls
      .join('\n')
      .split(/\n{2,}|\n\s*\n/u)
      .map((p) => p.replace(/\s*\n\s*/g, ' ').trim())
      .filter(Boolean);

  const paragraphs = toParagraphs(body);
  const adviceText = toParagraphs(advice).join(' ');
  let quoteText = stripQuoteMarks(toParagraphs(quote).join(' '));
  if (!quoteText && paragraphs[0]) quoteText = firstSentence(paragraphs[0]);

  return {
    title,
    paragraphs,
    advice: adviceText,
    quote: truncateAtWord(quoteText, QUOTE_MAX),
  };
}
