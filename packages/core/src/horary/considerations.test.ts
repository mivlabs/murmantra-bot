import { describe, expect, it } from 'vitest';
import { findConsiderations, isMoonVoid } from './considerations';
import { chartWith } from './test-support/testkit';

const ids = (c: ReturnType<typeof findConsiderations>) => c.map((x) => x.id);

describe('findConsiderations', () => {
  it('quiet chart: only the void Moon', () => {
    const c = findConsiderations(chartWith({}));
    expect(ids(c)).toEqual(['void_moon']);
    expect(c[0]!.blocking).toBe(false);
  });

  it('early ASC (< 3°) blocks judgement', () => {
    const c = findConsiderations(chartWith({}, 182));
    expect(c[0]).toMatchObject({ id: 'early_asc', blocking: true, data: { ascDegree: 2 } });
  });

  it('late ASC (> 27°) blocks judgement', () => {
    expect(findConsiderations(chartWith({}, 208))[0]).toMatchObject({
      id: 'late_asc',
      blocking: true,
    });
    // Ровно 3° и 27° ещё радикальны.
    expect(ids(findConsiderations(chartWith({}, 183)))).not.toContain('early_asc');
    expect(ids(findConsiderations(chartWith({}, 207)))).not.toContain('late_asc');
  });

  it('Moon is not void when she perfects any aspect before leaving her sign', () => {
    // Луна 10° Тельца, Венера 15° Девы: трин через 5° / (13.18 − 1.1) суток.
    const chart = chartWith({ moon: { lon: 40 }, venus: { lon: 165 } });
    expect(isMoonVoid(chart)).toBe(false);
    expect(ids(findConsiderations(chart))).not.toContain('void_moon');
  });

  it('Moon is void even if the other planet stays: only her own sign change matters', () => {
    // Луна 28° Рыб, Сатурн 5° Козерога: секстиль через 23°, а до Овна 2°.
    expect(isMoonVoid(chartWith({ moon: { lon: 358 }, saturn: { lon: 275 } }))).toBe(true);
  });

  it('Saturn in the 1st or 7th house', () => {
    expect(ids(findConsiderations(chartWith({ saturn: { lon: 200 } })))).toContain('saturn_in_1');
    expect(ids(findConsiderations(chartWith({ saturn: { lon: 20 } })))).toContain('saturn_in_7');
  });

  it('Moon in via combusta (15° Libra – 15° Scorpio)', () => {
    expect(ids(findConsiderations(chartWith({ moon: { lon: 195 } })))).toContain('via_combusta');
    expect(ids(findConsiderations(chartWith({ moon: { lon: 224.9 } })))).toContain('via_combusta');
    expect(ids(findConsiderations(chartWith({ moon: { lon: 225 } })))).not.toContain(
      'via_combusta',
    );
    expect(ids(findConsiderations(chartWith({ moon: { lon: 194.9 } })))).not.toContain(
      'via_combusta',
    );
  });
});
