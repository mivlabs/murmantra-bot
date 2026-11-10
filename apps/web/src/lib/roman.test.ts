import { describe, expect, it } from 'vitest';
import { toRoman } from './roman';

describe('toRoman', () => {
  it.each([
    [0, '0'],
    [1, 'I'],
    [4, 'IV'],
    [9, 'IX'],
    [14, 'XIV'],
    [19, 'XIX'],
    [21, 'XXI'],
  ])('%i → %s', (n, r) => expect(toRoman(n)).toBe(r));
  it('отрицательные и дробные не принимает', () => {
    expect(() => toRoman(-1)).toThrow();
    expect(() => toRoman(1.5)).toThrow();
  });
});
