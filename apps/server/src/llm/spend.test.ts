import { sql } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { setupTestDb } from '../test/db';
import {
  alertIfOverTotal,
  canSpendFree,
  costUsd,
  getPrice,
  recordSpend,
  spentToday,
  utcDay,
} from './spend';

const t = await setupTestDb();
beforeEach(t.reset);
afterAll(t.close);

describe('costUsd (ручные примеры)', () => {
  it('Haiku: 3000 вход + 2500 выход = $0.00155', () => {
    const c = costUsd('claude-haiku-5-5', {
      inputTokens: 3000,
      outputTokens: 2500,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
    });
    expect(c).toBeCloseTo(0.00155, 8);
  });

  it('Sonnet: 3000 вход + 2500 выход = $0.031', () => {
    const c = costUsd('claude-sonnet-5-5', {
      inputTokens: 3000,
      outputTokens: 2500,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
    });
    expect(c).toBeCloseTo(0.031, 8);
  });

  it('кэш: чтение 0.1x, запись 1.25x входной цены', () => {
    // Haiku: 1000 обычных ($0.0001) + 2000 из кэша (2000 × 0.01 / 1M = $0.00002) + 2000 в кэш (2000 × 0.125 / 1M = $0.00025)
    const c = costUsd('claude-haiku-5-5', {
      inputTokens: 1000,
      outputTokens: 0,
      cacheReadTokens: 2000,
      cacheWriteTokens: 2000,
    });
    expect(c).toBeCloseTo(0.00037, 8);
    // Sonnet: 1M токенов чтения кэша стоит $0.20, записи $2.50
    expect(
      costUsd('claude-sonnet-5-5', {
        inputTokens: 0,
        outputTokens: 0,
        cacheReadTokens: 1_000_000,
        cacheWriteTokens: 0,
      }),
    ).toBeCloseTo(0.2, 8);
    expect(getPrice('claude-sonnet-5-5').cacheWrite).toBeCloseTo(2.5, 8);
  });

  it('неизвестная модель считается по самой дорогой цене', () => {
    const usage = { inputTokens: 1_000_000, outputTokens: 1_000_000, cacheReadTokens: 0, cacheWriteTokens: 0 };
    expect(costUsd('claude-unknown-9', usage)).toBeCloseTo(12, 8);
  });
});

describe('суточный учёт и потолки', () => {
  const DAY1 = new Date('2026-11-10T10:00:00Z');
  const DAY2 = new Date('2026-11-11T00:00:01Z');

  it('recordSpend накапливает стоимость и число вызовов в bucket за сутки (upsert)', async () => {
    await recordSpend(t.db, 'free', 0.5, { now: DAY1 });
    await recordSpend(t.db, 'free', 0.25, { now: DAY1 });
    await recordSpend(t.db, 'paid', 1, { now: DAY1 });
    expect(await spentToday(t.db, 'free', DAY1)).toBeCloseTo(0.75, 6);
    expect(await spentToday(t.db, 'paid', DAY1)).toBeCloseTo(1, 6);
    expect(await spentToday(t.db, undefined, DAY1)).toBeCloseTo(1.75, 6);
    const rows = await t.db.execute<{ calls: number }>(
      sql`select calls from llm_spend_daily where bucket = 'free'`,
    );
    expect(rows[0]?.calls).toBe(2);
    expect(utcDay(DAY1)).toBe('2026-11-10');
  });

  it('canSpendFree блокирует бесплатное при достижении потолка и сбрасывается в полночь UTC', async () => {
    expect(await canSpendFree(t.db, 2, DAY1)).toBe(true);
    await recordSpend(t.db, 'free', 1.99, { now: DAY1 });
    expect(await canSpendFree(t.db, 2, DAY1)).toBe(true);
    await recordSpend(t.db, 'free', 0.01, { now: DAY1 });
    expect(await canSpendFree(t.db, 2, DAY1)).toBe(false);
    // платные траты потолок бесплатного не съедают
    await recordSpend(t.db, 'paid', 50, { now: DAY2 });
    expect(await canSpendFree(t.db, 2, DAY2)).toBe(true);
    expect(await canSpendFree(t.db, 0, DAY2)).toBe(false);
  });

  it('алерт уходит один раз за сутки при превышении общего порога', async () => {
    const notify = vi.fn((text: string) => Promise.resolve(text ? 1 : 0));
    const alert = { thresholdUsd: 10, notify };
    await recordSpend(t.db, 'paid', 6, { now: DAY1, alert });
    expect(notify).not.toHaveBeenCalled();
    await recordSpend(t.db, 'free', 4, { now: DAY1, alert });
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify.mock.calls[0]?.[0]).toContain('$10.00');
    await recordSpend(t.db, 'paid', 5, { now: DAY1, alert });
    expect(notify).toHaveBeenCalledTimes(1);
    // служебная строка не искажает суммы
    expect(await spentToday(t.db, undefined, DAY1)).toBeCloseTo(15, 6);
    // на следующие сутки алерт снова возможен
    await recordSpend(t.db, 'paid', 11, { now: DAY2, alert });
    expect(notify).toHaveBeenCalledTimes(2);
  });

  it('0 доставок или ошибка notify не ставят флаг: алерт уйдёт при следующей трате', async () => {
    const flags = (day: string) =>
      t.db
        .execute(sql`select 1 from llm_spend_daily where bucket = 'alert_sent' and day = ${day}`)
        .then((r) => r.length);
    const delivered = [0, 1];
    const notify = vi.fn(() => Promise.resolve(delivered.shift() ?? 1));
    const alert = { thresholdUsd: 10, notify };
    await recordSpend(t.db, 'paid', 11, { now: DAY1, alert });
    expect(notify).toHaveBeenCalledTimes(1);
    expect(await flags(utcDay(DAY1))).toBe(0);
    await recordSpend(t.db, 'paid', 1, { now: DAY1, alert });
    expect(notify).toHaveBeenCalledTimes(2);
    expect(await flags(utcDay(DAY1))).toBe(1);
    await recordSpend(t.db, 'paid', 1, { now: DAY1, alert });
    expect(notify).toHaveBeenCalledTimes(2);

    await recordSpend(t.db, 'paid', 11, { now: DAY2 });
    const failing = { thresholdUsd: 10, notify: vi.fn(() => Promise.reject(new Error('telegram down'))) };
    await expect(alertIfOverTotal(t.db, failing, DAY2)).rejects.toThrow('telegram down');
    expect(await flags(utcDay(DAY2))).toBe(0);
  });

  it('параллельные проверки не дублируют алерт', async () => {
    const notify = vi.fn((text: string) => Promise.resolve(text ? 1 : 0));
    await recordSpend(t.db, 'paid', 20, { now: DAY1 });
    const results = await Promise.all(
      Array.from({ length: 5 }, () => alertIfOverTotal(t.db, { thresholdUsd: 10, notify }, DAY1)),
    );
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(notify).toHaveBeenCalledTimes(1);
  });
});
