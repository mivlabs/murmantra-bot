import { describe, expect, it } from 'vitest';
import {
  DIGNITY_SCORE,
  EGYPTIAN_TERMS,
  EXALTATION,
  FACES,
  PLANET_IDS,
  SIGNS,
  SIGN_ELEMENT,
  SIGN_RULER,
  TRIPLICITY,
  degreeInSign,
  detrimentsOf,
  domicilesOf,
  essentialDignity,
  faceRulerAt,
  fallOf,
  norm360,
  signOf,
  termRulerAt,
  triplicityRulerAt,
} from './zodiac';

const lonOf = (sign: (typeof SIGNS)[number], deg: number) => SIGNS.indexOf(sign) * 30 + deg;

describe('sign and degree', () => {
  it('normalizes and splits longitude', () => {
    expect(norm360(-30)).toBe(330);
    expect(norm360(720)).toBe(0);
    expect(norm360(-1e-15)).toBe(0);
    expect(norm360(-1e-13)).toBeLessThan(360);
    expect(norm360(-0)).toBe(0);
    expect(norm360(359.9999)).toBeCloseTo(359.9999);
    expect(signOf(0)).toBe('aries');
    expect(signOf(29.999)).toBe('aries');
    expect(signOf(30)).toBe('taurus');
    expect(signOf(359.99)).toBe('pisces');
    expect(signOf(-0.5)).toBe('pisces');
    expect(degreeInSign(45.5)).toBeCloseTo(15.5, 10);
  });
});

describe('rulers, exaltations, falls, detriments', () => {
  it('each planet rules the traditional signs', () => {
    expect(domicilesOf('sun')).toEqual(['leo']);
    expect(domicilesOf('moon')).toEqual(['cancer']);
    expect(domicilesOf('mercury')).toEqual(['gemini', 'virgo']);
    expect(domicilesOf('venus')).toEqual(['taurus', 'libra']);
    expect(domicilesOf('mars')).toEqual(['aries', 'scorpio']);
    expect(domicilesOf('jupiter')).toEqual(['sagittarius', 'pisces']);
    expect(domicilesOf('saturn')).toEqual(['capricorn', 'aquarius']);
    expect(Object.keys(SIGN_RULER)).toHaveLength(12);
  });

  it('detriments are opposite the domiciles', () => {
    expect(detrimentsOf('sun')).toEqual(['aquarius']);
    expect(detrimentsOf('moon')).toEqual(['capricorn']);
    expect(detrimentsOf('mercury')).toEqual(['sagittarius', 'pisces']);
    expect(detrimentsOf('venus')).toEqual(['scorpio', 'aries']);
    expect(detrimentsOf('mars')).toEqual(['libra', 'taurus']);
    expect(detrimentsOf('jupiter')).toEqual(['gemini', 'virgo']);
    expect(detrimentsOf('saturn')).toEqual(['cancer', 'leo']);
  });

  it('exaltations and falls', () => {
    expect(EXALTATION).toEqual({
      sun: { sign: 'aries', degree: 19 },
      moon: { sign: 'taurus', degree: 3 },
      mercury: { sign: 'virgo', degree: 15 },
      venus: { sign: 'pisces', degree: 27 },
      mars: { sign: 'capricorn', degree: 28 },
      jupiter: { sign: 'cancer', degree: 15 },
      saturn: { sign: 'libra', degree: 21 },
    });
    expect(PLANET_IDS.map(fallOf)).toEqual([
      'libra',
      'scorpio',
      'pisces',
      'virgo',
      'cancer',
      'capricorn',
      'aries',
    ]);
  });
});

describe('triplicities (Lilly)', () => {
  it('day and night rulers', () => {
    expect(TRIPLICITY.fire).toEqual({ day: 'sun', night: 'jupiter' });
    expect(TRIPLICITY.earth).toEqual({ day: 'venus', night: 'moon' });
    expect(TRIPLICITY.air).toEqual({ day: 'saturn', night: 'mercury' });
    expect(TRIPLICITY.water).toEqual({ day: 'mars', night: 'mars' });
    expect(triplicityRulerAt(lonOf('leo', 5), true)).toBe('sun');
    expect(triplicityRulerAt(lonOf('leo', 5), false)).toBe('jupiter');
  });

  it('elements cycle fire, earth, air, water', () => {
    expect(SIGNS.map((s) => SIGN_ELEMENT[s])).toEqual(
      Array.from({ length: 12 }, (_, i) => (['fire', 'earth', 'air', 'water'] as const)[i % 4]),
    );
  });
});

describe('Egyptian terms', () => {
  it('each sign has 5 terms that end at 30° and use every non-luminary once', () => {
    for (const sign of SIGNS) {
      const terms = EGYPTIAN_TERMS[sign];
      expect(terms).toHaveLength(5);
      expect(terms[4]![1]).toBe(30);
      expect(new Set(terms.map(([p]) => p))).toEqual(
        new Set(['mercury', 'venus', 'mars', 'jupiter', 'saturn']),
      );
      terms.slice(1).forEach(([, end], i) => expect(end).toBeGreaterThan(terms[i]![1]));
    }
  });

  it('per-planet totals match the classical sums (Jupiter 79, Venus 82, Mercury 76, Mars 66, Saturn 57)', () => {
    const totals: Record<string, number> = {};
    for (const sign of SIGNS) {
      let start = 0;
      for (const [p, end] of EGYPTIAN_TERMS[sign]) {
        totals[p] = (totals[p] ?? 0) + end - start;
        start = end;
      }
    }
    expect(totals).toEqual({ jupiter: 79, venus: 82, mercury: 76, mars: 66, saturn: 57 });
  });

  it('looks up the term ruler at a longitude', () => {
    expect(termRulerAt(lonOf('aries', 0))).toBe('jupiter');
    expect(termRulerAt(lonOf('aries', 5.99))).toBe('jupiter');
    expect(termRulerAt(lonOf('aries', 6))).toBe('venus');
    expect(termRulerAt(lonOf('pisces', 29.99))).toBe('saturn');
    expect(termRulerAt(lonOf('virgo', 20))).toBe('jupiter');
  });
});

describe('faces', () => {
  it('follow the Chaldean order from Mars at 0° Aries', () => {
    const chaldean = ['saturn', 'jupiter', 'mars', 'sun', 'venus', 'mercury', 'moon'];
    const flat = SIGNS.flatMap((s) => FACES[s]);
    expect(flat).toHaveLength(36);
    flat.forEach((p, i) => expect(p).toBe(chaldean[(i + 2) % 7]));
    expect(faceRulerAt(lonOf('aries', 9.99))).toBe('mars');
    expect(faceRulerAt(lonOf('aries', 10))).toBe('sun');
    expect(faceRulerAt(lonOf('pisces', 29.99))).toBe('mars');
  });
});

describe('essentialDignity', () => {
  it('Sun at 19° Aries by day: exaltation, triplicity, face (10–20° Aries)', () => {
    const d = essentialDignity('sun', lonOf('aries', 19), true);
    expect(d.dignities).toEqual(['exaltation', 'triplicity', 'face']);
    expect(d.debilities).toEqual([]);
    expect(d.score).toBe(4 + 3 + 1);
  });

  it('Mars in Scorpio: domicile, triplicity (water day and night), term at 0–7°, face at 0–10°', () => {
    const d = essentialDignity('mars', lonOf('scorpio', 3), false);
    expect(d.dignities).toEqual(['domicile', 'triplicity', 'term', 'face']);
    expect(d.score).toBe(5 + 3 + 2 + 1);
  });

  it('Saturn in Aries: fall and peregrine', () => {
    // 22° Овна: терм Марса, фас Венеры (20–30), триплицитет огня днём Солнце.
    const d = essentialDignity('saturn', lonOf('aries', 22), true);
    expect(d.dignities).toEqual([]);
    expect(d.debilities).toEqual(['fall', 'peregrine']);
    expect(d.score).toBe(DIGNITY_SCORE.fall + DIGNITY_SCORE.peregrine);
  });

  it('Venus in Aries: detriment, but term (6–12°) saves it from peregrine', () => {
    const d = essentialDignity('venus', lonOf('aries', 8), true);
    expect(d.dignities).toEqual(['term']);
    expect(d.debilities).toEqual(['detriment']);
    expect(d.score).toBe(2 - 5);
  });
});
