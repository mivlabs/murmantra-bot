import type { Reading, ReadingKind } from '@ezokot/contracts';
import { SPREADS, type SpreadId } from '@ezokot/core/browser';

/** Названия видов для подписей на обороте листка и в истории. */
export const KIND_LABELS: Record<ReadingKind, string> = {
  daily_card: 'Карта дня',
  yesno: 'Одна карта',
  tarot3: 'Три карты',
  tarot5: 'Что он думает',
  tarot7: 'Отношения',
  followup: 'Уточнение',
  matrix_portrait: 'Портрет',
  matrix_full: 'Полная матрица',
  compat_teaser: 'Совместимость',
  compat_full: 'Совместимость',
  horary: 'По звёздам',
  natal_full: 'Натальная карта',
};

export interface DrawnCardView {
  cardId: string;
  reversed: boolean;
}

export type Verdict = 'yes' | 'no' | 'maybe';

/** Карты из `reading.input` (таро: `{cards: [{cardId, reversed}]}`). Не тот формат → []. */
export function cardsFromInput(input: unknown): DrawnCardView[] {
  if (typeof input !== 'object' || input === null) return [];
  const cards = (input as { cards?: unknown }).cards;
  if (!Array.isArray(cards)) return [];
  const out: DrawnCardView[] = [];
  for (const c of cards) {
    if (typeof c !== 'object' || c === null) continue;
    const { cardId, reversed } = c as { cardId?: unknown; reversed?: unknown };
    if (typeof cardId === 'string' && cardId) out.push({ cardId, reversed: reversed === true });
  }
  return out;
}

/** Вердикт да/нет: из готового output или из input (его считает сервер сразу при создании). */
export function verdictOf(reading: Pick<Reading, 'input' | 'output'> | null): Verdict | null {
  if (!reading) return null;
  const v = reading.output?.verdict ?? (reading.input as { verdict?: unknown }).verdict;
  return v === 'yes' || v === 'no' || v === 'maybe' ? v : null;
}

export const VERDICT_LABELS: Record<Verdict, string> = {
  yes: 'Да',
  no: 'Нет',
  maybe: 'Может быть',
};

/** Что написать в строке истории: заголовок готового ответа или состояние. */
export function historyTitle(r: Pick<Reading, 'status' | 'output' | 'kind'>): string {
  if (r.output?.title) return r.output.title;
  if (r.status === 'failed') return 'Не получилось, вопрос вернулся в запас';
  return 'Ещё пишется';
}

/** Виды, которые можно открыть отдельным экраном из истории. */
export function readingPath(r: Pick<Reading, 'id' | 'kind' | 'pair_id'>): string {
  if (r.kind === 'matrix_portrait') return '/portrait';
  // Тизер и полный разбор пары открываются на экране пары (там и кнопка полного разбора).
  if ((r.kind === 'compat_teaser' || r.kind === 'compat_full') && r.pair_id) {
    return `/compat/${encodeURIComponent(r.pair_id)}`;
  }
  return `/readings/${r.id}`;
}

/** Подписи позиций по спреду из `reading.input.spread`. Спред незнакомый или карт не столько → []. */
export function positionLabels(input: unknown, count: number): string[] {
  if (typeof input !== 'object' || input === null) return [];
  const spread = (input as { spread?: unknown }).spread;
  if (typeof spread !== 'string' || !Object.prototype.hasOwnProperty.call(SPREADS, spread))
    return [];
  const positions = SPREADS[spread as SpreadId].positions;
  return positions.length === count ? positions.map((p) => p.name_ru) : [];
}
