import { describe, expect, it } from 'vitest';
import { getCard } from '../tarot/deck';
import { getMatrixArcana, MATRIX_ARCANA, matrixArcanaListSchema } from './arcana';
import raw from './arcana.ru.json';

describe('arcana.ru.json', () => {
  it('соответствует схеме, 22 аркана с номерами 1..22', () => {
    expect(matrixArcanaListSchema.safeParse(raw).success).toBe(true);
    expect(MATRIX_ARCANA.map((a) => a.number).sort((x, y) => x - y)).toEqual(
      Array.from({ length: 22 }, (_, i) => i + 1),
    );
  });

  it('card_id уникальны и существуют в колоде таро', () => {
    const ids = MATRIX_ARCANA.map((a) => a.card_id);
    expect(new Set(ids).size).toBe(22);
    for (const id of ids) expect(getCard(id).arcana).toBe('major');
  });

  it('нумерация Ладини: 8 Справедливость, 11 Сила, 22 Шут', () => {
    expect(getMatrixArcana(8).name_ru).toBe('Справедливость');
    expect(getMatrixArcana(11).name_ru).toBe('Сила');
    expect(getMatrixArcana(22).card_id).toBe('major-00-fool');
  });

  it('описание из 2-3 предложений', () => {
    for (const a of MATRIX_ARCANA) {
      const sentences = a.description.split(/[.!?]+\s/).length;
      expect(sentences).toBeGreaterThanOrEqual(2);
      expect(sentences).toBeLessThanOrEqual(3);
    }
  });

  it('getMatrixArcana бросает на неизвестный номер', () => {
    expect(() => getMatrixArcana(0)).toThrow(RangeError);
    expect(() => getMatrixArcana(23)).toThrow(RangeError);
  });
});
