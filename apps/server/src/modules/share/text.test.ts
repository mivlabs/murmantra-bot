import { describe, expect, it } from 'vitest';
import { clamp, cleanText, displayLink, nameText, QUOTE_MAX, quoteText, STAR } from './text';

describe('share text', () => {
  it('сводит звёздочки к ⭐ и выбрасывает прочие эмодзи и разметку', () => {
    expect(cleanText('**Звезда** ★ сияет ✨ 🙂 и 🌟!')).toBe(
      `Звезда ${STAR} сияет ${STAR} и ${STAR}!`,
    );
    expect(cleanText('漢字 Hello, мир')).toBe('Hello, мир');
    expect(cleanText('⭐️ ок')).toBe(`${STAR} ок`);
  });

  it('цитата не длиннее 120 символов и режется по слову', () => {
    const long = 'очень '.repeat(40).trim();
    const q = quoteText(long);
    expect(Array.from(q).length).toBeLessThanOrEqual(QUOTE_MAX);
    expect(q.endsWith('очень…')).toBe(true);
    expect(quoteText('коротко')).toBe('коротко');
  });

  it('clamp без пробелов режет по символам', () => {
    expect(clamp('а'.repeat(30), 10)).toBe(`${'а'.repeat(9)}…`);
  });

  it('имя: запасное, если пустое, и не длиннее 24', () => {
    expect(nameText('  ', 'Я')).toBe('Я');
    expect(nameText(null, 'Ты')).toBe('Ты');
    expect(
      Array.from(nameText('Александра-Виктория Константиновна', 'Я')).length,
    ).toBeLessThanOrEqual(24);
  });

  it('подпись-ссылка без протокола', () => {
    expect(displayLink('https://t.me/ezokot_bot/app')).toBe('t.me/ezokot_bot/app');
    expect(displayLink('https://t.me/murmantra_bot/')).toBe('t.me/murmantra_bot');
  });
});
