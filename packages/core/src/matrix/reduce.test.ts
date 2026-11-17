import { describe, expect, it } from 'vitest';
import { reduce, reduceSum } from './reduce';

describe('reduce', () => {
  it.each([
    [1, 1],
    [9, 9],
    [21, 21],
    [22, 22],
    [23, 5],
    [29, 11],
    [31, 4],
    [33, 6],
    [99, 18],
    [999, 9],
    [2000, 2],
    [2026, 10],
    [2999, 11],
  ])('reduce(%i) = %i', (input, expected) => {
    expect(reduce(input)).toBe(expected);
  });

  it('результат всегда в 1..22', () => {
    for (let n = 1; n <= 5000; n++) {
      const r = reduce(n);
      expect(r).toBeGreaterThanOrEqual(1);
      expect(r).toBeLessThanOrEqual(22);
    }
  });

  it.each([0, -5, 1.5, Number.NaN])('бросает на %s', (bad) => {
    expect(() => reduce(bad)).toThrow(RangeError);
  });

  it('reduceSum складывает и сводит', () => {
    expect(reduceSum(9, 9, 19)).toBe(10);
    expect(reduceSum(11, 11)).toBe(22);
  });
});
