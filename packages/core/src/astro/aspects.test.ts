import { describe, expect, it } from 'vitest';
import { MOIETY, aspectBetween, daysToSignChange, findAspects } from './aspects';
import { PLANET_IDS, type PlanetId } from './zodiac';

const p = (lon: number, speed: number) => ({ lon, speed });

describe('moieties (Lilly)', () => {
  it('are half of the orbs and cover the septenary', () => {
    expect(Object.keys(MOIETY).sort()).toEqual([...PLANET_IDS].sort());
    expect(MOIETY.sun * 2).toBe(15);
    expect(MOIETY.moon * 2).toBe(12);
    expect(MOIETY.saturn * 2).toBe(9);
  });
});

describe('aspectBetween', () => {
  it('applying sextile: faster Moon behind the exact point', () => {
    // Луна 10° Овна, Венера 15° Близнецов: разделение 65°, Луна догоняет → до 60° осталось 5°.
    const a = aspectBetween('moon', p(10, 13), 'venus', p(75, 1));
    expect(a).toMatchObject({ kind: 'sextile', applying: true, bySign: true });
    expect(a!.orb).toBeCloseTo(5, 10);
    expect(a!.allowedOrb).toBe(9.5);
    expect(a!.daysToExact).toBeCloseTo(5 / 12, 10);
    // Луне до конца Овна 20° / 13 = 1.5 суток, Венере 15° → совершится.
    expect(a!.perfectsBeforeSignChange).toBe(true);
  });

  it('separating once the faster planet has passed', () => {
    const a = aspectBetween('moon', p(20, 13), 'venus', p(75, 1));
    expect(a).toMatchObject({
      kind: 'sextile',
      applying: false,
      daysToExact: null,
      perfectsBeforeSignChange: false,
    });
    expect(a!.orb).toBeCloseTo(5, 10);
  });

  it('works across 0° Aries and with b behind a', () => {
    // Сатурн 358°, Марс 2° (разделение 4°), Марс быстрее и уходит → расходящееся соединение.
    const sep = aspectBetween('mars', p(2, 0.7), 'saturn', p(358, 0.1));
    expect(sep).toMatchObject({ kind: 'conjunction', applying: false, bySign: false });
    expect(sep!.orb).toBeCloseTo(4, 10);
    // Ретроградный Марс идёт назад к Сатурну → сходящееся.
    const app = aspectBetween('mars', p(2, -0.3), 'saturn', p(358, 0.1));
    expect(app).toMatchObject({ kind: 'conjunction', applying: true });
    expect(app!.daysToExact).toBeCloseTo(4 / 0.4, 10);
    // Марсу до 0° Овна 2° / 0.3 ≈ 6.7 суток < 10 → сменит знак раньше.
    expect(app!.perfectsBeforeSignChange).toBe(false);
  });

  it('retrograde planet can make an aspect apply from the other side', () => {
    // Меркурий R в 20° Рыб, Солнце 18° Рыб: Солнце идёт вперёд, Меркурий назад → сходятся.
    const a = aspectBetween('sun', p(348, 1), 'mercury', p(350, -0.5));
    expect(a).toMatchObject({ kind: 'conjunction', applying: true, bySign: true });
    expect(a!.daysToExact).toBeCloseTo(2 / 1.5, 10);
  });

  it('opposition near 180° and trine', () => {
    const opp = aspectBetween('sun', p(0, 1), 'saturn', p(176, -0.05));
    expect(opp).toMatchObject({ kind: 'opposition', bySign: false });
    expect(opp!.orb).toBeCloseTo(4, 10);
    // Солнце идёт к Сатурну по короткой дуге, разделение 176 → 175: от 180° уходит, расходящееся.
    expect(opp!.applying).toBe(false);
    const oppApp = aspectBetween('sun', p(0, -1), 'saturn', p(176, 0.05));
    expect(oppApp!.applying).toBe(true);
    const trine = aspectBetween('jupiter', p(100, 0.1), 'mars', p(222, 0.6));
    expect(trine).toMatchObject({ kind: 'trine', applying: false });
  });

  it('out of orb returns null; exact aspect is not applying', () => {
    expect(aspectBetween('mercury', p(0, 1), 'venus', p(8, 1.2))).toBeNull();
    const exact = aspectBetween('mercury', p(0, 1), 'venus', p(90, 1.2));
    expect(exact).toMatchObject({ kind: 'square', orb: 0, applying: false, daysToExact: 0 });
  });

  it('stationary pair never perfects', () => {
    const a = aspectBetween('jupiter', p(10, 0), 'saturn', p(13, 0));
    expect(a).toMatchObject({ applying: false, daysToExact: null });
  });
});

describe('daysToSignChange', () => {
  it('direct, retrograde, stationary', () => {
    expect(daysToSignChange(p(25, 1))).toBeCloseTo(5, 10);
    expect(daysToSignChange(p(25, -0.5))).toBeCloseTo(50, 10);
    expect(daysToSignChange(p(25, 0))).toBe(Infinity);
  });
});

describe('findAspects', () => {
  it('checks every pair once', () => {
    const all = Object.fromEntries(PLANET_IDS.map((id) => [id, p(0, 1)])) as Record<
      PlanetId,
      ReturnType<typeof p>
    >;
    const asp = findAspects(all);
    expect(asp).toHaveLength(21);
    expect(
      asp.every(
        (a) => a.kind === 'conjunction' && PLANET_IDS.indexOf(a.a) < PLANET_IDS.indexOf(a.b),
      ),
    ).toBe(true);
  });
});
