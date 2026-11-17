import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Ассеты карточек для сторис: шрифты листка Old Standard TT и Libre Franklin (OFL, лицензии
 * рядом в `assets/fonts`) и гравюры арканов `assets/arcana/<cardId>.jpg` (тот же id, что в
 * манифесте `core/tarot/art.ts`; JPEG, потому что resvg не читает webp).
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
  weight: 400 | 600 | 700;
  style: 'normal' | 'italic';
}

const FONT_FILES: readonly {
  file: string;
  name: string;
  weight: 400 | 600 | 700;
  italic: boolean;
}[] = [
  { file: 'old-standard-tt-{s}-400-normal.woff', name: 'Old Standard', weight: 400, italic: false },
  { file: 'old-standard-tt-{s}-400-italic.woff', name: 'Old Standard', weight: 400, italic: true },
  { file: 'old-standard-tt-{s}-700-normal.woff', name: 'Old Standard', weight: 700, italic: false },
  { file: 'libre-franklin-{s}-600-normal.woff', name: 'Franklin', weight: 600, italic: false },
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
