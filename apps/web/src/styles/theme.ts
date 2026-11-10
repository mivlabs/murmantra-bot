/**
 * Палитра для кода (шапка Telegram, проверка контраста). Значения те же, что в tokens.css:
 * тест theme.test.ts сверяет оба файла.
 */
export const palette = {
  paper: '#F3EDE3',
  paper2: '#EAE2D4',
  ink: '#3A2F3D',
  inkSoft: '#7A6D78',
  inkSoftText: '#6A5D68',
  gold: '#9C7A3C',
  goldText: '#7A5E2C',
  rose: '#C98A9B',
  roseDeep: '#B46F82',
  roseText: '#8C4D5E',
  lilac: '#A99BC0',
  lilacText: '#5E5480',
  cream: '#FBF6EC',
  veil: '#243246',
  shadowInk: '#1E2A3A',
} as const;

/** Бумага карточек rgba(250,245,234,.9). */
export const GLASS = { rgb: [250, 245, 234] as const, alpha: 0.9 };

/** Вуаль поверх арта фона: none на обложках, dim на экранах с текстом (как .phone.dim в концепте). */
export type Veil = 'none' | 'dim';

/**
 * Цвета системных зон Telegram под каждую вуаль. Посчитаны по верхней и нижней полосе
 * assets/backgrounds/landscape.webp (#555D65 и #696352) с наложенной вуалью #243246:
 * сверху 60 % (dim), снизу 50 %.
 */
export const CHROME: Record<Veil, { header: string; background: string; bottomBar: string }> = {
  none: { header: '#555D65', background: '#555D65', bottomBar: '#696352' },
  dim: { header: '#384352', background: '#384352', bottomBar: '#464A4C' },
};

type Rgb = readonly [number, number, number];

export function hexToRgb(hex: string): Rgb {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) throw new Error(`Bad hex color: ${hex}`);
  return [parseInt(m[1]!, 16), parseInt(m[2]!, 16), parseInt(m[3]!, 16)];
}

/** Полупрозрачный цвет поверх непрозрачного фона. */
export function composite(fg: Rgb, alpha: number, bg: Rgb): Rgb {
  const mix = (i: 0 | 1 | 2) => Math.round(fg[i] * alpha + bg[i] * (1 - alpha));
  return [mix(0), mix(1), mix(2)];
}

function luminance([r, g, b]: Rgb): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** Контраст по WCAG 2.x. */
export function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
