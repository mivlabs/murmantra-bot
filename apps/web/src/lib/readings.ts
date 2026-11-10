import type { Reading, ReadingKind } from '@ezokot/contracts';
import { SPREADS, type SpreadId } from '@ezokot/core/browser';

/** Названия видов для истории и подписей. */
export const KIND_LABELS: Record<ReadingKind, string> = {
  daily_card: 'карта дня',
  yesno: 'да или нет',
  tarot3: 'три карты',
  tarot5: 'что он думает',
  tarot7: 'отношения',
  followup: 'уточнение',
  matrix_portrait: 'портрет по матрице',
  matrix_full: 'полная матрица',
  compat_teaser: 'совместимость',
  compat_full: 'совместимость',
  horary: 'хорар',
};

/** Названия видов кредитов (`me.balances`) для строки балансов на главной. */
const CREDIT_LABELS: Record<string, string> = {
  yesno: 'да или нет',
  tarot3: 'три карты',
  tarot5: 'что он думает',
  tarot7: 'отношения',
  followup: 'уточнения',
  matrix_full: 'полная матрица',
  compat: 'совместимость',
  horary: 'хорар',
};

export interface BalanceItem {
  kind: string;
  label: string;
  count: number;
}

/** Положительные балансы в порядке каталога. Незнакомый вид показываем как есть. */
export function balanceItems(
  balances: Readonly<Record<string, number>> | undefined,
): BalanceItem[] {
  if (!balances) return [];
  const order = Object.keys(CREDIT_LABELS);
  return Object.entries(balances)
    .filter(([, n]) => Number.isFinite(n) && n > 0)
    .sort(([a], [b]) => rank(order, a) - rank(order, b))
    .map(([kind, count]) => ({ kind, label: CREDIT_LABELS[kind] ?? kind, count }));
}

const rank = (order: string[], k: string) => {
  const i = order.indexOf(k);
  return i < 0 ? order.length : i;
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
  if (r.status === 'failed') return 'не получилось, можно повторить';
  return 'ещё пишется';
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
