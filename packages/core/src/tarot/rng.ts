import { randomInt } from 'node:crypto';

/** Источник случайности. Передаётся в чистые функции явно. */
export interface Rng {
  /** Целое в [0, maxExclusive) */
  int(maxExclusive: number): number;
}

function assertBound(maxExclusive: number): void {
  if (!Number.isSafeInteger(maxExclusive) || maxExclusive < 1) {
    throw new RangeError(`maxExclusive must be a positive integer, got ${maxExclusive}`);
  }
}

/** Криптостойкий RNG для продакшена. */
export const cryptoRng: Rng = {
  int(maxExclusive) {
    assertBound(maxExclusive);
    if (maxExclusive === 1) return 0;
    return randomInt(maxExclusive);
  },
};

/** Детерминированный RNG (mulberry32) для тестов и воспроизводимости. */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  const next = (): number => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    int(maxExclusive) {
      assertBound(maxExclusive);
      return Math.floor(next() * maxExclusive);
    },
  };
}
