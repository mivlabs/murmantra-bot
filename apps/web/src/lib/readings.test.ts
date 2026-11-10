import { describe, expect, it } from 'vitest';
import {
  balanceItems,
  cardsFromInput,
  historyTitle,
  positionLabels,
  readingPath,
  verdictOf,
} from './readings';

describe('cardsFromInput', () => {
  it('достаёт карты и пропускает мусор', () => {
    expect(
      cardsFromInput({
        cards: [
          { cardId: 'major-19-sun', reversed: true },
          { cardId: '' },
          null,
          { cardId: 'major-00-fool' },
        ],
      }),
    ).toEqual([
      { cardId: 'major-19-sun', reversed: true },
      { cardId: 'major-00-fool', reversed: false },
    ]);
    expect(cardsFromInput({ matrix: {} })).toEqual([]);
    expect(cardsFromInput(null)).toEqual([]);
  });
});

describe('verdictOf', () => {
  it('из output или из input сервера', () => {
    expect(verdictOf({ input: { verdict: 'no' }, output: null })).toBe('no');
    expect(
      verdictOf({
        input: { verdict: 'no' },
        output: { title: '', paragraphs: [], advice: '', quote: '', verdict: 'yes' },
      }),
    ).toBe('yes');
    expect(verdictOf({ input: { verdict: 'perhaps' }, output: null })).toBeNull();
    expect(verdictOf(null)).toBeNull();
  });
});

describe('balanceItems', () => {
  it('только положительные, в порядке каталога, с подписями', () => {
    expect(balanceItems({ horary: 3, yesno: 1, tarot3: 0, mystery: 2 })).toEqual([
      { kind: 'yesno', label: 'да или нет', count: 1 },
      { kind: 'horary', label: 'хорар', count: 3 },
      { kind: 'mystery', label: 'mystery', count: 2 },
    ]);
    expect(balanceItems(undefined)).toEqual([]);
  });
});

describe('history helpers', () => {
  it('заголовок и путь', () => {
    const out = { title: 'Сегодня без плана', paragraphs: [], advice: '', quote: '' };
    expect(historyTitle({ kind: 'daily_card', status: 'done', output: out })).toBe(
      'Сегодня без плана',
    );
    expect(historyTitle({ kind: 'yesno', status: 'failed', output: null })).toMatch(
      /не получилось/,
    );
    expect(historyTitle({ kind: 'yesno', status: 'generating', output: null })).toBe('ещё пишется');
    expect(readingPath({ id: 'x', kind: 'matrix_portrait' })).toBe('/portrait');
    expect(readingPath({ id: 'abc', kind: 'tarot3' })).toBe('/readings/abc');
  });
});

describe('positionLabels', () => {
  it('подписи позиций спреда, если число карт совпадает', () => {
    expect(positionLabels({ spread: 'tarot3' }, 3)).toEqual(['Прошлое', 'Настоящее', 'Будущее']);
    expect(positionLabels({ spread: 'tarot5' }, 5)).toHaveLength(5);
    expect(positionLabels({ spread: 'tarot3' }, 2)).toEqual([]);
    expect(positionLabels({ spread: 'toString' }, 0)).toEqual([]);
    expect(positionLabels(null, 1)).toEqual([]);
  });
});
