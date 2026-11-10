import { afterAll, describe, expect, it } from 'vitest';
import fixtures from './__fixtures__/charts.json';
import { buildChart } from './chart';
import { AstroError } from './errors';
import {
  MAX_HOUSE_LATITUDE,
  houses,
  localSiderealDegrees,
  regiomontanusCusps,
  trueObliquity,
} from './houses';
import { lonDelta, planetPositions } from './planets';
import { PLANET_IDS } from './zodiac';

/** Сверка с эталоном Swiss Ephemeris (scripts/astro-fixtures). Допуски из docs/slices/15-core-astro.md. */
const TOL_PLANET = 0.02;
const TOL_MOON = 0.05;
const TOL_HOUSES = 0.1;
/** Суточная скорость, градусы в сутки (Луна быстрая, её допуск шире). */
const TOL_SPEED = 0.01;
const TOL_SPEED_MOON = 0.05;

const maxDev: Record<string, number> = {};
const track = (key: string, dev: number) => {
  maxDev[key] = Math.max(maxDev[key] ?? 0, dev);
};
const dist = (a: number, b: number) => Math.abs(lonDelta(a, b));

afterAll(() => {
  // Таблица для отчёта куска: максимальные отклонения от эталона, градусы.
  const rows = Object.entries(maxDev).map(([k, v]) => `${k.padEnd(14)} ${v.toFixed(5)}`);
  console.info(`max deviation vs Swiss Ephemeris (deg):\n${rows.join('\n')}`);
});

describe.each(fixtures.charts)('$id', (fx) => {
  const date = new Date(fx.dateUtc);

  it('planets: longitude, latitude, speed, retrograde', () => {
    const pos = planetPositions(date);
    for (const id of PLANET_IDS) {
      const ref = fx.planets[id];
      const got = pos[id];
      const tol = id === 'moon' ? TOL_MOON : TOL_PLANET;
      track(`${id}.lon`, dist(got.lon, ref.lon));
      track(`${id}.lat`, Math.abs(got.lat - ref.lat));
      track(`${id}.speed`, Math.abs(got.speed - ref.speed));
      expect(dist(got.lon, ref.lon), `${id} lon`).toBeLessThanOrEqual(tol);
      expect(Math.abs(got.lat - ref.lat), `${id} lat`).toBeLessThanOrEqual(tol);
      const tolSpeed = id === 'moon' ? TOL_SPEED_MOON : TOL_SPEED;
      expect(Math.abs(got.speed - ref.speed), `${id} speed`).toBeLessThanOrEqual(tolSpeed);
      expect(got.retrograde, `${id} retrograde`).toBe(ref.retrograde);
    }
  });

  it('obliquity and ARMC', () => {
    track('obliquity', Math.abs(trueObliquity(date) - fx.trueObliquity));
    track('armc', dist(localSiderealDegrees(date, fx.lon), fx.armc));
    expect(Math.abs(trueObliquity(date) - fx.trueObliquity)).toBeLessThan(0.001);
    expect(dist(localSiderealDegrees(date, fx.lon), fx.armc)).toBeLessThan(0.01);
  });

  if (Math.abs(fx.lat) > MAX_HOUSE_LATITUDE) {
    it('houses: unsupported_latitude', () => {
      expect(() => houses(date, fx.lat, fx.lon)).toThrow(AstroError);
      expect(() => buildChart({ dateUtc: date, lat: fx.lat, lon: fx.lon })).toThrow(
        expect.objectContaining({ code: 'unsupported_latitude' }),
      );
      // Сама формула за полярным кругом: только для информации в отчёте, без допуска.
      const raw = regiomontanusCusps(fx.armc, fx.trueObliquity, fx.lat);
      raw.forEach((c, i) => track('polar.cusps', dist(c, fx.cusps[i]!)));
    });
  } else {
    it('houses: ASC, MC, Regiomontanus cusps', () => {
      const h = houses(date, fx.lat, fx.lon);
      track('asc', dist(h.asc, fx.asc));
      track('mc', dist(h.mc, fx.mc));
      expect(dist(h.asc, fx.asc)).toBeLessThanOrEqual(TOL_HOUSES);
      expect(dist(h.mc, fx.mc)).toBeLessThanOrEqual(TOL_HOUSES);
      h.cusps.forEach((c, i) => {
        track('cusps', dist(c, fx.cusps[i]!));
        expect(dist(c, fx.cusps[i]!), `cusp ${i + 1}`).toBeLessThanOrEqual(TOL_HOUSES);
      });
    });
  }
});

describe('fixture coverage', () => {
  it('has retrograde Mercury and a Moon right before a sign change', () => {
    expect(
      fixtures.charts.filter((c) => c.planets.mercury.retrograde).length,
    ).toBeGreaterThanOrEqual(3);
    expect(fixtures.charts.some((c) => 30 - (c.planets.moon.lon % 30) < 0.5)).toBe(true);
    expect(fixtures.charts.length).toBeGreaterThanOrEqual(30);
  });
});
