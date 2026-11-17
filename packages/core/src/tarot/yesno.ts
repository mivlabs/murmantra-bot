import { getCard } from './deck';
import type { YesNo } from './types';

/** Вердикт да/нет: перевёрнутая карта инвертирует yes и no, maybe остаётся. */
export function yesNoVerdict(cardId: string, reversed: boolean): YesNo {
  const base = getCard(cardId).yes_no;
  if (!reversed || base === 'maybe') return base;
  return base === 'yes' ? 'no' : 'yes';
}
