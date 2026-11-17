import { describe, expect, it } from 'vitest';
import { AppError } from '../../errors';
import { createRateLimiter, createSemaphore } from './limits';

describe('createSemaphore', () => {
  it('не больше max одновременно, очередь по порядку', async () => {
    const sem = createSemaphore(2);
    let running = 0;
    let peak = 0;
    const order: number[] = [];
    const releases: (() => void)[] = [];
    const task = (i: number) =>
      sem.run(async () => {
        running++;
        peak = Math.max(peak, running);
        order.push(i);
        await new Promise<void>((r) => releases.push(r));
        running--;
        return i;
      });
    const all = Promise.all([0, 1, 2, 3].map(task));
    await new Promise((r) => setTimeout(r, 0));
    expect(order).toEqual([0, 1]);
    expect(sem.waiting).toBe(2);
    while (releases.length || sem.active) {
      releases.shift()?.();
      await new Promise((r) => setTimeout(r, 0));
    }
    expect(await all).toEqual([0, 1, 2, 3]);
    expect(order).toEqual([0, 1, 2, 3]);
    expect(peak).toBe(2);
  });

  it('ошибка задачи освобождает слот', async () => {
    const sem = createSemaphore(1);
    await expect(sem.run(() => Promise.reject(new Error('x')))).rejects.toThrow('x');
    await expect(sem.run(() => Promise.resolve(1))).resolves.toBe(1);
  });
});

describe('createRateLimiter', () => {
  it('limit в окне на ключ, потом 429; окно скользит', () => {
    let now = 0;
    const rl = createRateLimiter({ limit: 2, windowMs: 1000, now: () => now });
    rl.take(1);
    now = 500;
    rl.take(1);
    rl.take(2);
    let err: unknown;
    try {
      rl.take(1);
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).status).toBe(429);
    now = 1001; // первое попадание вышло из окна
    expect(() => rl.take(1)).not.toThrow();
    expect(() => rl.take(1)).toThrow(AppError);
  });
});
