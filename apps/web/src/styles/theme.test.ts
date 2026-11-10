import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CHROME, GLASS, composite, contrast, hexToRgb, palette } from './theme';

const css = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8').toLowerCase();
const rgb = hexToRgb;

describe('tokens', () => {
  it('theme.ts и tokens.css не разъехались', () => {
    for (const hex of Object.values(palette)) expect(css).toContain(hex.toLowerCase());
    expect(css).toContain(`rgb(${GLASS.rgb.join(' ')} / ${GLASS.alpha})`);
  });
});

describe('контраст текста ≥ 4.5:1 при любой теме Telegram', () => {
  // Худший случай для карточки: бумага 90 % поверх самой тёмной зоны (вуаль без арта).
  const card = composite(GLASS.rgb, GLASS.alpha, rgb(palette.veil));

  it.each([
    ['основной текст на карточке', palette.ink],
    ['вторичный текст на карточке', palette.inkSoftText],
    ['охристая подпись на карточке', palette.goldText],
    ['розовая цена на карточке', palette.roseText],
    ['лиловая цена на карточке', palette.lilacText],
  ])('%s', (_, color) => expect(contrast(rgb(color), card)).toBeGreaterThanOrEqual(4.5));

  it('текст главной кнопки', () =>
    expect(contrast(rgb(palette.paper), rgb(palette.ink))).toBeGreaterThanOrEqual(4.5));
  it('текст в шторке', () =>
    expect(contrast(rgb(palette.inkSoftText), rgb(palette.paper2))).toBeGreaterThanOrEqual(4.5));
  it.each(Object.entries(CHROME))('кремовый заголовок на фоне с вуалью %s', (_, c) =>
    expect(contrast(rgb(palette.cream), rgb(c.header))).toBeGreaterThanOrEqual(4.5),
  );
});

describe('helpers', () => {
  it('contrast чёрного и белого 21', () =>
    expect(contrast([0, 0, 0], [255, 255, 255])).toBeCloseTo(21, 5));
  it('hexToRgb отвергает мусор', () => expect(() => hexToRgb('red')).toThrow());
});
