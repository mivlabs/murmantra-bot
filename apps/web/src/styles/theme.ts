/**
 * Палитра «Отрывной календарь» для кода (шапка Telegram, проверка контраста). Значения те же,
 * что в tokens.css: тест theme.test.ts сверяет оба файла.
 */
export const palette = {
  paper: '#F2EDE3',
  field: '#FBF8F1',
  ink: '#17130F',
  grey: '#5C554C',
  blue: '#2B43D3',
  red: '#D8432B',
  redText: '#C23A24',
  press: '#3A332C',
  off: '#DDD6C9',
  offText: '#8F887C',
} as const;

/** Затемнение экрана под талоном покупки: чернила 60 %. */
export const SCRIM = { rgb: [23, 19, 15] as const, alpha: 0.6 };

/**
 * Цвета системных зон Telegram. Приложение всегда на бумаге: шапка, фон и нижняя панель
 * красятся в неё, тему Telegram (светлую или тёмную) не читаем.
 */
export const CHROME = {
  header: palette.paper,
  background: palette.paper,
  bottomBar: palette.paper,
} as const;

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
