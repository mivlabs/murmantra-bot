// Рендер колоды «Отрывной календарь» (линогравюра в две краски) из генератора lino*.js.
//
//   node tools/deck/render.mjs            все карты, рубашка и штампы
//   node tools/deck/render.mjs star moon  только названные (id из REG в lino.js / lino2.js)
//
// Что получается:
//   apps/web/public/assets/arcana/<cardId>.webp   карта 600×900, прозрачный фон (видна бумага страницы)
//   apps/web/public/assets/arcana/back.webp       рубашка
//   apps/web/public/assets/stamps/<name>.webp     штампы разделов 200×200
//   apps/server/assets/arcana/<cardId>.jpg        карта на бумаге #F2EDE3 для карточек сторис (resvg не читает webp)
//
// Нужен Playwright с Chromium (в CI и в рантайме не используется, картинки лежат в репозитории).
import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const fontsDir = join(root, 'apps/web/node_modules/@fontsource/old-standard-tt/files');

/** id в генераторе → id карты в `packages/core/src/tarot/deck.ru.json`. */
export const CARD_IDS = {
  fool: 'major-00-fool',
  magician: 'major-01-magician',
  priestess: 'major-02-high-priestess',
  empress: 'major-03-empress',
  emperor: 'major-04-emperor',
  hierophant: 'major-05-hierophant',
  lovers: 'major-06-lovers',
  chariot: 'major-07-chariot',
  strength: 'major-08-strength',
  hermit: 'major-09-hermit',
  wheel: 'major-10-wheel-of-fortune',
  justice: 'major-11-justice',
  hanged: 'major-12-hanged-man',
  death: 'major-13-death',
  temperance: 'major-14-temperance',
  devil: 'major-15-devil',
  tower: 'major-16-tower',
  star: 'major-17-star',
  moon: 'major-18-moon',
  sun: 'major-19-sun',
  judgement: 'major-20-judgement',
  world: 'major-21-world',
  // Те же сцены с номерами матрицы судьбы (нумерация Ладини: 8 = Справедливость, 11 = Сила, 22 = Шут).
  'justice-m': 'matrix-08-justice',
  'strength-m': 'matrix-11-strength',
  'fool-m': 'matrix-22-fool',
};
const STAMPS = {
  'ic-yesno': 'yesno',
  'ic-pair': 'pair',
  'ic-matrix': 'matrix',
  'ic-portrait': 'portrait',
  'ic-week': 'week',
  'ic-year': 'year',
  'ic-cards': 'cards',
  'ic-stars': 'stars',
};
const PAPER = '#F2EDE3';
/** Карта в генераторе 400×600, штамп 100×100. */
const CARD_SCALE = 1.5;
const STAMP_SCALE = 2;

async function fontFace(file, weight, range) {
  const data = await readFile(join(fontsDir, file));
  return `@font-face{font-family:'Old Standard TT';font-weight:${weight};src:url(data:font/woff2;base64,${data.toString('base64')}) format('woff2');unicode-range:${range}}`;
}

async function html() {
  const faces = await Promise.all([
    fontFace('old-standard-tt-cyrillic-700-normal.woff2', 700, 'U+0400-04FF'),
    fontFace('old-standard-tt-latin-700-normal.woff2', 700, 'U+0000-00FF'),
  ]);
  const scripts = await Promise.all(
    ['lino.js', 'lino2.js'].map((f) => readFile(join(here, f), 'utf8')),
  );
  return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><style>
${faces.join('\n')}
html,body{margin:0;background:transparent}
#host{display:flex;flex-wrap:wrap;gap:40px;padding:40px;width:2640px}
svg{display:block}
text{font-family:'Old Standard TT',serif}
</style></head><body><div id="host"></div>
<script>${scripts.join('\n')}
window.__render = (ids) => {
  let h = '';
  for (const id of ids) h += id.startsWith('ic-') ? '' : REG[id](id);
  if (ids.some((id) => id.startsWith('ic-'))) h += icons();
  document.getElementById('host').innerHTML = h;
};
window.__ids = Object.keys(REG).filter((k) => k !== 'poses');
</script></body></html>`;
}

/** PNG → WebP/JPEG через canvas страницы (без sharp и cwebp). */
async function convert(page, png, type, quality, background) {
  const out = await page.evaluate(
    async ({ b64, type, quality, background }) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const ctx = c.getContext('2d');
      if (background) {
        ctx.fillStyle = background;
        ctx.fillRect(0, 0, c.width, c.height);
      }
      ctx.drawImage(img, 0, 0);
      return c.toDataURL(type, quality).split(',')[1];
    },
    { b64: png.toString('base64'), type, quality, background },
  );
  return Buffer.from(out, 'base64');
}

async function save(path, data) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, data);
}

async function shoot(browser, markup, ids, scale) {
  const page = await browser.newPage({
    deviceScaleFactor: scale,
    viewport: { width: 2720, height: 1400 },
  });
  page.on('pageerror', (e) => {
    throw e;
  });
  await page.setContent(markup, { waitUntil: 'load' });
  await page.evaluate((list) => window.__render(list), ids);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
  const out = new Map();
  for (const id of ids) {
    const loc = page.locator(`#${id}`);
    if ((await loc.count()) === 0) throw new Error(`нет карты ${id}`);
    out.set(id, await loc.screenshot({ omitBackground: true }));
  }
  return { page, shots: out };
}

async function main() {
  const { chromium } = require('playwright');
  const markup = await html();
  const browser = await chromium.launch();
  try {
    const probe = await browser.newPage();
    await probe.setContent(markup);
    const all = await probe.evaluate(() => window.__ids);
    await probe.close();

    const wanted = process.argv.slice(2);
    const cards = (wanted.length ? wanted : all).filter((id) => !id.startsWith('ic-'));
    const unknown = cards.filter((id) => id !== 'back' && !CARD_IDS[id]);
    if (unknown.length) throw new Error(`нет соответствия id карты: ${unknown.join(', ')}`);

    const { page, shots } = await shoot(browser, markup, cards, CARD_SCALE);
    for (const [id, png] of shots) {
      const name = id === 'back' ? 'back' : CARD_IDS[id];
      await save(
        join(root, 'apps/web/public/assets/arcana', `${name}.webp`),
        await convert(page, png, 'image/webp', 0.82, null),
      );
      if (id !== 'back') {
        await save(
          join(root, 'apps/server/assets/arcana', `${name}.jpg`),
          await convert(page, png, 'image/jpeg', 0.86, PAPER),
        );
      }
      console.log('карта', name);
    }
    await page.close();

    if (!wanted.length || wanted.some((id) => id.startsWith('ic-'))) {
      const ids = Object.keys(STAMPS);
      const s = await shoot(browser, markup, ids, STAMP_SCALE);
      for (const [id, png] of s.shots) {
        await save(
          join(root, 'apps/web/public/assets/stamps', `${STAMPS[id]}.webp`),
          await convert(s.page, png, 'image/webp', 0.9, null),
        );
        console.log('штамп', STAMPS[id]);
      }
      await s.page.close();
    }
  } finally {
    await browser.close();
  }
}

await main();
