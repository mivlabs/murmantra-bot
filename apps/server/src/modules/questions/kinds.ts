import type { ReadingKind } from '@ezokot/contracts';
import type { Classification } from '../../llm/classify';

/** Что лежит в `questions.classification` (docs/data-model.md, раздел «Вопросы»). */
export interface StoredClassification {
  topic: Classification['topic'];
  house: number;
  quesited: string;
  is_yes_no: boolean;
  safety: 'ok';
}

/**
 * Какие продукты подходят к вопросу (docs/business-processes.md 2.1а): да/нет только для закрытого
 * вопроса, «Что он думает» только про отношения, три карты и хорар всегда.
 */
export function allowedKindsFor(
  c: Pick<StoredClassification, 'topic' | 'is_yes_no'>,
): ReadingKind[] {
  const kinds: ReadingKind[] = [];
  if (c.is_yes_no) kinds.push('yesno');
  kinds.push('tarot3');
  if (c.topic === 'love') kinds.push('tarot5');
  kinds.push('horary');
  return kinds;
}
