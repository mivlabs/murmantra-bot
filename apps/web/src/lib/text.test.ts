import { describe, expect, it } from 'vitest';
import { fill, plural, S } from './text';

describe('fill', () => {
  it('подставляет переменные', () => {
    expect(fill(S.home.stock_pill, { n: 3 })).toBe('3 в запасе');
  });
  it('незнакомую переменную не трогает', () => {
    expect(fill('{a} и {b}', { a: 1 })).toBe('1 и {b}');
  });
});

describe('plural', () => {
  const forms = ['листок', 'листка', 'листков'] as const;
  it.each([
    [1, 'листок'],
    [2, 'листка'],
    [5, 'листков'],
    [11, 'листков'],
    [21, 'листок'],
    [112, 'листков'],
  ])('%i → %s', (n, word) => expect(plural(n, forms)).toBe(word));
});

describe('голос календаря', () => {
  const texts: string[] = [];
  const walk = (v: unknown) => {
    if (typeof v === 'string') texts.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object')
      for (const [k, x] of Object.entries(v)) if (!k.startsWith('_')) walk(x);
  };
  walk(S);
  it('без восклицательных знаков', () => {
    expect(texts.filter((t) => t.includes('!'))).toEqual([]);
  });
  it('без жаргона', () => {
    expect(texts.filter((t) => /энерги|вибраци|вселенн/i.test(t))).toEqual([]);
  });
});
