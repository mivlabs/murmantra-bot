import { Resvg } from '@resvg/resvg-js';
import satori from 'satori';
import { cardArt, loadFonts } from './assets';
import type { ShareCard, ShareCardModel } from './model';
import { STAR } from './text';
import { wheelSvg } from './wheel';

/**
 * Рендер карточки для сторис 1080×1920: satori (разметка → SVG) + resvg (SVG → PNG).
 * Стиль «Отрывной календарь» (design-direction, раздел «ЗАФИКСИРОВАНО 17.11»): листок бумаги с
 * перфорацией, полоса месяца между линейками, гравюра карты, чёрные чернила, кобальт только в
 * гравюре и на колесе, киноварь только в красный день. Шрифты Old Standard TT и Libre Franklin.
 * Макет доски F-Share нарисован в 300×533, здесь он же в масштабе 3,6.
 */

export const W = 1080;
export const H = 1920;

const C = {
  paper: '#F2EDE3',
  ink: '#17130F',
  grey: '#5C554C',
  red: '#D8432B',
};

/** Латиница и кириллица в шрифтах лежат отдельными подмножествами (assets.ts). */
const F = {
  serif: 'Old Standard, Old Standard Cyr',
  sans: 'Franklin, Franklin Cyr',
};

const PAD = 72;

type Child = El | string | null | false | undefined;
interface El {
  type: string;
  props: Record<string, unknown>;
}

function h(
  type: string,
  style: Record<string, unknown>,
  children?: Child | Child[],
  extra = {},
): El {
  const list = (Array.isArray(children) ? children : [children]).filter(
    (c): c is El | string => c !== null && c !== false && c !== undefined,
  );
  return {
    type,
    props: {
      style,
      ...extra,
      ...(list.length ? { children: list.length === 1 ? list[0] : list } : {}),
    },
  };
}

const img = (src: string, style: Record<string, unknown>, w: number, hh: number) =>
  h('img', style, undefined, { src, width: w, height: hh });

const svgUri = (svg: string) => `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;

/** Четырёхлучевая искра чернилами: закрывает расклад, она же вместо эмодзи ⭐ в тексте. */
const SPARK_SVG = svgUri(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M12 1C12.6 8 16 11.4 23 12C16 12.6 12.6 16 12 23C11.4 16 8 12.6 1 12C8 11.4 11.4 8 12 1Z" fill="${C.ink}"/></svg>`,
);
const spark = (size: number) => img(SPARK_SVG, { width: size, height: size }, size, size);

/** Перфорация отрывного листка: ряд точек во всю ширину. */
const PERF_H = 58;
const PERFORATION = svgUri(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${PERF_H}">${Array.from(
    { length: Math.ceil(W / 29) },
    (_, i) =>
      `<circle cx="${14 + i * 29}" cy="${PERF_H / 2}" r="4.2" fill="${C.ink}" fill-opacity=".6"/>`,
  ).join('')}</svg>`,
);

/** Размер крупного слова по длине, чтобы «Может быть» и «Колесо Фортуны» влезали в строку. */
function fit(text: string, max: number, room = 8): number {
  const n = Array.from(text).length;
  return n <= room ? max : Math.max(Math.round(max * 0.4), Math.round((max * room) / n));
}

function quoteSize(text: string): number {
  const n = Array.from(text).length;
  if (n <= 60) return 61;
  if (n <= 90) return 54;
  return 48;
}

const serif = (size: number, extra: Record<string, unknown> = {}) => ({
  fontFamily: F.serif,
  fontWeight: 400,
  fontSize: size,
  lineHeight: 1.2,
  color: C.ink,
  textAlign: 'center',
  ...extra,
});

const caps = (text: string, extra: Record<string, unknown> = {}) =>
  h(
    'div',
    {
      fontFamily: F.sans,
      fontWeight: 600,
      fontSize: 31,
      letterSpacing: 3.4,
      textTransform: 'uppercase',
      color: C.grey,
      textAlign: 'center',
      ...extra,
    },
    text,
  );

const quote = (text: string, extra: Record<string, unknown> = {}) =>
  h(
    'div',
    serif(quoteSize(text), { fontStyle: 'italic', lineHeight: 1.3, maxWidth: 860, ...extra }),
    `«${text}»`,
  );

/** Гравюра карты; файла нет: рамка с названием, раскладка не прыгает. */
async function cardImage(card: ShareCard, w: number): Promise<El> {
  const hh = Math.round(w * 1.5);
  const art = await cardArt(card.artId ?? card.cardId);
  if (!art) {
    return h(
      'div',
      {
        width: w,
        height: hh,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        border: `4px solid ${C.ink}`,
        padding: 16,
      },
      h('div', serif(Math.round(w * 0.12)), card.name),
    );
  }
  // перевёрнутая карта вверх ногами, как на экране расклада
  return img(
    art,
    { width: w, height: hh, ...(card.reversed ? { transform: 'rotate(180deg)' } : {}) },
    w,
    hh,
  );
}

/** Карта расклада с названием под ней. */
async function miniCard(card: ShareCard, w: number): Promise<El> {
  return h('div', { display: 'flex', flexDirection: 'column', alignItems: 'center', width: w }, [
    await cardImage(card, w),
    h('div', serif(w >= 280 ? 44 : 38, { marginTop: 10, maxWidth: w }), card.name),
  ]);
}

async function center(m: ShareCardModel): Promise<Child[]> {
  const first = m.cards?.[0];
  switch (m.template) {
    case 'leaf':
      return [
        m.day !== undefined
          ? h(
              'div',
              serif(430, {
                fontWeight: 700,
                lineHeight: 0.9,
                letterSpacing: -9,
                marginTop: 6,
                color: m.red ? C.red : C.ink,
              }),
              String(m.day),
            )
          : null,
        first ? h('div', { display: 'flex', marginTop: 8 }, await cardImage(first, 446)) : null,
        caps(m.subtitle ? `Карта дня · ${m.subtitle}` : 'Карта дня', { marginTop: 10 }),
        h('div', serif(fit(m.title, 94, 14), { marginTop: 4 }), m.title),
        quote(m.quote, { marginTop: 14 }),
      ];
    case 'verdict':
      return [
        h(
          'div',
          serif(fit(m.title, 300, 3), { fontWeight: 700, lineHeight: 1, letterSpacing: -4 }),
          m.title,
        ),
        first ? h('div', { display: 'flex', marginTop: 30 }, await cardImage(first, 500)) : null,
        first ? h('div', serif(72, { marginTop: 8 }), first.name) : null,
        h('div', { display: 'flex', marginTop: 28 }, spark(50)),
        quote(m.quote, { marginTop: 20 }),
      ];
    case 'spread': {
      const cards = m.cards ?? [];
      const w = cards.length <= 3 ? 292 : 262;
      const minis = await Promise.all(cards.map((c) => miniCard(c, w)));
      const row = (items: El[]) =>
        h('div', { display: 'flex', justifyContent: 'center', gap: 30 }, items);
      return [
        row(minis.slice(0, 3)),
        minis.length > 3 ? h('div', { display: 'flex', marginTop: 26 }, row(minis.slice(3))) : null,
        h('div', { display: 'flex', marginTop: 44 }, spark(50)),
        quote(m.quote, { marginTop: 24 }),
      ];
    }
    case 'portrait':
      return [
        first ? await cardImage(first, 600) : null,
        h('div', serif(fit(m.title, 94, 14), { marginTop: 8 }), m.title),
        h('div', { display: 'flex', marginTop: 30 }, spark(50)),
        quote(m.quote, { marginTop: 22 }),
      ];
    case 'horary': {
      const size = 770;
      return [
        m.wheel
          ? img(svgUri(wheelSvg(m.wheel, size)), { width: size, height: size }, size, size)
          : null,
        caps('Карта неба на минуту вопроса', { marginTop: 44 }),
        h(
          'div',
          serif(fit(m.title, 180, 10), {
            fontWeight: 700,
            lineHeight: 1.05,
            letterSpacing: -3,
            marginTop: 10,
          }),
          m.title,
        ),
        m.subtitle
          ? h('div', serif(50, { fontStyle: 'italic', marginTop: 10, color: C.grey }), m.subtitle)
          : null,
        quote(m.quote, { marginTop: 26 }),
      ];
    }
    case 'compat': {
      const [a, b] = m.names ?? ['', ''];
      const longest = Math.max(Array.from(a).length, Array.from(b).length);
      const name = (t: string) =>
        h(
          'div',
          serif(fit('x'.repeat(longest), 118, 9), {
            fontWeight: 700,
            lineHeight: 1.08,
            maxWidth: 900,
          }),
          t,
        );
      return [
        name(a),
        h('div', serif(64, { fontStyle: 'italic', color: C.grey }), 'и'),
        name(b),
        first ? h('div', { display: 'flex', marginTop: 36 }, await cardImage(first, 380)) : null,
        caps(`Центр пары · ${m.title}`, { marginTop: 10 }),
        quote(m.quote, { marginTop: 24 }),
      ];
    }
  }
}

const rule = (height: number, color: string, marginTop = 0) =>
  h('div', { height, marginTop, background: color, flexShrink: 0 });

export async function shareCardElement(m: ShareCardModel): Promise<El> {
  const tone = m.red ? C.red : C.ink;
  const barText = (t: string, extra: Record<string, unknown> = {}) =>
    h(
      'div',
      {
        fontFamily: F.serif,
        fontSize: 40,
        letterSpacing: 12,
        textTransform: 'uppercase',
        color: tone,
        ...extra,
      },
      t,
    );
  return h(
    'div',
    {
      width: W,
      height: H,
      display: 'flex',
      flexDirection: 'column',
      background: C.paper,
      color: C.ink,
    },
    [
      img(PERFORATION, { width: W, height: PERF_H, flexShrink: 0 }, W, PERF_H),
      h(
        'div',
        {
          display: 'flex',
          flexDirection: 'column',
          flexGrow: 1,
          padding: `0 ${PAD}px 18px`,
        },
        [
          rule(7, tone),
          h(
            'div',
            {
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              height: 90,
              flexShrink: 0,
            },
            // у правой подписи разрядка не должна отодвигать её от края
            [barText(m.bar[0]), barText(m.bar[1], { marginRight: -12 })],
          ),
          rule(4, tone),
          h(
            'div',
            {
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              flexGrow: 1,
            },
            await center(m),
          ),
          rule(4, C.ink),
          rule(7, C.ink, 7),
          h(
            'div',
            {
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              height: 150,
              flexShrink: 0,
            },
            [
              h('div', { display: 'flex', flexDirection: 'column' }, [
                h(
                  'div',
                  {
                    fontFamily: F.serif,
                    fontSize: 40,
                    letterSpacing: 8,
                    textTransform: 'uppercase',
                  },
                  'Мурмантра',
                ),
                h(
                  'div',
                  {
                    fontFamily: F.sans,
                    fontWeight: 600,
                    fontSize: 27,
                    color: C.grey,
                    marginTop: 2,
                  },
                  m.link,
                ),
              ]),
              h(
                'div',
                {
                  display: 'flex',
                  alignItems: 'center',
                  height: 86,
                  padding: '0 32px',
                  border: `4px solid ${C.ink}`,
                  borderRadius: 43,
                  fontFamily: F.sans,
                  fontWeight: 600,
                  fontSize: 27,
                  letterSpacing: 2.7,
                  textTransform: 'uppercase',
                },
                'Оторвать свой листок',
              ),
            ],
          ),
        ],
      ),
    ],
  );
}

async function loadAdditionalAsset(code: string, segment: string): Promise<string> {
  // эмодзи ⭐ (text.ts сводит к нему все звёздочки) рисуем своей искрой
  if (code === 'emoji' && segment.includes(STAR)) return SPARK_SVG;
  return '';
}

export interface RenderResult {
  png: Buffer;
  ms: number;
}

export async function renderShareCard(m: ShareCardModel): Promise<RenderResult> {
  const t0 = performance.now();
  const [fonts, el] = await Promise.all([loadFonts(), shareCardElement(m)]);
  const svg = await satori(el as unknown as Parameters<typeof satori>[0], {
    width: W,
    height: H,
    fonts,
    loadAdditionalAsset,
  });
  const png = new Resvg(svg, {
    fitTo: { mode: 'original' },
    font: { loadSystemFonts: false },
    // optimizeSpeed: качество масштабирования гравюры почти не видно, рендер в ~1.3 раза быстрее
    imageRendering: 1,
  })
    .render()
    .asPng();
  return { png, ms: Math.round(performance.now() - t0) };
}
