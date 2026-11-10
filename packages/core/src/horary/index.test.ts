import { describe, expect, it } from 'vitest';
import { AstroError } from '../astro/errors';
import { buildChart } from '../astro/chart';
import { houseLabelRu, horaryLlmFacts, judge } from './index';
import { chartWith } from './test-support/testkit';

const TRINE = chartWith({ venus: { lon: 130 }, mars: { lon: 255 } });

describe('judge', () => {
  it('returns significators, testimonies, considerations, verdict and timing', () => {
    const j = judge({ chart: TRINE, quesitedHouse: 7 });
    expect(j.significators).toMatchObject({ querent: 'venus', quesited: 'mars' });
    expect(j.radical).toBe(true);
    expect(j).toMatchObject({ verdict: 'yes', confidence: 'medium', reason: 'perfection' });
    expect(j.considerations.map((c) => c.id)).toEqual(['void_moon']);
    // Быстрая планета пары Венера: 10 дом (угловой) во Льве (фиксированный) → месяцы, 5° → 5–6.
    expect(j.timing).toMatchObject({
      unit: 'months',
      low: 5,
      high: 6,
      text_ru: 'ориентировочно 5–6 месяцев',
    });
  });

  it('timing only for yes', () => {
    expect(
      judge({ chart: chartWith({ venus: { lon: 100 }, mars: { lon: 233 } }), quesitedHouse: 7 })
        .timing,
    ).toBeUndefined();
  });

  it('rejects an invalid house', () => {
    for (const h of [0, 13, 2.5, Number.NaN]) {
      expect(() => judge({ chart: TRINE, quesitedHouse: h })).toThrow(AstroError);
    }
  });

  it('works on a real chart and is deterministic', () => {
    const chart = buildChart({
      dateUtc: new Date('2026-11-10T09:30:00Z'),
      lat: 55.7558,
      lon: 37.6173,
    });
    const a = judge({ chart, quesitedHouse: 10 });
    const b = judge({ chart, quesitedHouse: 10 });
    expect(a).toEqual(b);
    expect(['yes', 'no', 'unclear']).toContain(a.verdict);
    expect(a.testimonies[0]!.id).toBe('significators');
    for (const t of a.testimonies) {
      expect(t.text_ru_short.length).toBeGreaterThan(10);
      expect(['positive', 'negative', 'neutral']).toContain(t.kind);
    }
  });
});

describe('horaryLlmFacts', () => {
  it('maps the judgement onto HoraryInput fields of the LLM layer', () => {
    const j = judge({ chart: TRINE, quesitedHouse: 7 });
    const f = horaryLlmFacts(j);
    expect(f.verdict).toBe('yes');
    expect(f.timing).toBe('ориентировочно 5–6 месяцев');
    expect(f.testimonies).toHaveLength(j.testimonies.length);
    expect(f.testimonies.find((t) => t.text.includes('трином'))?.stance).toBe('for');
    expect(f.testimonies.some((t) => t.stance === 'against')).toBe(true);
    expect(f.testimonies[0]!.stance).toBe('neutral');
    expect(f.warnings).toEqual([j.considerations[0]!.text_ru]);
  });

  it('omits timing when there is none', () => {
    const f = horaryLlmFacts(judge({ chart: chartWith({}), quesitedHouse: 7 }));
    expect('timing' in f).toBe(false);
  });
});

describe('houseLabelRu', () => {
  it('uses the classifier label or the house topic', () => {
    expect(houseLabelRu(7, 'бывший партнёр')).toBe('бывший партнёр (7 дом)');
    expect(houseLabelRu(10)).toBe('карьера, начальство, репутация (10 дом)');
    expect(houseLabelRu(10, '  ')).toBe('карьера, начальство, репутация (10 дом)');
    expect(houseLabelRu(13)).toBe('вопрос (13 дом)');
  });
});
