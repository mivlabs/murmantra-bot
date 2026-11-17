import { z } from 'zod';

export const SUITS = ['wands', 'cups', 'swords', 'pentacles'] as const;
export type Suit = (typeof SUITS)[number];

export const YES_NO_VALUES = ['yes', 'no', 'maybe'] as const;
export type YesNo = (typeof YES_NO_VALUES)[number];

const text = z.string().trim().min(1);

export const cardSchema = z
  .object({
    id: z.string().regex(/^(major-\d{2}|(wands|cups|swords|pentacles)-\d{2})-[a-z-]+$/),
    name_ru: text,
    arcana: z.enum(['major', 'minor']),
    suit: z.enum(SUITS).nullable(),
    /** major: 0..21; minor: 1..14 (11 паж, 12 рыцарь, 13 королева, 14 король) */
    rank: z.number().int().min(0).max(21),
    keywords_upright: z.array(text).min(3).max(6),
    keywords_reversed: z.array(text).min(3).max(6),
    meaning_upright: text,
    meaning_reversed: text,
    yes_no: z.enum(YES_NO_VALUES),
  })
  .superRefine((card, ctx) => {
    if (card.arcana === 'major' && card.suit !== null) {
      ctx.addIssue({ code: 'custom', message: 'major arcana must have suit=null', path: ['suit'] });
    }
    if (card.arcana === 'minor' && (card.suit === null || card.rank < 1 || card.rank > 14)) {
      ctx.addIssue({
        code: 'custom',
        message: 'minor arcana needs suit and rank 1..14',
        path: ['rank'],
      });
    }
  });

export type Card = z.infer<typeof cardSchema>;

export const deckSchema = z.array(cardSchema);
export type Deck = z.infer<typeof deckSchema>;

export type DeckKind = 'majors' | 'full';

export interface DrawnCard {
  cardId: string;
  reversed: boolean;
}
