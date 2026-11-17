import { describe, expect, it } from 'vitest';
import fixtures from './__fixtures__/charts.json';
import { buildChart } from './chart';
import { AstroError } from './errors';
import { houseOf, houses, regiomontanusCusps } from './houses';
import { planetPosition } from './planets';
import { PLANET_IDS } from './zodiac';

const MOSCOW = { lat: 55.7558, lon: 37.6173 };

describe('houses', () => {
  it('rejects latitudes above 66° with unsupported_latitude', () => {
    const d = new Date('2026-11-10T12:00:00Z');
    for (const lat of [66.01, -70, 90]) {
      expect(() => houses(d, lat, 0)).toThrow(
        expect.objectContaining({ name: 'AstroError', code: 'unsupported_latitude' }),
      );
    }
    expect(() => houses(d, 66, 0)).not.toThrow();
  });

  it('validates inputs', () => {
    const d = new Date('2026-11-10T12:00:00Z');
    expect(() => houses(new Date('nope'), 55, 37)).toThrow(
      expect.objectContaining({ code: 'invalid_input' }),
    );
    expect(() => houses(d, Number.NaN, 37)).toThrow(
      expect.objectContaining({ code: 'invalid_input' }),
    );
    expect(() => houses(d, 91, 37)).toThrow(expect.objectContaining({ code: 'invalid_input' }));
    expect(() => houses(d, 55, 181)).toThrow(expect.objectContaining({ code: 'invalid_input' }));
    expect(() => planetPosition('sun', new Date(Number.NaN))).toThrow(AstroError);
  });

  it('at the equator with ARMC 0 the houses are symmetric around the Aries point', () => {
    const c = regiomontanusCusps(0, 23.44, 0);
    expect(c[9]).toBeCloseTo(0, 10);
    expect(c[0]).toBeCloseTo(90, 10);
    // На экваторе полюса кругов нулевые: куспиды = проекции точек экватора через полюс мира.
    expect(c[10]).toBeCloseTo(
      (Math.atan2(
        Math.sin(Math.PI / 6),
        Math.cos(Math.PI / 6) * Math.cos((23.44 * Math.PI) / 180),
      ) *
        180) /
        Math.PI,
      10,
    );
  });

  it('opposite cusps differ by 180° and ascend in zodiacal order', () => {
    const h = houses(new Date('2024-06-01T08:00:00Z'), MOSCOW.lat, MOSCOW.lon);
    for (let i = 0; i < 6; i++)
      expect((h.cusps[i + 6]! - h.cusps[i]! + 360) % 360).toBeCloseTo(180, 10);
    for (let i = 0; i < 12; i++) {
      const span = (h.cusps[(i + 1) % 12]! - h.cusps[i]! + 360) % 360;
      expect(span).toBeGreaterThan(0);
      expect(span).toBeLessThan(180);
    }
  });

  it('houseOf: cusp belongs to its house, wraps through 0°', () => {
    const cusps = [350, 20, 50, 80, 110, 140, 170, 200, 230, 260, 290, 320];
    expect(houseOf(350, cusps)).toBe(1);
    expect(houseOf(5, cusps)).toBe(1);
    expect(houseOf(19.99, cusps)).toBe(1);
    expect(houseOf(20, cusps)).toBe(2);
    expect(houseOf(349.99, cusps)).toBe(12);
  });
});

describe('buildChart', () => {
  it('assembles planets with sign, house and dignities', () => {
    const fx = fixtures.charts.find((c) => c.id === 'msk-2023-05-mercury-rx')!;
    const chart = buildChart({ dateUtc: new Date(fx.dateUtc), lat: fx.lat, lon: fx.lon });
    expect(chart.dateUtc).toBe('2023-05-01T12:00:00.000Z');
    expect(chart.cusps).toHaveLength(12);
    expect(chart.asc).toBe(chart.cusps[0]);
    expect(chart.mc).toBe(chart.cusps[9]);
    // 12:00 UTC = 15:00 в Москве: Солнце над горизонтом.
    expect(chart.isDayChart).toBe(true);
    expect(chart.planets.mercury.retrograde).toBe(true);
    // Солнце 11° Тельца.
    expect(chart.planets.sun.sign).toBe('taurus');
    expect(Math.floor(chart.planets.sun.degreeInSign)).toBe(10);
    for (const id of PLANET_IDS) {
      const pl = chart.planets[id];
      expect(pl.house).toBeGreaterThanOrEqual(1);
      expect(pl.house).toBeLessThanOrEqual(12);
      expect(pl.house).toBe(houseOf(pl.lon, chart.cusps));
    }
    expect(chart.aspects.length).toBeGreaterThan(0);
  });

  it('night chart when the Sun is below the horizon', () => {
    const chart = buildChart({ dateUtc: new Date('2023-05-01T22:00:00Z'), ...MOSCOW });
    expect(chart.isDayChart).toBe(false);
    expect(chart.planets.sun.house).toBeLessThanOrEqual(6);
  });

  it('day/night matches the Sun house in every fixture with houses', () => {
    for (const fx of fixtures.charts.filter((c) => Math.abs(c.lat) <= 66)) {
      const sunHouse = houseOf(fx.planets.sun.lon, fx.cusps);
      const chart = buildChart({ dateUtc: new Date(fx.dateUtc), lat: fx.lat, lon: fx.lon });
      expect(chart.isDayChart, fx.id).toBe(sunHouse >= 7);
    }
  });

  it('builds one chart in under 20 ms', () => {
    const input = { dateUtc: new Date('2026-11-10T12:00:00Z'), ...MOSCOW };
    for (let i = 0; i < 5; i++) buildChart(input); // прогрев JIT
    const runs = 50;
    const t0 = performance.now();
    for (let i = 0; i < runs; i++)
      buildChart({ ...input, dateUtc: new Date(input.dateUtc.getTime() + i * 3_600_000) });
    const perChart = (performance.now() - t0) / runs;
    console.info(`buildChart: ${perChart.toFixed(2)} ms per chart`);
    expect(perChart).toBeLessThan(20);
  });
});
