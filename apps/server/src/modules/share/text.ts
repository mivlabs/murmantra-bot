/**
 * Текст для карточки: только то, что умеют наши шрифты (латиница, кириллица, цифры, обычная
 * пунктуация). Звёздочки (⭐ ★ ✦ ✨ 🌟) сводятся к одной ⭐, которую рендер рисует картинкой;
 * остальные эмодзи и экзотика выбрасываются, чтобы не было «квадратиков».
 */

export const STAR = '⭐';
export const QUOTE_MAX = 120;

const STARS = /(?:⭐|★|☆|✦|✧|✨|\u{1F31F})️?/gu;
// Разрешённое: латиница (с Latin-1), кириллица, цифры, пробел, типографская пунктуация.
const NOT_ALLOWED = /[^A-Za-zÀ-ÿЀ-џ0-9 .,:;!?'"()\-–—«»„“”‘’…·%№+=/&*⭐]/gu;

export function cleanText(raw: string): string {
  return (
    raw
      // разметка, которую может оставить LLM
      .replace(/[*_#`>]+/g, '')
      .replace(STARS, STAR)
      .replace(/\s+/g, ' ')
      .replace(NOT_ALLOWED, '')
      .replace(/ {2,}/g, ' ')
      .trim()
  );
}

/** Обрезает по слову до `max` символов (с «…»). */
export function clamp(text: string, max: number): string {
  const chars = Array.from(text);
  if (chars.length <= max) return text;
  const cut = chars.slice(0, max - 1).join('');
  const space = cut.lastIndexOf(' ');
  const base = space > max * 0.6 ? cut.slice(0, space) : cut;
  return `${base.replace(/[\s,;:.\-–—]+$/u, '')}…`;
}

/** Цитата ≤ 120 символов. */
export function quoteText(raw: string): string {
  return clamp(cleanText(raw), QUOTE_MAX);
}

/** Имя для карточки пары: чистое, до 24 символов. */
export function nameText(raw: string | null | undefined, fallback: string): string {
  const v = cleanText(raw ?? '');
  return clamp(v || fallback, 24);
}

/** `https://t.me/ezokot_bot/app` → `t.me/ezokot_bot/app` (подпись внизу карточки). */
export function displayLink(url: string): string {
  try {
    const u = new URL(url);
    return `${u.host}${u.pathname}`.replace(/\/+$/, '');
  } catch {
    return url;
  }
}
