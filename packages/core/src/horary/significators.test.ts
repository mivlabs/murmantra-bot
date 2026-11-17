import { describe, expect, it } from 'vitest';
import { findSignificators } from './significators';
import { chartWith } from './test-support/testkit';

describe('findSignificators', () => {
  it('querent = ruler of ASC, quesited = ruler of the house cusp, Moon co-significator', () => {
    const s = findSignificators(chartWith({}), 7); // ASC Весы, 7 дом Овен
    expect(s).toMatchObject({
      querent: 'venus',
      quesited: 'mars',
      coQuerent: 'moon',
      ascSign: 'libra',
      quesitedCuspSign: 'aries',
      sameRuler: false,
      pair: ['venus', 'mars'],
      pairReason: 'rulers',
    });
  });

  it('same ruler for both (Aries rising, 8th house in Scorpio): judge by the Moon', () => {
    const s = findSignificators(chartWith({}, 15), 8);
    expect(s).toMatchObject({
      querent: 'mars',
      quesited: 'mars',
      sameRuler: true,
      coQuerent: 'moon',
      pair: ['moon', 'mars'],
      pairReason: 'moon_for_shared_ruler',
    });
  });

  it('1st-house question is a shared-ruler case', () => {
    expect(findSignificators(chartWith({}), 1)).toMatchObject({
      sameRuler: true,
      pair: ['moon', 'venus'],
    });
  });

  it('Moon as a ruler is not also the co-significator', () => {
    // ASC Рак: ты = Луна, 7 дом Козерог = Сатурн.
    const s = findSignificators(chartWith({}, 105), 7);
    expect(s).toMatchObject({
      querent: 'moon',
      quesited: 'saturn',
      coQuerent: null,
      pair: ['moon', 'saturn'],
    });
    // Луна управляет 10 домом (Рак) при ASC Весы.
    expect(findSignificators(chartWith({}), 10)).toMatchObject({
      quesited: 'moon',
      coQuerent: null,
    });
  });

  it('Moon ruling both leaves no pair', () => {
    // Два куспида в Раке (как бывает на высоких широтах по Региомонтану).
    const cusps = [100, 115, 140, 170, 200, 250, 280, 295, 320, 350, 20, 70];
    const s = findSignificators(chartWith({}, 100, cusps), 2);
    expect(s).toMatchObject({
      querent: 'moon',
      quesited: 'moon',
      sameRuler: true,
      pair: null,
      pairReason: 'none',
    });
  });
});
