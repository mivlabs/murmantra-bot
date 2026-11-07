import raw from './deck.ru.json';
import { deckSchema, type Card, type DeckKind } from './types';

/** Полная колода из 78 карт (валидируется схемой при загрузке модуля). */
export const FULL_DECK: readonly Card[] = deckSchema.parse(raw);

/** Активная в MVP колода: 22 старших аркана. */
export const MAJORS_DECK: readonly Card[] = FULL_DECK.filter((c) => c.arcana === 'major');

const BY_ID: ReadonlyMap<string, Card> = new Map(FULL_DECK.map((c) => [c.id, c]));

export function getDeck(kind: DeckKind): readonly Card[] {
  return kind === 'full' ? FULL_DECK : MAJORS_DECK;
}

export function getCard(cardId: string): Card {
  const card = BY_ID.get(cardId);
  if (!card) throw new Error(`Unknown card id: ${cardId}`);
  return card;
}
