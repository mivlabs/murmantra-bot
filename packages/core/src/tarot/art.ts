import { MAJORS_DECK } from './deck';

export interface CardArt {
  path: string;
  /** false, пока файла арта нет: клиент показывает плейсхолдер */
  hasArt: boolean;
}

/**
 * Карты, для которых арт лежит в apps/web/public/assets/arcana/<id>.webp. Сейчас это все 22
 * старших аркана; младшие добавлять по мере появления файлов.
 */
const CARDS_WITH_ART: ReadonlySet<string> = new Set<string>(MAJORS_DECK.map((c) => c.id));

export const ART_MANIFEST: Readonly<Record<string, CardArt>> = Object.fromEntries(
  MAJORS_DECK.map((c) => [
    c.id,
    { path: `/assets/arcana/${c.id}.webp`, hasArt: CARDS_WITH_ART.has(c.id) },
  ]),
);

export function getCardArt(cardId: string): CardArt | undefined {
  return ART_MANIFEST[cardId];
}
