import { calcMatrix } from '@ezokot/core/browser';
import { describe, expect, it } from 'vitest';
import { energyLine, portraitFromInput, sectionsFromOutput, splitStream } from './portrait';

describe('portraitFromInput', () => {
  it('три энергии из матрицы сервера: личность, таланты, задача', () => {
    const matrix = calcMatrix({ y: 2001, m: 3, d: 14 });
    const p = portraitFromInput({ matrix });
    expect(p?.energies.map((e) => e.role)).toEqual(['personality', 'talents', 'task']);
    expect(p?.energies[0].arcana.number).toBe(matrix.A);
    expect(p?.energies[2].arcana.number).toBe(matrix.D);
  });
  it('не тот формат → null', () => {
    expect(portraitFromInput(null)).toBeNull();
    expect(portraitFromInput({})).toBeNull();
    expect(portraitFromInput({ matrix: { A: 1 } })).toBeNull();
    const bad = { ...calcMatrix({ y: 2001, m: 3, d: 14 }), A: 99 };
    expect(portraitFromInput({ matrix: bad })).toBeNull();
  });
  it('energyLine: три ключевых слова', () => {
    expect(energyLine(['а', 'б', 'в', 'г'])).toBe('а · б · в');
  });
});

const FULL = `# Запускаешь и растишь
Личность у тебя про Мага.

Таланты в Жрице.
## Совет
Доведи один проект.
## Цитата
«Начинать у тебя выходит само.»`;

describe('splitStream', () => {
  it('разбирает полный текст', () => {
    expect(splitStream(FULL)).toEqual({
      title: 'Запускаешь и растишь',
      body: 'Личность у тебя про Мага.\n\nТаланты в Жрице.',
      advice: 'Доведи один проект.',
      quote: 'Начинать у тебя выходит само.',
      section: 'quote',
    });
  });
  it('на любом префиксе не показывает разметку и не падает', () => {
    for (let i = 0; i <= FULL.length; i++) {
      const s = splitStream(FULL.slice(0, i));
      expect(s.body).not.toMatch(/#/);
      expect(s.advice).not.toMatch(/#/);
    }
  });
  it('недописанный заголовок в хвосте прячется', () => {
    const s = splitStream('# Тит');
    expect(s.title).toBe('');
    expect(s.body).toBe('');
    expect(splitStream('Абзац.\n## Сов').body).toBe('Абзац.');
    expect(splitStream('Абзац.\n## Сов').section).toBe('body');
  });
  it('секция совета, пока пишется', () => {
    const s = splitStream('Абзац.\n## Совет\nСделай');
    expect(s.section).toBe('advice');
    expect(s.advice).toBe('Сделай');
  });
  it('CRLF и совет в строке заголовка', () => {
    expect(splitStream('Текст\r\n## Совет: Шаг.\r\n').advice).toBe('Шаг.');
  });
});

describe('sectionsFromOutput', () => {
  it('готовый reading в тот же вид', () => {
    expect(
      sectionsFromOutput({ title: 'T', paragraphs: ['a', 'b'], advice: 'c', quote: 'd' }),
    ).toEqual({ title: 'T', body: 'a\n\nb', advice: 'c', quote: 'd', section: 'quote' });
  });
});
