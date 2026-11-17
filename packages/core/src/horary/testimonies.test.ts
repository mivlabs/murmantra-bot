import { describe, expect, it } from 'vitest';
import type { PlanetId } from '../astro/zodiac';
import type { SyntheticBody } from './test-support/synthetic';
import { findSignificators } from './significators';
import { collectTestimonies, receptionDignities, type Testimony } from './testimonies';
import { chartWith } from './test-support/testkit';

function run(
  planets: Partial<Record<PlanetId, SyntheticBody>>,
  house = 7,
  asc?: number,
  cusps?: number[],
) {
  const chart = chartWith(planets, asc, cusps);
  return collectTestimonies(chart, findSignificators(chart, house));
}
const ids = (ts: Testimony[]) => ts.map((t) => t.id);
const get = (ts: Testimony[], id: string) => {
  const t = ts.find((x) => x.id === id);
  if (!t) throw new Error(`no testimony ${id} in ${ids(ts).join(', ')}`);
  return t;
};

// Венера (ты) 10° Льва, скорость 1.1; Марс (7 дом) 15° Стрельца, 0.5: трин через 5° (8.3 суток).
const TRINE = { venus: { lon: 130 }, mars: { lon: 255 } } as const;

describe('perfection between significators', () => {
  it('applying trine before sign change is a strong positive', () => {
    const { testimonies, facts } = run(TRINE);
    const t = get(testimonies, 'perfection');
    expect(t).toMatchObject({
      kind: 'positive',
      weight: 4,
      data: { aspect: 'trine', prohibitedBy: null },
    });
    expect(t.text_ru_short).toContain('Венера (ты) и Марс (предмет вопроса) сходятся трином');
    expect(facts.perfection).toMatchObject({
      kind: 'trine',
      via: 'rulers',
      between: ['venus', 'mars'],
    });
    expect(facts.perfection!.degrees).toBeCloseTo(5, 10);
  });

  it.each([
    ['conjunction', 135, 4],
    ['sextile', 195, 3],
    ['square', 225, 2],
    ['opposition', 315, 1],
  ] as const)('%s weighs %i', (aspect, marsLon, weight) => {
    const { testimonies } = run({ venus: { lon: 130 }, mars: { lon: marsLon } });
    expect(get(testimonies, 'perfection')).toMatchObject({ weight, data: { aspect } });
  });

  it('separating aspect: the moment has passed', () => {
    const { testimonies, facts } = run({ venus: { lon: 135 }, mars: { lon: 252 } });
    expect(get(testimonies, 'separating')).toMatchObject({
      kind: 'negative',
      data: { aspect: 'trine' },
    });
    expect(facts.perfection).toBeNull();
  });

  it('applying aspect that completes only after a sign change does not count', () => {
    const { testimonies } = run({ venus: { lon: 147 }, mars: { lon: 243 } });
    expect(get(testimonies, 'perfects_after_sign_change')).toMatchObject({
      kind: 'negative',
      data: { aspect: 'square' },
    });
  });

  it('no aspect at all', () => {
    const { testimonies } = run({ venus: { lon: 100 }, mars: { lon: 233 } });
    expect(get(testimonies, 'no_perfection').kind).toBe('negative');
  });
});

describe('prohibition', () => {
  it('a third planet perfecting with a significator first prohibits', () => {
    // Юпитер 12° Овна: Венера сделает с ним трин через ~2 суток, раньше трина с Марсом.
    const { testimonies, facts } = run({ ...TRINE, jupiter: { lon: 12 } });
    expect(facts.perfection!.prohibitedBy).toBe('jupiter');
    expect(get(testimonies, 'prohibition')).toMatchObject({
      kind: 'negative',
      weight: 4,
      data: { by: 'jupiter' },
    });
  });

  it('the Moon never prohibits (she is the co-significator of the querent)', () => {
    const { facts } = run({ ...TRINE, moon: { lon: 10 } });
    expect(facts.perfection!.prohibitedBy).toBeNull();
  });
});

describe('Moon as co-significator', () => {
  it('Moon applying to the quesited ruler is a positive of its own', () => {
    // Луна 20° Рака, Марс 23° Скорпиона: трин через 3°.
    const { testimonies, facts } = run({
      venus: { lon: 100 },
      mars: { lon: 233 },
      moon: { lon: 110 },
    });
    expect(get(testimonies, 'moon_perfection')).toMatchObject({
      kind: 'positive',
      weight: 3,
      data: { aspect: 'trine' },
    });
    expect(facts.moonPerfection).toMatchObject({
      via: 'moon',
      between: ['moon', 'mars'],
      prohibitedBy: null,
    });
  });

  it('prohibited Moon perfection turns neutral', () => {
    // Луна 20° Рака идёт к Марсу 23° Скорпиона, но раньше (через 1°) к Солнцу в 21° Рыб.
    const { testimonies, facts } = run({
      venus: { lon: 100 },
      mars: { lon: 233 },
      moon: { lon: 110 },
      sun: { lon: 351 },
    });
    expect(facts.moonPerfection!.prohibitedBy).toBe('sun');
    expect(get(testimonies, 'moon_perfection')).toMatchObject({ kind: 'neutral', weight: 1 });
  });
});

describe('translation and collection of light', () => {
  it('a faster planet separating from one and applying to the other translates light', () => {
    // Меркурий (1.6) 11° Рака отходит от Венеры 10° Рака и идёт к трину с Марсом 23° Скорпиона.
    const { testimonies, facts } = run({
      venus: { lon: 100 },
      mars: { lon: 233 },
      mercury: { lon: 101, speed: 1.6 },
    });
    expect(facts.translation).toBe('mercury');
    expect(get(testimonies, 'translation')).toMatchObject({
      kind: 'positive',
      data: { by: 'mercury', from: 'venus', to: 'mars', aspect: 'trine' },
    });
    expect(get(testimonies, 'translation').text_ru_short).toContain(
      'отходит от Венеры и идёт к Марсу',
    );
  });

  it('translation works in the other direction too', () => {
    // Меркурий 14° Стрельца отходит от соединения с Марсом 10° Стрельца и идёт к секстилю
    // с Венерой 16° Водолея (62° → 60° за 4 суток).
    const { facts, testimonies } = run({
      venus: { lon: 316 },
      mars: { lon: 250, speed: 0.5 },
      mercury: { lon: 254, speed: 1.6 },
    });
    expect(facts.translation).toBe('mercury');
    expect(get(testimonies, 'translation').data).toMatchObject({ from: 'mars', to: 'venus' });
  });

  it('a slower planet receiving both significators collects light', () => {
    // Венера 10° Рака и Марс 23° Скорпиона обе идут к трину с Сатурном 26° Рыб.
    const { testimonies, facts } = run({
      venus: { lon: 100 },
      mars: { lon: 233 },
      saturn: { lon: 356 },
    });
    expect(facts.collection).toBe('saturn');
    expect(get(testimonies, 'collection')).toMatchObject({
      kind: 'positive',
      data: { aspectA: 'trine', aspectB: 'trine' },
    });
  });
});

describe('receptions', () => {
  it('mutual reception by domicile', () => {
    // Венера в Овне (обитель Марса), Марс в Весах (обитель Венеры), оппозиция.
    const { testimonies, facts } = run({ venus: { lon: 10 }, mars: { lon: 195 } });
    expect(facts.mutualReception).toBe(true);
    expect(get(testimonies, 'mutual_reception')).toMatchObject({ kind: 'positive', weight: 3 });
  });

  it('quesited receives querent', () => {
    const { testimonies, facts } = run({ venus: { lon: 10 }, mars: { lon: 135 } });
    expect(facts.quesitedReceivesQuerent).toBe(true);
    expect(get(testimonies, 'reception:quesited_receives_querent').text_ru_short).toContain(
      'принимает Венеру (обитель)',
    );
    expect(ids(testimonies)).not.toContain('reception:querent_receives_quesited');
  });

  it('querent receives quesited', () => {
    const { testimonies, facts } = run({ venus: { lon: 130 }, mars: { lon: 195 } });
    expect(facts.quesitedReceivesQuerent).toBe(false);
    expect(get(testimonies, 'reception:querent_receives_quesited').weight).toBe(1);
  });

  it('only minor dignities make a weak reception', () => {
    // Марс 15° Стрельца в терме Венеры.
    const { testimonies } = run(TRINE);
    expect(get(testimonies, 'weak_reception').text_ru_short).toContain('терм');
  });

  it('receptionDignities lists every dignity of the host at that point', () => {
    // 15° Льва днём: обитель Солнца, триплицитет Солнца.
    expect(receptionDignities('sun', 135, true)).toEqual(['domicile', 'triplicity']);
    expect(receptionDignities('saturn', 195, true)).toEqual(['exaltation', 'triplicity', 'face']);
    expect(receptionDignities('jupiter', 135, false)).toEqual(['triplicity', 'face']);
  });
});

describe('condition of significators', () => {
  it('combustion, under the beams and cazimi', () => {
    // Солнце 29.9° Тельца.
    expect(get(run({ ...TRINE, mars: { lon: 55 } }).testimonies, 'combust:quesited').kind).toBe(
      'negative',
    );
    expect(
      get(run({ ...TRINE, mars: { lon: 47 } }).testimonies, 'under_beams:quesited').weight,
    ).toBe(1);
    expect(get(run({ ...TRINE, mars: { lon: 59.8 } }).testimonies, 'cazimi:quesited').kind).toBe(
      'positive',
    );
    expect(get(run({ ...TRINE, moon: { lon: 55 } }).testimonies, 'combust:co_querent').kind).toBe(
      'negative',
    );
  });

  it('the Sun as significator is never combust', () => {
    // ASC Лев: ты = Солнце.
    const { testimonies } = run({}, 7, 135);
    expect(
      ids(testimonies).some((id) => id.endsWith(':querent') && /combust|beams|cazimi/.test(id)),
    ).toBe(false);
  });

  it('retrograde and stationary significators', () => {
    expect(
      get(run({ ...TRINE, mars: { lon: 255, speed: -0.3 } }).testimonies, 'retrograde:quesited')
        .kind,
    ).toBe('negative');
    const st = run({ ...TRINE, mars: { lon: 255, speed: 0.01 } }).testimonies;
    expect(get(st, 'station:quesited').kind).toBe('neutral');
    expect(ids(st)).not.toContain('retrograde:quesited');
  });

  it('essential dignity and debility', () => {
    // Марс 15° Овна: обитель (+5).
    expect(get(run({ ...TRINE, mars: { lon: 15 } }).testimonies, 'dignity:quesited').kind).toBe(
      'positive',
    );
    // Венера 3° Скорпиона: изгнание и перегрин.
    const t = get(run({ ...TRINE, venus: { lon: 213 } }).testimonies, 'debility:querent');
    expect(t.text_ru_short).toContain('изгнание');
    // Луна 5° Тельца: экзальтация, ко-сигнификатор с меньшим весом.
    expect(get(run({ ...TRINE, moon: { lon: 35 } }).testimonies, 'dignity:co_querent').weight).toBe(
      1,
    );
  });

  it('angular strengthens, cadent weakens', () => {
    const { testimonies } = run(TRINE);
    expect(get(testimonies, 'angular:querent').data).toMatchObject({ house: 10 });
    expect(get(testimonies, 'cadent:quesited').data).toMatchObject({ house: 3 });
  });
});

describe('next aspect of the Moon', () => {
  it.each([
    ['positive', 'jupiter', 160],
    ['negative', 'mars', 130],
    ['neutral', 'mercury', 158],
  ] as const)('%s when the Moon goes to %s', (kind, to, lon) => {
    const { testimonies } = run({ ...TRINE, moon: { lon: 35 }, [to]: { lon } });
    expect(get(testimonies, 'moon_next')).toMatchObject({ kind, data: { to } });
  });

  it('absent when the Moon is void', () => {
    expect(ids(run(TRINE).testimonies)).not.toContain('moon_next');
  });
});

describe('explanatory testimonies', () => {
  it('significators summary goes first, testimonies sorted by weight', () => {
    const { testimonies } = run(TRINE);
    expect(testimonies[0]).toMatchObject({ id: 'significators', kind: 'neutral', weight: 0 });
    expect(testimonies[0]!.text_ru_short).toContain('Ты: Венера (управитель асцендента в Весах)');
    expect(testimonies[1]!.id).toBe('house7_other_person');
    const weights = testimonies.slice(2).map((t) => t.weight);
    expect(weights).toEqual([...weights].sort((a, b) => b - a));
  });

  it('shared ruler is explained for 1st-house and other houses', () => {
    expect(get(run({}, 1).testimonies, 'shared_ruler').text_ru_short).toContain(
      'Вопрос про тебя саму',
    );
    const t = run({}, 8, 15).testimonies;
    expect(get(t, 'shared_ruler').text_ru_short).toContain('один управитель, Марс');
    expect(ids(t)).not.toContain('house7_other_person');
    const cusps = [100, 115, 140, 170, 200, 250, 280, 295, 320, 350, 20, 70];
    expect(get(run({}, 2, 100, cusps).testimonies, 'shared_ruler').text_ru_short).toContain(
      'других сигнификаторов нет',
    );
  });
});
