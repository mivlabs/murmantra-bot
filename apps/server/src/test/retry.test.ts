import { describe, expect, it, vi } from 'vitest';
import { isTransientDbError, withDbRetry } from './retry';

const noSleep = () => Promise.resolve();

describe('withDbRetry', () => {
  it('повторяет ECONNRESET и возвращает результат', async () => {
    const fn = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' }))
      .mockResolvedValueOnce('ok');
    await expect(withDbRetry(fn, { sleep: noSleep })).resolves.toBe('ok');
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('видит сетевую ошибку в cause (обёртка Drizzle)', () => {
    const inner = Object.assign(new Error('closed'), { code: 'CONNECTION_CLOSED' });
    expect(isTransientDbError(new Error('Failed query', { cause: inner }))).toBe(true);
  });

  it('ошибку SQL не повторяет', async () => {
    const sqlErr = Object.assign(new Error('relation does not exist'), { code: '42P01' });
    const fn = vi.fn<() => Promise<void>>().mockRejectedValue(sqlErr);
    await expect(withDbRetry(fn, { sleep: noSleep })).rejects.toBe(sqlErr);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('сдаётся после заданного числа попыток с растущей паузой', async () => {
    const err = Object.assign(new Error('reset'), { code: 'ECONNRESET' });
    const fn = vi.fn<() => Promise<void>>().mockRejectedValue(err);
    const sleeps: number[] = [];
    const sleep = (ms: number) => {
      sleeps.push(ms);
      return Promise.resolve();
    };
    await expect(withDbRetry(fn, { attempts: 3, baseDelayMs: 100, sleep })).rejects.toBe(err);
    expect(fn).toHaveBeenCalledTimes(3);
    expect(sleeps).toEqual([100, 200]);
  });
});
