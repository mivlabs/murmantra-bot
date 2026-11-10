import { describe, expect, it } from 'vitest';
import { nextPerfection, signWindow } from './motion';

const b = (lon: number, speed: number) => ({ lon, speed });

describe('nextPerfection', () => {
  it('finds the applying trine of a faster planet', () => {
    // Венера 10° Льва догоняет Марса 15° Стрельца: 125° → 120°, относительная скорость 0.6.
    const p = nextPerfection(b(130, 1.1), b(255, 0.5));
    expect(p).toMatchObject({ kind: 'trine', angle: 120 });
    expect(p!.days).toBeCloseTo(5 / 0.6, 10);
    expect(p!.degrees).toBeCloseTo(5, 10);
  });

  it('finds the far side aspect (240° = trine) and conjunctions across 0° Aries', () => {
    // Луна 25° Рыб догоняет планету в 2° Овна (окно задано явно, иначе Луна сменит знак раньше).
    const p = nextPerfection(b(355, 13), b(2, 1), 1);
    expect(p).toMatchObject({ kind: 'conjunction' });
    expect(p!.degrees).toBeCloseTo(7, 10);
    // 245° сжимается к 240°: это трин с другой стороны круга.
    const q = nextPerfection(b(100, 1), b(345, 0.1));
    expect(q).toMatchObject({ kind: 'trine', angle: 120 });
    expect(q!.degrees).toBeCloseTo(5, 10);
  });

  it('handles a retrograde planet moving back into the aspect', () => {
    // Марс 20° Близнецов ретро, Сатурн 15° Водолея: 235° растёт к 240° (трин с другой стороны).
    const p = nextPerfection(b(80, -0.3), b(315, 0.03));
    expect(p).toMatchObject({ kind: 'trine' });
    expect(p!.days).toBeCloseTo(5 / 0.33, 8);
  });

  it('returns null when the aspect would perfect only after a sign change', () => {
    // Венера 27° Льва, Марс 3° Стрельца: до квадрата 6° (10 суток), а Венере до Девы 3° (2.7 суток).
    expect(nextPerfection(b(147, 1.1), b(243, 0.5))).toBeNull();
  });

  it('treats an exact aspect as perfected now and equal speeds as no motion', () => {
    expect(nextPerfection(b(10, 1), b(70, 0.5))).toMatchObject({ kind: 'sextile', days: 0 });
    expect(nextPerfection(b(10, 1), b(75, 1), 100)).toBeNull();
  });

  it('respects an explicit window', () => {
    expect(nextPerfection(b(130, 1.1), b(255, 0.5), 8)).toBeNull();
    expect(signWindow(b(10, 1), b(25, 0.5))).toBeCloseTo(10, 10);
  });
});
