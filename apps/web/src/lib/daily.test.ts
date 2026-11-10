import { describe, expect, it } from 'vitest';
import { DAILY_FRESH_MS, dailyInstant } from './daily';

const NOW = Date.parse('2026-11-10T10:00:00Z');
const at = (ms: number) => new Date(NOW - ms).toISOString();

describe('dailyInstant', () => {
  it('только что вытянутая карта (ещё генерируется) — с переворотом', () => {
    expect(dailyInstant({ status: 'pending', created_at: at(500) }, NOW)).toBe(false);
    expect(dailyInstant({ status: 'generating', created_at: at(3000) }, NOW)).toBe(false);
  });
  it('готовая карта — сразу лицом вверх, даже если открыли по тапу', () => {
    expect(dailyInstant({ status: 'done', created_at: at(2000) }, NOW)).toBe(true);
  });
  it('давно созданная, ещё не дописанная (перезапуск генерации) — без анимации', () => {
    expect(dailyInstant({ status: 'pending', created_at: at(DAILY_FRESH_MS + 1) }, NOW)).toBe(true);
  });
  it('кривая дата — считаем свежей', () => {
    expect(dailyInstant({ status: 'pending', created_at: 'oops' }, NOW)).toBe(false);
  });
});
