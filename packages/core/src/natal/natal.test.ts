import { afterAll, describe, expect, it } from 'vitest';
import { lonDelta } from '../astro/planets';
import fixtures from './__fixtures__/natal.json';
import { buildNatalChart, natalAspects, NATAL_POINT_IDS, type NatalPoint } from './chart';
import { natalHouses } from './houses';
import { formatDegree } from './ru';
import { localToUtc, tzOffsetMinutes } from './time';

/** Сверка с Swiss Ephemeris (scripts/astro-fixtures/generate_natal.py). Допуски как у хорара. */
const TOL_PLANET = 0.02;
const TOL_MOON = 0.05;
const TOL_HOUSES = 0.1;
const dist = (a: number, b: number) => Math.abs(lonDelta(a, b));
const maxDev: Record<string, number> = {};
const track = (k: string, v: number) => (maxDev[k] = Math.max(maxDev[k] ?? 0, v));
afterAll(() => {
  const rows = Object.entries(maxDev).map(([k, v]) => `${k.padEnd(10)} ${v.toFixed(5)}`);
  console.info(`natal: max deviation vs Swiss Ephemeris (deg):\n${rows.join('\n')}`);
});

describe.each(fixtures.charts)('$id', (fx) => {
  const date = new Date(fx.dateUtc);
  const chart = buildNatalChart({ dateUtc: date, lat: fx.lat, lon: fx.lon, timeKnown: true });

  it('планеты, Плутон и средний узел', () => {
    for (const p of chart.points) {
      const ref = fx.planets[p.id as keyof typeof fx.planets];
      const dev = dist(p.lon, ref.lon);
      track(p.id, dev);
      expect(dev, p.id).toBeLessThan(p.id === 'moon' ? TOL_MOON : TOL_PLANET);
      if (p.id !== 'node' && Math.abs(ref.speed) > 0.002) {
        expect(p.retrograde, `${p.id} retrograde`).toBe(ref.retrograde);
      }
    }
  });

  it(`дома (${fx.houseSystem})`, () => {
    const h = natalHouses(date, fx.lat, fx.lon);
    expect(h.system).toBe(fx.houseSystem);
    expect(dist(h.asc, fx.asc)).toBeLessThan(TOL_HOUSES);
    expect(dist(h.mc, fx.mc)).toBeLessThan(TOL_HOUSES);
    fx.cusps.forEach((c, i) => {
      const dev = dist(h.cusps[i]!, c);
      track(`cusp`, dev);
      expect(dev, `cusp ${i + 1}`).toBeLessThan(TOL_HOUSES);
    });
  });
});

describe('время рождения', () => {
  it('Москва зимой 1985: UTC+3', () => {
    expect(localToUtc({ y: 1985, m: 1, d: 10, hh: 9, mm: 0 }, 'Europe/Moscow').toISOString()).toBe(
      '1985-01-10T06:00:00.000Z',
    );
  });
  it('Москва летом 1985 (летнее время СССР): UTC+4', () => {
    expect(localToUtc({ y: 1985, m: 7, d: 10, hh: 9, mm: 0 }, 'Europe/Moscow').toISOString()).toBe(
      '1985-07-10T05:00:00.000Z',
    );
  });
  it('Москва 2012 (постоянное летнее): UTC+4, 2020: UTC+3', () => {
    expect(tzOffsetMinutes(Date.UTC(2012, 0, 1), 'Europe/Moscow')).toBe(240);
    expect(tzOffsetMinutes(Date.UTC(2020, 0, 1), 'Europe/Moscow')).toBe(180);
  });
  it('Новосибирск и Алматы', () => {
    expect(
      localToUtc({ y: 2001, m: 3, d: 14, hh: 7, mm: 30 }, 'Asia/Novosibirsk').toISOString(),
    ).toBe('2001-03-14T01:30:00.000Z');
    expect(localToUtc({ y: 2010, m: 5, d: 1, hh: 12, mm: 0 }, 'Asia/Almaty').toISOString()).toBe(
      '2010-05-01T06:00:00.000Z',
    );
  });
});

describe('карта без времени рождения', () => {
  it('без домов и асцендента, планеты по знакам', () => {
    const c = buildNatalChart({
      dateUtc: new Date('1995-01-08T09:00:00Z'),
      lat: 55.75,
      lon: 37.62,
      timeKnown: false,
    });
    expect(c.cusps).toBeNull();
    expect(c.asc).toBeNull();
    expect(c.houseSystem).toBeNull();
    expect(c.points.map((p) => p.id)).toEqual([...NATAL_POINT_IDS]);
    expect(c.points.every((p) => p.house === null)).toBe(true);
  });
});

describe('аспекты', () => {
  const pt = (id: NatalPoint['id'], lon: number): NatalPoint => ({
    id,
    lon,
    sign: 'aries',
    degreeInSign: 0,
    house: null,
    retrograde: false,
  });
  it('трин в орбе, у Солнца орб шире, узел без аспектов', () => {
    const a = natalAspects([pt('sun', 0), pt('mars', 128), pt('venus', 200), pt('node', 0)]);
    expect(a).toEqual([{ a: 'sun', b: 'mars', kind: 'trine', orb: 8 }]);
  });
});

describe('formatDegree', () => {
  it('градусы и минуты', () => {
    expect(formatDegree(14.0833)).toBe('14°05′');
    expect(formatDegree(29.9999)).toBe('30°00′');
  });
});
