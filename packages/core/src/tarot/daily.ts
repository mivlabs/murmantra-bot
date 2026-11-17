import { getCard, getDeck } from './deck';
import { seededRng } from './rng';
import type { DeckKind, DrawnCard } from './types';

/**
 * Карта дня на листке календаря. Без LLM и без случайности в момент запроса: карта считается из
 * id пользователя и локальной даты, поэтому листок показывается мгновенно и одинаково на любом
 * устройстве. Колода делится на блоки по числу карт: внутри блока карты не повторяются, на стыке
 * блоков вчерашняя карта тоже не выпадает второй раз подряд.
 */

const DAY_MS = 86_400_000;

/** FNV-1a, 32 бита. */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Номер дня от эпохи для `YYYY-MM-DD`. */
function dayNumber(localDate: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(localDate);
  if (!m) throw new RangeError(`localDate must be YYYY-MM-DD, got ${localDate}`);
  const t = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (Number.isNaN(t)) throw new RangeError(`bad date ${localDate}`);
  return Math.floor(t / DAY_MS);
}

function shuffled(ids: readonly string[], seed: number): string[] {
  const rng = seededRng(seed);
  const out = [...ids];
  for (let i = out.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    const a = out[i] as string;
    out[i] = out[j] as string;
    out[j] = a;
  }
  return out;
}

function block(userId: number, index: number, ids: readonly string[]): string[] {
  const cur = shuffled(ids, hash(`${userId}:daily:${index}`));
  if (ids.length < 3) return cur;
  // Стык блоков: первая карта нового не должна совпасть с последней карты прошлого.
  const prev = shuffled(ids, hash(`${userId}:daily:${index - 1}`));
  if (cur[0] === prev[prev.length - 1]) {
    const a = cur[0] as string;
    cur[0] = cur[1] as string;
    cur[1] = a;
  }
  return cur;
}

/** Шанс перевёрнутой карты дня: как в раскладах. */
export const DAILY_REVERSED_CHANCE = 0.3;

export function drawDaily(userId: number, localDate: string, deck: DeckKind = 'majors'): DrawnCard {
  const ids = getDeck(deck).map((c) => c.id);
  const day = dayNumber(localDate);
  const n = ids.length;
  const index = Math.floor(day / n);
  const cardId = block(userId, index, ids)[((day % n) + n) % n] as string;
  const reversed = hash(`${userId}:rev:${localDate}`) % 1000 < DAILY_REVERSED_CHANCE * 1000;
  return { cardId, reversed };
}

export interface DailyLeafText {
  /** Название карты. */
  title: string;
  /** Значение карты на день. */
  paragraphs: string[];
  /** Короткая строка «на что смотреть сегодня». */
  advice: string;
  /** Одна фраза для лицевой стороны листка и для сторис. */
  quote: string;
}

function firstSentence(text: string): string {
  const m = /^.*?[.!?…](?=\s|$)/u.exec(text.trim());
  return (m ? m[0] : text).trim();
}

/** Текст листка из готовых значений колоды. */
export function dailyLeafText(drawn: DrawnCard): DailyLeafText {
  const card = getCard(drawn.cardId);
  const meaning = drawn.reversed ? card.meaning_reversed : card.meaning_upright;
  const keywords = (drawn.reversed ? card.keywords_reversed : card.keywords_upright).slice(0, 2);
  return {
    title: card.name_ru,
    paragraphs: [meaning],
    advice: keywords.length ? `На что смотреть сегодня: ${keywords.join(', ')}.` : '',
    quote: firstSentence(meaning),
  };
}
