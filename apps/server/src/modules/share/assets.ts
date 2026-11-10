import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Ассеты карточек для сторис: шрифты (OFL, лицензии рядом в `assets/fonts`), арты арканов
 * `assets/arcana/<cardId>.jpg` (тот же id, что в манифесте `core/tarot/art.ts`; JPEG, потому что
 * resvg не читает webp) и запасной фон `assets/share/bg.jpg`.
 */

/** Из src/modules/share и из dist/ (tsup собирает в один файл) путь до apps/server/assets разный. */
function findAssetsDir(): string {
  const candidates = [
    fileURLToPath(new URL('../../../assets', import.meta.url)),
    fileURLToPath(new URL('../assets', import.meta.url)),
  ];
  return candidates.find((d) => existsSync(join(d, 'fonts'))) ?? (candidates[0] as string);
}

export const ASSETS_DIR = findAssetsDir();

export interface ShareFont {
  name: string;
  data: Buffer;
  weight: 500 | 600 | 700;
  style: 'normal' | 'italic';
}

const FONT_FILES: readonly {
  file: string;
  name: string;
  weight: 500 | 600 | 700;
  italic: boolean;
}[] = [
  { file: 'cormorant-garamond-{s}-600-italic.woff', name: 'Cormorant', weight: 600, italic: true },
  { file: 'cormorant-garamond-{s}-700-italic.woff', name: 'Cormorant', weight: 700, italic: true },
  { file: 'manrope-{s}-500-normal.woff', name: 'Manrope', weight: 500, italic: false },
  { file: 'manrope-{s}-700-normal.woff', name: 'Manrope', weight: 700, italic: false },
  { file: 'ibm-plex-mono-{s}-600-normal.woff', name: 'Plex Mono', weight: 600, italic: false },
];

let fontsPromise: Promise<ShareFont[]> | null = null;

/** Шрифты читаются один раз на процесс. */
export function loadFonts(dir = ASSETS_DIR): Promise<ShareFont[]> {
  if (dir !== ASSETS_DIR) return readFonts(dir);
  fontsPromise ??= readFonts(dir).catch((err: unknown) => {
    fontsPromise = null;
    throw err;
  });
  return fontsPromise;
}

async function readFonts(dir: string): Promise<ShareFont[]> {
  const out: ShareFont[] = [];
  for (const f of FONT_FILES) {
    for (const subset of ['latin', 'cyrillic']) {
      out.push({
        // подмножества под разными именами: satori берёт первый шрифт с совпавшим именем
        name: subset === 'cyrillic' ? `${f.name} Cyr` : f.name,
        data: await readFile(join(dir, 'fonts', f.file.replace('{s}', subset))),
        weight: f.weight,
        style: f.italic ? 'italic' : 'normal',
      });
    }
  }
  return out;
}

const imageCache = new Map<string, Promise<string | null>>();

async function readDataUri(path: string): Promise<string | null> {
  try {
    const data = await readFile(path);
    return `data:image/jpeg;base64,${data.toString('base64')}`;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw err;
  }
}

function cached(path: string): Promise<string | null> {
  let p = imageCache.get(path);
  if (!p) {
    p = readDataUri(path);
    imageCache.set(path, p);
  }
  return p;
}

/** Арт карты как data URI; null: файла нет (карточка нарисует плейсхолдер). */
export function cardArt(cardId: string, dir = ASSETS_DIR): Promise<string | null> {
  if (!/^[a-z0-9-]+$/.test(cardId)) return Promise.resolve(null);
  return cached(join(dir, 'arcana', `${cardId}.jpg`));
}

/** Фон бренда без кота (пейзаж): для карточек, где нет арта. */
export function brandBackground(dir = ASSETS_DIR): Promise<string | null> {
  return cached(join(dir, 'share', 'bg.jpg'));
}
