import { describe, expect, it, vi } from 'vitest';
import { createAnalytics, type ClientEvent } from './analytics';

const now = () => new Date('2026-11-10T09:00:00Z');

describe('createAnalytics', () => {
  it('выключено: только копит, ничего не шлёт', async () => {
    const send = vi.fn(async () => undefined);
    const a = createAnalytics({ enabled: false, send, now });
    a.track('onboarding_started');
    await a.flush();
    expect(send).not.toHaveBeenCalled();
    expect(a.pending()).toEqual([
      { name: 'onboarding_started', props: {}, ts: now().toISOString() },
    ]);
  });

  it('включено: шлёт батчем и чистит очередь', async () => {
    const batches: ClientEvent[][] = [];
    const a = createAnalytics({
      enabled: true,
      send: async (b) => void batches.push([...b]),
      now,
    });
    a.track('free_result_viewed', { kind: 'matrix_portrait' });
    await a.flush();
    expect(batches).toHaveLength(1);
    expect(batches[0]?.[0]?.props).toEqual({ kind: 'matrix_portrait' });
    expect(a.pending()).toEqual([]);
  });

  it('ошибка отправки возвращает события в очередь', async () => {
    const send = vi.fn(async () => {
      throw new Error('offline');
    });
    const a = createAnalytics({ enabled: true, send, now });
    a.track('onboarding_completed');
    await a.flush();
    expect(a.pending().map((e) => e.name)).toEqual(['onboarding_completed']);
  });

  it('onceKey: одно событие на ключ', () => {
    const a = createAnalytics({ enabled: false, send: async () => undefined, now });
    a.track('free_result_viewed', {}, 'r1');
    a.track('free_result_viewed', {}, 'r1');
    a.track('free_result_viewed', {}, 'r2');
    expect(a.pending()).toHaveLength(2);
  });

  it('очередь ограничена', () => {
    const a = createAnalytics({ enabled: false, send: async () => undefined, now, maxQueue: 3 });
    for (let i = 0; i < 5; i++) a.track('onboarding_started');
    expect(a.pending()).toHaveLength(3);
  });
});
