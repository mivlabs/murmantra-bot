import { describe, expect, it } from 'vitest';
import { shiftIsoDate } from '../almanac';
import { dailyLeafText, drawDaily } from './daily';
import { FULL_DECK, MAJORS_DECK, getCard } from './deck';

describe('drawDaily', () => {
  it('детерминирована: тот же пользователь и дата дают ту же карту', () => {
    expect(drawDaily(42, '2026-11-17')).toEqual(drawDaily(42, '2026-11-17'));
    expect(MAJORS_DECK.map((c) => c.id)).toContain(drawDaily(42, '2026-11-17').cardId);
  });

  it('у разных пользователей в один день карты расходятся', () => {
    const ids = new Set<string>();
    for (let u = 1; u <= 200; u++) ids.add(drawDaily(u, '2026-11-17').cardId);
    expect(ids.size).toBeGreaterThan(15);
  });

  it('карта не повторяется два дня подряд, а за 22 дня блока проходит вся колода', () => {
    for (const user of [1, 7, 4242, 987654321]) {
      let date = '2026-01-01';
      let prev = '';
      const year: string[] = [];
      for (let i = 0; i < 400; i++) {
        const { cardId } = drawDaily(user, date);
        expect(cardId).not.toBe(prev);
        prev = cardId;
        year.push(cardId);
        date = shiftIsoDate(date, 1);
      }
      expect(new Set(year).size).toBe(22);
    }
  });

  it('перевёрнутых около 30%', () => {
    let reversed = 0;
    let date = '2026-01-01';
    for (let i = 0; i < 2000; i++) {
      if (drawDaily(5, date).reversed) reversed++;
      date = shiftIsoDate(date, 1);
    }
    expect(reversed / 2000).toBeGreaterThan(0.24);
    expect(reversed / 2000).toBeLessThan(0.36);
  });

  it('полная колода тоже работает', () => {
    expect(FULL_DECK.map((c) => c.id)).toContain(drawDaily(1, '2026-11-17', 'full').cardId);
  });

  it('кривая дата отклоняется', () => {
    expect(() => drawDaily(1, '17.11.2026')).toThrow(RangeError);
  });
});

describe('dailyLeafText', () => {
  it('берёт значение по положению карты и первую фразу в цитату', () => {
    const card = getCard('major-17-star');
    const up = dailyLeafText({ cardId: card.id, reversed: false });
    expect(up.title).toBe('Звезда');
    expect(up.paragraphs).toEqual([card.meaning_upright]);
    expect(card.meaning_upright.startsWith(up.quote)).toBe(true);
    expect(up.quote.endsWith('.')).toBe(true);
    expect(up.quote.length).toBeLessThan(card.meaning_upright.length);
    expect(up.advice).toContain(card.keywords_upright[0]);

    const rev = dailyLeafText({ cardId: card.id, reversed: true });
    expect(rev.paragraphs).toEqual([card.meaning_reversed]);
    expect(rev.advice).toContain(card.keywords_reversed[0]);
  });

  it('у каждой карты колоды есть непустая фраза', () => {
    for (const c of FULL_DECK) {
      for (const reversed of [false, true]) {
        const t = dailyLeafText({ cardId: c.id, reversed });
        expect(t.quote.length).toBeGreaterThan(10);
        expect(t.quote.length).toBeLessThanOrEqual(160);
      }
    }
  });
});
