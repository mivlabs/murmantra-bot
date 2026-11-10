import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ART_MANIFEST, getCardArt } from './art';
import { MAJORS_DECK } from './deck';

describe('art manifest', () => {
  it('содержит 22 старших аркана с путями /assets/arcana/<id>.webp', () => {
    expect(Object.keys(ART_MANIFEST)).toHaveLength(22);
    for (const c of MAJORS_DECK) {
      expect(ART_MANIFEST[c.id]?.path).toBe(`/assets/arcana/${c.id}.webp`);
    }
  });
  it('у всех 22 старших арканов есть арт, и файл действительно лежит в web/public', () => {
    const publicDir = fileURLToPath(new URL('../../../../apps/web/public', import.meta.url));
    for (const c of MAJORS_DECK) {
      const art = ART_MANIFEST[c.id];
      expect(art?.hasArt).toBe(true);
      expect(existsSync(join(publicDir, art!.path))).toBe(true);
    }
  });
  it('getCardArt возвращает undefined для младших', () => {
    expect(getCardArt('major-00-fool')?.hasArt).toBe(true);
    expect(getCardArt('wands-01-ace')).toBeUndefined();
  });
});
