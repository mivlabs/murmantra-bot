import { describe, expect, it } from 'vitest';
import { buildReadingRequest } from '../products';
import { SAMPLES } from '../samples';
import { describeNatal } from './natal_full';

const chart = SAMPLES.natal_full.chart;

describe('natal_full: вход промпта', () => {
  it('позиции по-русски, с домами и углами; ни даты, ни города рождения', () => {
    const req = buildReadingRequest('natal_full', SAMPLES.natal_full);
    expect(req.user).toContain('Время рождения известно, дома по системе Плацидус.');
    expect(req.user).toMatch(/Асцендент: [А-Яа-я]+ \d+°\d\d′/);
    expect(req.user).toMatch(/Солнце: Телец \d+°\d\d′, \d+ дом/);
    expect(req.user).not.toContain('1990');
    expect(req.user).not.toContain('Москва');
    expect(req.user).not.toContain(chart.moment_utc);
  });

  it('аспекты от самого точного к широкому', () => {
    const orbs = describeNatal(chart)
      .split('\n')
      .filter((l) => l.startsWith('- '))
      .map((l) => {
        const m = /орбис (\d+)°(\d\d)′/.exec(l);
        return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
      });
    expect(orbs.length).toBeGreaterThan(2);
    expect([...orbs].sort((a, b) => a - b)).toEqual(orbs);
  });

  it('без времени: так и сказано, домов и Асцендента нет', () => {
    const noTime = {
      ...chart,
      time_known: false,
      house_system: null,
      asc: null,
      mc: null,
      cusps: null,
      points: chart.points.map((p) => ({ ...p, house: null })),
    };
    const text = describeNatal(noTime);
    expect(text).toContain('Время рождения неизвестно');
    expect(text).not.toContain('Асцендент:');
    expect(text).not.toMatch(/\d+ дом/);
  });

  it('у узла нет пометки ретроградности', () => {
    const text = describeNatal({
      ...chart,
      points: chart.points.map((p) => (p.id === 'node' ? { ...p, retrograde: true } : p)),
    });
    expect(text).toMatch(/Северный узел: [^\n]*\d+ дом\n/);
  });
});
