import { describe, expect, it } from 'vitest';
import { FULL_DECK } from './deck';
import { yesNoVerdict } from './yesno';

const byAnswer = (a: string) => FULL_DECK.find((c) => c.yes_no === a)!.id;

describe('yesNoVerdict', () => {
  it('прямая карта отдаёт свой ответ', () => {
    expect(yesNoVerdict(byAnswer('yes'), false)).toBe('yes');
    expect(yesNoVerdict(byAnswer('no'), false)).toBe('no');
    expect(yesNoVerdict(byAnswer('maybe'), false)).toBe('maybe');
  });
  it('перевёрнутая инвертирует yes/no, maybe остаётся', () => {
    expect(yesNoVerdict(byAnswer('yes'), true)).toBe('no');
    expect(yesNoVerdict(byAnswer('no'), true)).toBe('yes');
    expect(yesNoVerdict(byAnswer('maybe'), true)).toBe('maybe');
  });
  it('в старших арканах есть все три ответа', () => {
    const set = new Set(FULL_DECK.filter((c) => c.arcana === 'major').map((c) => c.yes_no));
    expect(set).toEqual(new Set(['yes', 'no', 'maybe']));
  });
});
