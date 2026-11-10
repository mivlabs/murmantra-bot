import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { splitParagraphs, StreamText } from './StreamText';

describe('splitParagraphs', () => {
  it('режет по пустой строке, CRLF тоже', () => {
    expect(splitParagraphs('раз\n\nдва\r\n\r\nтри')).toEqual(['раз', 'два', 'три']);
  });
  it('одиночный перенос не делит абзац', () => expect(splitParagraphs('а\nб')).toEqual(['а\nб']));
  it('пустой текст → нет абзацев', () => expect(splitParagraphs('')).toEqual([]));
});

describe('StreamText: aria-live', () => {
  const render = (text: string, streaming: boolean) =>
    renderToStaticMarkup(createElement(StreamText, { text, streaming }));
  const liveRegion = (html: string) => /<div aria-live="polite"[^>]*>(.*?)<\/div>/.exec(html)?.[1];

  it('пока идёт стрим, live-область пустая, анимированный текст скрыт от скринридера', () => {
    const html = render('Первый кусок', true);
    expect(liveRegion(html)).toBe('');
    expect(html).toContain('aria-hidden="true"');
    expect(html.match(/aria-live/g)).toHaveLength(1);
  });

  it('после стрима в live-области весь финальный текст', () => {
    const html = render('Раз\n\nДва', false);
    expect(liveRegion(html)).toBe('<p>Раз</p><p>Два</p>');
  });
});
