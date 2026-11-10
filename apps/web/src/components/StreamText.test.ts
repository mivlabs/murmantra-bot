import { describe, expect, it } from 'vitest';
import { splitParagraphs } from './StreamText';

describe('splitParagraphs', () => {
  it('режет по пустой строке, CRLF тоже', () => {
    expect(splitParagraphs('раз\n\nдва\r\n\r\nтри')).toEqual(['раз', 'два', 'три']);
  });
  it('одиночный перенос не делит абзац', () => expect(splitParagraphs('а\nб')).toEqual(['а\nб']));
  it('пустой текст → нет абзацев', () => expect(splitParagraphs('')).toEqual([]));
});
