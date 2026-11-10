import { Resvg } from '@resvg/resvg-js';
import satori from 'satori';
import { brandBackground, cardArt, loadFonts } from './assets';
import type { ShareCard, ShareCardModel } from './model';
import { STAR } from './text';
import { wheelSvg } from './wheel';

/**
 * Рендер карточки для сторис 1080×1920: satori (разметка → SVG) + resvg (SVG → PNG).
 * Стиль по design-direction «ЗАФИКСИРОВАНО» (дневная тема v6): арт выпавшей карты во весь кадр,
 * синяя вуаль снизу, тёплая бумажная карточка, слива, охра, пыльная роза; Cormorant Garamond
 * Italic в заголовках, Manrope, IBM Plex Mono капсом в подписях.
 */

export const W = 1080;
export const H = 1920;

const C = {
  paper: 'rgba(250,245,234,0.93)',
  chip: 'rgba(250,245,234,0.88)',
  ink: '#3A2F3D',
  inkSoft: '#6A5D68',
  line: 'rgba(58,47,61,0.22)',
  gold: '#9C7A3C',
  goldText: '#7A5E2C',
  rose: '#B46F82',
  cream: 'rgba(251,246,236,0.55)',
  veil: '#243246',
};

/** Латиница и кириллица в шрифтах лежат отдельными подмножествами (assets.ts). */
const F = {
  display: 'Cormorant, Cormorant Cyr',
  body: 'Manrope, Manrope Cyr',
  mono: 'Plex Mono, Plex Mono Cyr',
};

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

/** Четырёхлучевая звёздочка ✦ охрой: и в декоре, и вместо эмодзи ⭐ в тексте. */
const STAR_SVG = `data:image/svg+xml;base64,${Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><path d="M20 1 C22 14 26 18 39 20 C26 22 22 26 20 39 C18 26 14 22 1 20 C14 18 18 14 20 1 Z" fill="${C.gold}"/></svg>`,
).toString('base64')}`;

const star = (size: number) => img(STAR_SVG, { width: size, height: size }, size, size);

/** Размер заголовка по длине, чтобы длинные названия («Колесо Фортуны») влезали в строку. */
function titleSize(text: string, max: number): number {
  const n = Array.from(text).length;
  if (n <= 8) return max;
  if (n <= 12) return Math.round(max * 0.82);
  if (n <= 16) return Math.round(max * 0.68);
  return Math.round(max * 0.56);
}

function quoteSize(text: string): number {
  const n = Array.from(text).length;
  if (n <= 60) return 54;
  if (n <= 90) return 48;
  return 44;
}

function placeholder(card: ShareCard, w: number, hh: number): El {
  return h(
    'div',
    {
      width: w,
      height: hh,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      background: 'linear-gradient(180deg, #EAE2D4, #D9CCB8)',
    },
    star(Math.round(w * 0.3)),
  );
}

async function miniCard(card: ShareCard, w: number): Promise<El> {
  const hh = Math.round(w * 1.5);
  const art = await cardArt(card.cardId);
  const face = art
    ? img(art, { width: w, height: hh, objectFit: 'cover' }, w, hh)
    : placeholder(card, w, hh);
  const nameSize = w >= 200 ? 34 : w >= 150 ? 28 : 24;
  return h(
    'div',
    { display: 'flex', flexDirection: 'column', alignItems: 'center', width: w + 24 },
    [
      h(
        'div',
        {
          display: 'flex',
          width: w,
          height: hh,
          borderRadius: 14,
          border: `3px solid ${C.gold}`,
          overflow: 'hidden',
          // перевёрнутая карта вверх ногами, как на экране расклада
          ...(card.reversed ? { transform: 'rotate(180deg)' } : {}),
        },
        face,
      ),
      card.caption
        ? h(
            'div',
            {
              marginTop: 14,
              fontFamily: F.mono,
              fontSize: 20,
              letterSpacing: 3,
              color: C.goldText,
              textTransform: 'uppercase',
            },
            card.caption,
          )
        : null,
      h(
        'div',
        {
          marginTop: card.caption ? 2 : 14,
          fontFamily: F.display,
          fontStyle: 'italic',
          fontWeight: 700,
          fontSize: nameSize,
          lineHeight: 1.05,
          color: C.ink,
          textAlign: 'center',
          maxWidth: w + 24,
        },
        card.name,
      ),
    ],
  );
}

async function visual(m: ShareCardModel): Promise<El | null> {
  if ((m.template === 'spread' || m.template === 'portrait') && m.cards?.length) {
    const n = m.cards.length;
    const w = n <= 3 ? 230 : n === 4 ? 172 : 140;
    const cards = await Promise.all(m.cards.map((c) => miniCard(c, w)));
    return h(
      'div',
      { display: 'flex', justifyContent: 'center', gap: n <= 3 ? 26 : 12, marginTop: 8 },
      cards,
    );
  }
  if (m.template === 'horary' && m.wheel) {
    const size = 470;
    const svg = `data:image/svg+xml;base64,${Buffer.from(wheelSvg(m.wheel, size)).toString('base64')}`;
    return img(svg, { width: size, height: size, marginTop: 4 }, size, size);
  }
  if (m.template === 'compat' && m.names) {
    const [a, b] = m.names;
    const longest = Math.max(Array.from(a).length, Array.from(b).length);
    const size = longest <= 8 ? 76 : longest <= 14 ? 62 : 48;
    const name = (t: string) =>
      h(
        'div',
        {
          fontFamily: F.display,
          fontStyle: 'italic',
          fontWeight: 700,
          fontSize: size,
          lineHeight: 1.05,
          color: C.ink,
          textAlign: 'center',
          maxWidth: 820,
        },
        t,
      );
    return h('div', { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }, [
      name(a),
      h('div', { display: 'flex', alignItems: 'center', gap: 18 }, [
        h('div', { width: 90, height: 2, background: C.rose }),
        h(
          'div',
          {
            fontFamily: F.display,
            fontStyle: 'italic',
            fontWeight: 700,
            fontSize: 56,
            color: C.rose,
          },
          '&',
        ),
        h('div', { width: 90, height: 2, background: C.rose }),
      ]),
      name(b),
    ]);
  }
  return null;
}

function chip(children: Child[], top: number | null, bottom: number | null): El {
  return h(
    'div',
    {
      position: 'absolute',
      left: 0,
      right: 0,
      ...(top !== null ? { top } : {}),
      ...(bottom !== null ? { bottom } : {}),
      display: 'flex',
      justifyContent: 'center',
    },
    h(
      'div',
      {
        display: 'flex',
        alignItems: 'center',
        gap: 16,
        background: C.chip,
        border: `2px solid ${C.line}`,
        borderRadius: 999,
        padding: '14px 34px',
        fontFamily: F.mono,
        fontWeight: 600,
        fontSize: 30,
        letterSpacing: 6,
        color: C.ink,
      },
      children,
    ),
  );
}

async function background(m: ShareCardModel): Promise<El> {
  const art = m.background ? await cardArt(m.background) : null;
  if (art) {
    // арт 2:3 → по высоте кадра, центр по горизонтали
    const w = Math.round((H * 2) / 3);
    return img(
      art,
      { position: 'absolute', top: 0, left: Math.round((W - w) / 2), width: w, height: H },
      w,
      H,
    );
  }
  const bg = await brandBackground();
  if (bg) {
    const hh = Math.round((W * 1315) / 720);
    return img(
      bg,
      { position: 'absolute', left: 0, top: Math.round((H - hh) / 2), width: W, height: hh },
      W,
      hh,
    );
  }
  return h('div', {
    position: 'absolute',
    inset: 0,
    background: 'linear-gradient(180deg, #9DB8C8, #EAE2D4)',
  });
}

export async function shareCardElement(m: ShareCardModel): Promise<El> {
  const [bg, vis] = await Promise.all([background(m), visual(m)]);
  const tSize = titleSize(m.title, m.template === 'single' ? 150 : 128);
  const panel = h(
    'div',
    {
      position: 'absolute',
      left: 72,
      right: 72,
      bottom: 210,
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      gap: 18,
      padding: '52px 56px 60px',
      background: C.paper,
      border: `2px solid ${C.line}`,
      borderRadius: 44,
    },
    [
      h(
        'div',
        {
          fontFamily: F.mono,
          fontWeight: 600,
          fontSize: 28,
          letterSpacing: 5,
          color: C.goldText,
          textTransform: 'uppercase',
          textAlign: 'center',
        },
        m.label,
      ),
      h(
        'div',
        {
          fontFamily: F.display,
          fontStyle: 'italic',
          fontWeight: 700,
          fontSize: tSize,
          lineHeight: 1,
          color: C.ink,
          textAlign: 'center',
          marginTop: -4,
        },
        m.title,
      ),
      m.subtitle
        ? h(
            'div',
            {
              fontFamily: F.body,
              fontWeight: 500,
              fontSize: 30,
              color: C.inkSoft,
              textAlign: 'center',
            },
            m.subtitle,
          )
        : null,
      vis,
      h('div', { display: 'flex', alignItems: 'center', gap: 18, marginTop: 6 }, [
        h('div', { width: 120, height: 2, background: C.gold, opacity: 0.6 }),
        star(26),
        h('div', { width: 120, height: 2, background: C.gold, opacity: 0.6 }),
      ]),
      m.quote
        ? h(
            'div',
            {
              fontFamily: F.display,
              fontStyle: 'italic',
              fontWeight: 600,
              fontSize: quoteSize(m.quote),
              lineHeight: 1.16,
              color: C.ink,
              textAlign: 'center',
              maxWidth: 840,
            },
            `«${m.quote}»`,
          )
        : null,
    ],
  );
  return h(
    'div',
    {
      width: W,
      height: H,
      display: 'flex',
      position: 'relative',
      background: '#F3EDE3',
      overflow: 'hidden',
    },
    [
      bg,
      // синяя вуаль снизу (как .dim в концепте), сверху лёгкая для чипа
      h('div', {
        position: 'absolute',
        inset: 0,
        backgroundImage:
          'linear-gradient(180deg, rgba(36,50,70,0.28) 0%, rgba(36,50,70,0) 22%, rgba(36,50,70,0.12) 45%, rgba(36,50,70,0.62) 78%, rgba(36,50,70,0.78) 100%)',
      }),
      // тонкая кремовая рамка по краю кадра
      h('div', {
        position: 'absolute',
        top: 36,
        left: 36,
        right: 36,
        bottom: 36,
        border: `2px solid ${C.cream}`,
        borderRadius: 40,
      }),
      chip([star(26), 'МУРМАНТРА', star(26)], 104, null),
      panel,
      chip([m.link], null, 100),
    ],
  );
}

async function loadAdditionalAsset(code: string, segment: string): Promise<string> {
  // эмодзи ⭐ (text.ts сводит к нему все звёздочки) рисуем своей звёздочкой
  if (code === 'emoji' && segment.includes(STAR)) return STAR_SVG;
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
    // optimizeSpeed: качество масштабирования арта почти не видно, рендер в ~1.3 раза быстрее
    imageRendering: 1,
  })
    .render()
    .asPng();
  return { png, ms: Math.round(performance.now() - t0) };
}
