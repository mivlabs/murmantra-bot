import { describe, expect, it } from 'vitest';
import { cryptoRng, seededRng } from './rng';

describe('seededRng', () => {
  it('детерминирован при одном seed', () => {
    const a = seededRng(42);
    const b = seededRng(42);
    const seqA = Array.from({ length: 20 }, () => a.int(1000));
    const seqB = Array.from({ length: 20 }, () => b.int(1000));
    expect(seqA).toEqual(seqB);
  });
  it('разные seed дают разные последовательности', () => {
    const a = seededRng(1);
    const b = seededRng(2);
    expect(Array.from({ length: 10 }, () => a.int(1e6))).not.toEqual(
      Array.from({ length: 10 }, () => b.int(1e6)),
    );
  });
  it('держится в границах', () => {
    const r = seededRng(7);
    for (let i = 0; i < 5000; i++) {
      const v = r.int(22);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(22);
    }
  });
  it('отклоняет неверную границу', () => {
    expect(() => seededRng(1).int(0)).toThrow(RangeError);
    expect(() => seededRng(1).int(1.5)).toThrow(RangeError);
  });
});

describe('cryptoRng', () => {
  it('держится в границах и int(1) = 0', () => {
    for (let i = 0; i < 500; i++) {
      const v = cryptoRng.int(22);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(22);
    }
    expect(cryptoRng.int(1)).toBe(0);
  });
  it('отклоняет неверную границу', () => {
    expect(() => cryptoRng.int(0)).toThrow(RangeError);
    expect(() => cryptoRng.int(-3)).toThrow(RangeError);
  });
});
