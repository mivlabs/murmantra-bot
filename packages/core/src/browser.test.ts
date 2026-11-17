import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import * as browser from './browser';

const SRC = dirname(fileURLToPath(import.meta.url));

/** Все локальные модули, до которых доходят импорты из файла, и все внешние спецификаторы. */
function walk(file: string, seen = new Set<string>(), external = new Set<string>()) {
  if (seen.has(file)) return { seen, external };
  seen.add(file);
  const code = readFileSync(file, 'utf8');
  for (const m of code.matchAll(/^\s*(?:import|export)\s[^'"]*?from\s+['"]([^'"]+)['"]/gm)) {
    const spec = m[1]!;
    if (!spec.startsWith('.')) {
      external.add(spec);
      continue;
    }
    const base = resolve(dirname(file), spec);
    const candidates = [base, `${base}.ts`, resolve(base, 'index.ts')];
    const next = candidates.find((p) => {
      try {
        return readFileSync(p) && p.endsWith('.ts');
      } catch {
        return false;
      }
    });
    if (next) walk(next, seen, external);
  }
  return { seen, external };
}

describe('браузерный вход', () => {
  it('не тянет модули Node (node:crypto и т.п.)', () => {
    const { seen, external } = walk(resolve(SRC, 'browser.ts'));
    expect([...external].filter((s) => s.startsWith('node:'))).toEqual([]);
    expect([...seen].some((f) => f.endsWith('rng.ts'))).toBe(false);
  });

  it('отдаёт то, что нужно фронту', () => {
    expect(browser.MAJORS_DECK).toHaveLength(22);
    expect(browser.getCardArt('major-00-fool')?.hasArt).toBe(true);
    expect(browser.getCard('major-00-fool').id).toBe('major-00-fool');
    expect(browser.CATALOG.tarot3.stars).toBe(25);
  });
});
