import { getDeck } from './deck';
import type { Rng } from './rng';
import type { DeckKind, DrawnCard } from './types';

export interface DrawOptions {
  deck?: DeckKind;
  reversedChance?: number;
}

/**
 * Тянет n разных карт (частичный Fisher–Yates). Перевёрнутость независима для каждой карты.
 */
export function draw(n: number, rng: Rng, options: DrawOptions = {}): DrawnCard[] {
  const { deck = 'majors', reversedChance = 0.3 } = options;
  if (!(reversedChance >= 0 && reversedChance <= 1)) {
    throw new RangeError(`reversedChance must be within [0, 1], got ${reversedChance}`);
  }
  const ids = getDeck(deck).map((c) => c.id);
  if (!Number.isInteger(n) || n < 1 || n > ids.length) {
    throw new RangeError(`n must be an integer within 1..${ids.length}, got ${n}`);
  }

  const result: DrawnCard[] = [];
  for (let i = 0; i < n; i++) {
    const j = i + rng.int(ids.length - i);
    const picked = ids[j] as string;
    ids[j] = ids[i] as string;
    ids[i] = picked;
    // шанс считаем на целой шкале, чтобы не зависеть от float-RNG
    const reversed = rng.int(1_000_000) < Math.round(reversedChance * 1_000_000);
    result.push({ cardId: picked, reversed });
  }
  return result;
}
