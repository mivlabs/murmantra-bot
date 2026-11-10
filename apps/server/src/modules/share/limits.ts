import { AppError } from '../../errors';

/**
 * Ограничения нагрузки рендера карточек (satori + resvg держат CPU ~0.7–0.9 с на картинку).
 * Состояние в памяти процесса: сервер сейчас один инстанс. При горизонтальном масштабировании
 * лимит станет «на инстанс», это допустимо (защита CPU, а не биллинг).
 */

/** Не больше `max` одновременных задач, остальные ждут в очереди по порядку. */
export function createSemaphore(max: number) {
  let active = 0;
  const queue: (() => void)[] = [];
  const release = () => {
    active--;
    queue.shift()?.();
  };
  return {
    async run<T>(fn: () => Promise<T>): Promise<T> {
      if (active >= max) await new Promise<void>((r) => queue.push(r));
      active++;
      try {
        return await fn();
      } finally {
        release();
      }
    },
    get active() {
      return active;
    },
    get waiting() {
      return queue.length;
    },
  };
}
export type Semaphore = ReturnType<typeof createSemaphore>;

export interface RateLimiterOptions {
  limit: number;
  windowMs: number;
  now?: () => number;
  /** Текст ошибки 429. */
  message?: string;
}

/** Скользящее окно на ключ (id пользовательницы). `take` бросает 429, если лимит исчерпан. */
export function createRateLimiter(opts: RateLimiterOptions) {
  const now = opts.now ?? Date.now;
  const hits = new Map<number, number[]>();
  return {
    /** Забирает `n` единиц лимита (по умолчанию одну): либо все, либо 429 и ничего. */
    take(key: number, n = 1): void {
      const t = now();
      const from = t - opts.windowMs;
      const list = (hits.get(key) ?? []).filter((x) => x > from);
      if (list.length + n > opts.limit) {
        hits.set(key, list);
        throw new AppError(
          'limit_reached',
          opts.message ?? 'Слишком много картинок подряд, попробуй чуть позже',
          429,
        );
      }
      for (let i = 0; i < n; i++) list.push(t);
      hits.set(key, list);
      // Изредка чистим ключи без свежих попаданий, чтобы Map не рос.
      if (hits.size > 10_000) {
        for (const [k, v] of hits) if (!v.some((x) => x > from)) hits.delete(k);
      }
    },
  };
}
export type RateLimiter = ReturnType<typeof createRateLimiter>;

/** Одновременных рендеров в процессе. */
export const RENDER_CONCURRENCY = 2;
/** `POST /api/share` на пользовательницу. */
export const SHARE_RATE = { limit: 20, windowMs: 60 * 60 * 1000 };
