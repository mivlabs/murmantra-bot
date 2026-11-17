import { describe, expect, it } from 'vitest';
import raw from './deck.ru.json';
import { FULL_DECK, MAJORS_DECK, getCard, getDeck } from './deck';
import { cardSchema, deckSchema, SUITS } from './types';

describe('deck.ru.json', () => {
  it('соответствует схеме', () => {
    expect(deckSchema.safeParse(raw).success).toBe(true);
  });

  it('содержит 78 карт с уникальными id', () => {
    expect(FULL_DECK).toHaveLength(78);
    expect(new Set(FULL_DECK.map((c) => c.id)).size).toBe(78);
  });

  it('22 старших аркана с рангами 0..21 по порядку', () => {
    expect(MAJORS_DECK).toHaveLength(22);
    expect(MAJORS_DECK.map((c) => c.rank)).toEqual(Array.from({ length: 22 }, (_, i) => i));
    expect(MAJORS_DECK.every((c) => c.suit === null)).toBe(true);
  });

  it('по 14 карт в каждой масти, ранги 1..14', () => {
    for (const suit of SUITS) {
      const cards = FULL_DECK.filter((c) => c.suit === suit);
      expect(cards.map((c) => c.rank)).toEqual(Array.from({ length: 14 }, (_, i) => i + 1));
    }
  });

  it('id старших арканов начинается с номера, совпадающего с рангом', () => {
    for (const c of MAJORS_DECK) {
      expect(c.id.startsWith(`major-${String(c.rank).padStart(2, '0')}-`)).toBe(true);
    }
  });

  it('в текстах нет слов о смерти и болезнях', () => {
    const banned = /(?<![а-яё])(смерт|умер(?!енн)|болезн|труп|самоубий)/i;
    for (const c of FULL_DECK) {
      const text = [
        c.name_ru,
        c.meaning_upright,
        c.meaning_reversed,
        ...c.keywords_upright,
        ...c.keywords_reversed,
      ].join(' ');
      expect(text, c.id).not.toMatch(banned);
    }
  });
});

describe('cardSchema', () => {
  const base = FULL_DECK[0]!;
  it('отклоняет старший аркан с мастью', () => {
    expect(cardSchema.safeParse({ ...base, suit: 'cups' }).success).toBe(false);
  });
  it('отклоняет младший аркан без масти или с рангом вне 1..14', () => {
    const minor = FULL_DECK.find((c) => c.arcana === 'minor')!;
    expect(cardSchema.safeParse({ ...minor, suit: null }).success).toBe(false);
    expect(cardSchema.safeParse({ ...minor, rank: 15 }).success).toBe(false);
  });
});

describe('getDeck / getCard', () => {
  it('majors и full', () => {
    expect(getDeck('majors')).toHaveLength(22);
    expect(getDeck('full')).toHaveLength(78);
  });
  it('getCard находит карту и бросает на неизвестном id', () => {
    expect(getCard('major-00-fool').name_ru).toBe('Шут');
    expect(() => getCard('nope')).toThrow(/Unknown card id/);
  });
});
