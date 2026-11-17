import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CHROME, SCRIM, composite, contrast, hexToRgb, palette } from './theme';

const css = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8').toLowerCase();
const rgb = hexToRgb;

describe('tokens', () => {
  it('theme.ts и tokens.css не разъехались', () => {
    for (const hex of Object.values(palette)) expect(css).toContain(hex.toLowerCase());
  });
  it('шапка Telegram в цвет бумаги', () => {
    expect(new Set(Object.values(CHROME))).toEqual(new Set([palette.paper]));
  });
});

describe('контраст текста ≥ 4.5:1', () => {
  it.each([
    ['чернила на бумаге', palette.ink, palette.paper],
    ['серые чернила на бумаге', palette.grey, palette.paper],
    ['серые чернила на поле', palette.grey, palette.field],
    ['кобальт на бумаге', palette.blue, palette.paper],
    ['кобальт на поле', palette.blue, palette.field],
    ['текст ошибки на бумаге', palette.redText, palette.paper],
    ['текст ошибки на поле', palette.redText, palette.field],
    ['текст главной кнопки', palette.paper, palette.ink],
    ['текст нажатой кнопки', palette.paper, palette.press],
  ])('%s', (_, fg, bg) => expect(contrast(rgb(fg), rgb(bg))).toBeGreaterThanOrEqual(4.5));

  it('киноварь только для крупного: число воскресенья держит 3:1', () => {
    expect(contrast(rgb(palette.red), rgb(palette.paper))).toBeGreaterThanOrEqual(3);
  });
  it('выключенная кнопка читается как неактивная, но текст виден', () => {
    expect(contrast(rgb(palette.offText), rgb(palette.off))).toBeGreaterThanOrEqual(2);
  });
  it('талон покупки отделён от затемнённого экрана', () => {
    const dimmed = composite(SCRIM.rgb, SCRIM.alpha, rgb(palette.paper));
    expect(contrast(rgb(palette.paper), dimmed)).toBeGreaterThanOrEqual(3);
  });
});

describe('helpers', () => {
  it('contrast чёрного и белого 21', () =>
    expect(contrast([0, 0, 0], [255, 255, 255])).toBeCloseTo(21, 5));
  it('hexToRgb отвергает мусор', () => expect(() => hexToRgb('red')).toThrow());
});
