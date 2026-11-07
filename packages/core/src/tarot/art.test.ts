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
  it('hasArt=false до появления файлов', () => {
    expect(Object.values(ART_MANIFEST).every((a) => !a.hasArt)).toBe(true);
  });
  it('getCardArt возвращает undefined для младших', () => {
    expect(getCardArt('major-00-fool')?.hasArt).toBe(false);
    expect(getCardArt('wands-01-ace')).toBeUndefined();
  });
});
