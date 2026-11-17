import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { describe, expect, it, vi } from 'vitest';
import { buildShareModel, type ShareCardModel } from './model';
import { H, renderShareCard, W } from './render';
import { LONG_NAMES, SOURCES } from './test-support';

/**
 * Снапшоты PNG по одному на шаблон (кириллица, ⭐, длинные имена и цитаты). Эталоны лежат в
 * `__snapshots__/share-<name>.png` в масштабе 1:4 (270×480, чтобы не раздувать репозиторий);
 * нет файла → тест его запишет. Обновить: удалить файл и
 * прогнать тест, затем посмотреть картинку глазами.
 */
vi.setConfig({ testTimeout: 60_000 });

const SNAP_DIR = fileURLToPath(new URL('./__snapshots__', import.meta.url));
const link = 't.me/ezokot_bot/app';

function model(name: keyof typeof SOURCES): ShareCardModel {
  const m = buildShareModel(SOURCES[name], {
    link,
    ...(name === 'compat' ? { names: LONG_NAMES } : {}),
  });
  if (!m) throw new Error(`нет модели ${name}`);
  return m;
}

const SCALE = 4;

/** Уменьшение в 4 раза усреднением блоков 4×4. */
function shrink(src: PNG): PNG {
  const w = Math.floor(src.width / SCALE);
  const h = Math.floor(src.height / SCALE);
  const out = new PNG({ width: w, height: h });
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      for (let k = 0; k < 4; k++) {
        let sum = 0;
        for (let dy = 0; dy < SCALE; dy++) {
          for (let dx = 0; dx < SCALE; dx++) {
            sum += src.data[((y * SCALE + dy) * src.width + x * SCALE + dx) * 4 + k] ?? 0;
          }
        }
        out.data[(y * w + x) * 4 + k] = Math.round(sum / (SCALE * SCALE));
      }
    }
  }
  return out;
}

/** Доля пикселей, где хоть один канал отличается больше чем на 24 из 255. */
function diffRatio(a: PNG, b: PNG): number {
  let bad = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    for (let k = 0; k < 4; k++) {
      if (Math.abs((a.data[i + k] ?? 0) - (b.data[i + k] ?? 0)) > 24) {
        bad++;
        break;
      }
    }
  }
  return bad / (a.width * a.height);
}

describe('renderShareCard', () => {
  const cases = ['daily', 'yesno', 'spread', 'portrait', 'horary', 'compat'] as const;
  it.each(cases)('%s совпадает со снапшотом', async (name) => {
    const { png, ms } = await renderShareCard(model(name));
    const img = PNG.sync.read(png);
    expect([img.width, img.height]).toEqual([W, H]);
    // Порог с запасом на медленную машину CI; на Railway цель < 800 мс (см. отчёт среза 20).
    expect(ms).toBeLessThan(10_000);

    const small = shrink(img);
    const file = join(SNAP_DIR, `share-${name}.png`);
    if (!existsSync(file)) {
      mkdirSync(SNAP_DIR, { recursive: true });
      writeFileSync(file, PNG.sync.write(small));
      return;
    }
    const ref = PNG.sync.read(readFileSync(file));
    expect([ref.width, ref.height]).toEqual([small.width, small.height]);
    expect(diffRatio(small, ref)).toBeLessThan(0.005);
  });

  it('нет арта карты: плейсхолдер, а не падение', async () => {
    const m = model('spread');
    const broken: ShareCardModel = {
      ...m,
      cards: (m.cards ?? []).map((c) => ({ ...c, cardId: 'major-99-missing' })),
    };
    const { png } = await renderShareCard(broken);
    expect(PNG.sync.read(png).width).toBe(W);
  });

  it('карточка без дырок: эталон отличается от другого шаблона', () => {
    const a = PNG.sync.read(readFileSync(join(SNAP_DIR, 'share-daily.png')));
    const b = PNG.sync.read(readFileSync(join(SNAP_DIR, 'share-compat.png')));
    // у всех карточек общая бумага листка, поэтому порог ниже, чем был у полноцветных фонов
    expect(diffRatio(a, b)).toBeGreaterThan(0.08);
  });
});
