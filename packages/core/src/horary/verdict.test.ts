import { describe, expect, it } from 'vitest';
import type { Consideration } from './considerations';
import type { HoraryFacts, PerfectionFact } from './testimonies';
import { decideVerdict } from './verdict';

const NONE: HoraryFacts = {
  perfection: null,
  moonPerfection: null,
  translation: null,
  collection: null,
  mutualReception: false,
  quesitedReceivesQuerent: false,
};
const perf = (
  kind: PerfectionFact['kind'],
  extra: Partial<PerfectionFact> = {},
): PerfectionFact => ({
  kind,
  angle: 0,
  days: 2,
  degrees: 3,
  between: ['venus', 'mars'],
  via: 'rulers',
  prohibitedBy: null,
  ...extra,
});
const cons = (id: Consideration['id'], blocking = false): Consideration => ({
  id,
  blocking,
  text_ru: '',
  data: {},
});

describe('decideVerdict', () => {
  it('non-radical chart is unclear whatever the testimonies', () => {
    expect(
      decideVerdict({ ...NONE, perfection: perf('trine') }, [cons('early_asc', true)]),
    ).toMatchObject({
      verdict: 'unclear',
      confidence: 'low',
      reason: 'not_radical',
    });
  });

  it('perfection without prohibition is yes; strength by aspect type', () => {
    expect(decideVerdict({ ...NONE, perfection: perf('trine') }, [])).toMatchObject({
      verdict: 'yes',
      confidence: 'high',
      reason: 'perfection',
    });
    expect(decideVerdict({ ...NONE, perfection: perf('sextile') }, []).confidence).toBe('medium');
    expect(decideVerdict({ ...NONE, perfection: perf('square') }, []).confidence).toBe('low');
    expect(decideVerdict({ ...NONE, perfection: perf('opposition') }, []).confidence).toBe('low');
  });

  it('reception strengthens, void Moon weakens', () => {
    expect(
      decideVerdict({ ...NONE, perfection: perf('sextile'), mutualReception: true }, []).confidence,
    ).toBe('high');
    expect(
      decideVerdict({ ...NONE, perfection: perf('square'), quesitedReceivesQuerent: true }, [])
        .confidence,
    ).toBe('medium');
    expect(
      decideVerdict({ ...NONE, perfection: perf('trine') }, [cons('void_moon')]).confidence,
    ).toBe('medium');
  });

  it('Moon perfection counts as yes but one step weaker', () => {
    const r = decideVerdict({ ...NONE, moonPerfection: perf('trine', { via: 'moon' }) }, []);
    expect(r).toMatchObject({ verdict: 'yes', confidence: 'medium', reason: 'moon_perfection' });
    expect(r.decisive?.via).toBe('moon');
  });

  it('prohibited perfection does not count', () => {
    expect(
      decideVerdict({ ...NONE, perfection: perf('trine', { prohibitedBy: 'saturn' }) }, []),
    ).toMatchObject({
      verdict: 'no',
      reason: 'no_perfection',
    });
    expect(
      decideVerdict(
        {
          ...NONE,
          perfection: perf('trine', { prohibitedBy: 'saturn' }),
          moonPerfection: perf('sextile', { via: 'moon' }),
        },
        [],
      ).reason,
    ).toBe('moon_perfection');
  });

  it('translation or collection without perfection is unclear', () => {
    expect(decideVerdict({ ...NONE, translation: 'mercury' }, []).verdict).toBe('unclear');
    expect(decideVerdict({ ...NONE, collection: 'saturn' }, []).reason).toBe(
      'translation_or_collection',
    );
  });

  it('nothing connects: no, more certain with a void Moon', () => {
    expect(decideVerdict(NONE, [])).toMatchObject({ verdict: 'no', confidence: 'medium' });
    expect(decideVerdict(NONE, [cons('void_moon')]).confidence).toBe('high');
  });
});
