import { describe, expect, it } from 'vitest';
import { firstSentence, parseReading, truncateAtWord } from './parse';

const FULL = `# Шут на старте

Впереди чистый лист. Не нужен идеальный план.

Вторая мысль в отдельном абзаце,
с переносом строки внутри.

## Совет
Сделай маленький шаг сегодня.

## Цитата
«Лёгкость — это тоже стратегия.»
`;

describe('parseReading', () => {
  it('разбирает корректный ответ', () => {
    const r = parseReading(FULL);
    expect(r.title).toBe('Шут на старте');
    expect(r.paragraphs).toEqual([
      'Впереди чистый лист. Не нужен идеальный план.',
      'Вторая мысль в отдельном абзаце, с переносом строки внутри.',
    ]);
    expect(r.advice).toBe('Сделай маленький шаг сегодня.');
    expect(r.quote).toBe('Лёгкость — это тоже стратегия.');
  });

  it('без цитаты берёт первое предложение первого абзаца', () => {
    const r = parseReading('# Заголовок\n\nПервое предложение. Второе.\n\n## Совет\nДействуй.');
    expect(r.advice).toBe('Действуй.');
    expect(r.quote).toBe('Первое предложение.');
    expect(r.paragraphs).toEqual(['Первое предложение. Второе.']);
  });

  it('обрезает длинную цитату до 120 символов по границе слова', () => {
    const long = 'слово '.repeat(40).trim();
    const r = parseReading(`# T\n\nтекст\n\n## Цитата\n${long}`);
    expect(r.quote.length).toBeLessThanOrEqual(120);
    expect(r.quote.endsWith('…')).toBe(true);
    // не рвёт слово посередине
    expect(r.quote.slice(0, -1).split(' ').every((w) => w === 'слово')).toBe(true);
  });

  it('мусор и пустая строка не роняют парсер', () => {
    expect(parseReading('')).toEqual({ title: '', paragraphs: [], advice: '', quote: '' });
    expect(parseReading('   \n\n  ')).toEqual({ title: '', paragraphs: [], advice: '', quote: '' });
    const r = parseReading('просто текст без разметки. И ещё предложение.');
    expect(r.title).toBe('');
    expect(r.paragraphs).toEqual(['просто текст без разметки. И ещё предложение.']);
    expect(r.quote).toBe('просто текст без разметки.');
    const weird = parseReading('## \n## ## Совет\n#\n###');
    expect(Array.isArray(weird.paragraphs)).toBe(true);
  });

  it('понимает CRLF, регистр маркеров и кавычки-ёлочки', () => {
    const r = parseReading('# Т\r\n\r\nТекст.\r\n\r\n## СОВЕТ\r\nДа.\r\n\r\n## цитата\r\n"Кратко"');
    expect(r.advice).toBe('Да.');
    expect(r.quote).toBe('Кратко');
  });

  it('текст в строке маркера: `## Совет: …` и `## Цитата: «…»`', () => {
    const r = parseReading('# Т\n\nАбзац.\n\n## Совет: Сделай шаг.\nИ второй.\n\n## Цитата: «Текст»');
    expect(r.advice).toBe('Сделай шаг. И второй.');
    expect(r.quote).toBe('Текст');
    expect(r.paragraphs).toEqual(['Абзац.']);
  });

  it('текст после маркера через тире или без разделителя', () => {
    expect(parseReading('## Совет — Не спеши.').advice).toBe('Не спеши.');
    expect(parseReading('## Совет Не спеши.').advice).toBe('Не спеши.');
    expect(parseReading('## Цитата — "Кратко"').quote).toBe('Кратко');
    // слово, начинающееся с маркера, маркером не считается
    expect(parseReading('## Советы друзей').advice).toBe('');
  });

  it('в цитату идёт только первый абзац, кавычки снимаются после выбора абзаца', () => {
    const r = parseReading('# Т\n\nАбзац.\n\n## Цитата\n«Главное.»\n\nНадеюсь, это поможет!');
    expect(r.quote).toBe('Главное.');
  });

  it('второй # внутри текста не затирает заголовок', () => {
    const r = parseReading('# Первый\n\nАбзац\n\n# Второй');
    expect(r.title).toBe('Первый');
    expect(r.paragraphs).toContain('# Второй');
  });
});

describe('truncateAtWord / firstSentence', () => {
  it('короткий текст не меняется', () => {
    expect(truncateAtWord('коротко')).toBe('коротко');
  });
  it('единое слово без пробелов режется жёстко, длина ≤ max', () => {
    expect(truncateAtWord('а'.repeat(300)).length).toBeLessThanOrEqual(120);
  });
  it('первое предложение', () => {
    expect(firstSentence('Раз! Два.')).toBe('Раз!');
    expect(firstSentence('Без точки')).toBe('Без точки');
  });
});
