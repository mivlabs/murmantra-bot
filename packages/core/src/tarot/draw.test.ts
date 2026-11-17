import { describe, expect, it } from 'vitest';
import { getCard } from './deck';
import { draw } from './draw';
import { seededRng } from './rng';

/** Критическое значение хи-квадрат для df = 21 при p = 0.001 */
const CHI2_CRIT_DF21 = 46.8;

function chiSquare(counts: Map<string, number>, total: number, categories: number): number {
  const expected = total / categories;
  let chi2 = 0;
  for (const v of counts.values()) chi2 += (v - expected) ** 2 / expected;
  return chi2;
}

describe('draw', () => {
  it('никогда не возвращает дубль в одном раскладе (в том числе на всю колоду)', () => {
    const rng = seededRng(1);
    for (let i = 0; i < 2000; i++) {
      const n = 1 + (i % 22);
      const cards = draw(n, rng);
      expect(new Set(cards.map((c) => c.cardId)).size).toBe(n);
    }
    const all = draw(78, rng, { deck: 'full' });
    expect(new Set(all.map((c) => c.cardId)).size).toBe(78);
  });

  it('по умолчанию только старшие арканы; 7 карт из 22 работает', () => {
    const rng = seededRng(2);
    for (let i = 0; i < 2000; i++) {
      const cards = draw(7, rng);
      expect(cards).toHaveLength(7);
      for (const c of cards) expect(getCard(c.cardId).arcana).toBe('major');
    }
  });

  it('deck: full тянет и младшие', () => {
    const rng = seededRng(3);
    const seen = new Set<string>();
    for (let i = 0; i < 500; i++) {
      for (const c of draw(3, rng, { deck: 'full' })) seen.add(getCard(c.cardId).arcana);
    }
    expect(seen).toEqual(new Set(['major', 'minor']));
  });

  it('100 000 вытягиваний: перевёрнутые 0.3 ± 0.01, каждая карта встречается, разброс равномерный', () => {
    const rng = seededRng(20261107);
    const counts = new Map<string, number>();
    let reversed = 0;
    const N = 100_000;
    for (let i = 0; i < N; i++) {
      const [c] = draw(1, rng);
      counts.set(c!.cardId, (counts.get(c!.cardId) ?? 0) + 1);
      if (c!.reversed) reversed++;
    }
    expect(Math.abs(reversed / N - 0.3)).toBeLessThan(0.01);
    expect(counts.size).toBe(22);
    expect(chiSquare(counts, N, 22)).toBeLessThan(CHI2_CRIT_DF21);
  });

  it('третья позиция расклада тоже равномерна (нет перекоса от частичного Fisher–Yates)', () => {
    const rng = seededRng(99);
    const counts = new Map<string, number>();
    const N = 44_000;
    for (let i = 0; i < N; i++) {
      const id = draw(3, rng)[2]!.cardId;
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    expect(counts.size).toBe(22);
    expect(chiSquare(counts, N, 22)).toBeLessThan(CHI2_CRIT_DF21);
  });

  it('reversedChance 0 и 1 дают крайности', () => {
    const rng = seededRng(5);
    expect(draw(10, rng, { reversedChance: 0 }).every((c) => !c.reversed)).toBe(true);
    expect(draw(10, rng, { reversedChance: 1 }).every((c) => c.reversed)).toBe(true);
  });

  it('детерминирован при одном seed', () => {
    expect(draw(5, seededRng(11))).toEqual(draw(5, seededRng(11)));
  });

  it('валидирует аргументы', () => {
    const rng = seededRng(1);
    expect(() => draw(0, rng)).toThrow(RangeError);
    expect(() => draw(23, rng)).toThrow(RangeError);
    expect(() => draw(1.5, rng)).toThrow(RangeError);
    expect(() => draw(79, rng, { deck: 'full' })).toThrow(RangeError);
    expect(() => draw(1, rng, { reversedChance: 1.2 })).toThrow(RangeError);
    expect(() => draw(1, rng, { reversedChance: Number.NaN })).toThrow(RangeError);
  });
});
