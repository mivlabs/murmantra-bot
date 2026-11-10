import { describe, expect, it } from 'vitest';
import { dailyTile, yesNoTile } from './home';

const limits = (daily_card: boolean, yesno_free: boolean) => ({
  daily_card,
  yesno_free,
  matrix_portrait: false,
  free_generations_left: 10,
});

describe('dailyTile', () => {
  it('без /me нейтрально, дальше по лимиту сервера', () => {
    expect(dailyTile(undefined)).toEqual({ state: 'unknown' });
    expect(dailyTile({})).toEqual({ state: 'unknown' });
    expect(dailyTile({ limits: limits(true, true) })).toEqual({ state: 'free' });
    expect(dailyTile({ limits: limits(false, true) })).toEqual({ state: 'opened' });
  });
  it('после смены суток сервер снова отдаёт daily_card=true, плитка снова бесплатная', () => {
    const before = dailyTile({ limits: limits(false, false) });
    const after = dailyTile({ limits: limits(true, true) });
    expect([before.state, after.state]).toEqual(['opened', 'free']);
  });
});

describe('yesNoTile', () => {
  it('бесплатный, кредит, цена', () => {
    expect(yesNoTile(undefined, 15)).toEqual({ state: 'unknown' });
    expect(yesNoTile({ limits: limits(true, true), balances: { yesno: 2 } }, 15)).toEqual({
      state: 'free',
    });
    expect(yesNoTile({ limits: limits(true, false), balances: { yesno: 2 } }, 15)).toEqual({
      state: 'credit',
      count: 2,
    });
    expect(yesNoTile({ limits: limits(true, false), balances: {} }, 15)).toEqual({
      state: 'paid',
      stars: 15,
    });
  });
});
