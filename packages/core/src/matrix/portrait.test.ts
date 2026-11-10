import { describe, expect, it } from 'vitest';
import { calcMatrix } from './calc';
import { buildPortrait, portraitFallbackText, portraitPromptData } from './portrait';

const matrix = calcMatrix({ y: 1981, m: 9, d: 27 }); // A=9, B=9, D=10
const portrait = buildPortrait(matrix);

describe('portrait', () => {
  it('личность = A, таланты = B, задача = D (не центр E)', () => {
    expect(portrait.energies.map((e) => [e.role, e.point, e.arcana.number])).toEqual([
      ['personality', 'A', 9],
      ['talents', 'B', 9],
      ['task', 'D', 10],
    ]);
  });

  it('данные для промпта содержат названия и ключевые слова, без расчётов', () => {
    const data = portraitPromptData(portrait);
    expect(data).toHaveLength(3);
    expect(data[0]).toMatchObject({ role: 'Личность', arcana: 'Отшельник' });
    expect(data[2]).toMatchObject({ role: 'Задача', arcana: 'Колесо Фортуны' });
  });

  it('фоллбэк-текст упоминает все три энергии', () => {
    const text = portraitFallbackText(portrait);
    expect(text).toContain('Личность: Отшельник');
    expect(text).toContain('Таланты: Отшельник');
    expect(text).toContain('Задача: Колесо Фортуны');
  });
});
