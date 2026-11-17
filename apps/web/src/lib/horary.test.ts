import type { StreamChart } from '@ezokot/contracts';
import { describe, expect, it } from 'vitest';
import {
  angularDistance,
  aspectLines,
  houseMidpoint,
  momentLabel,
  polar,
  screenAngle,
  spreadAngles,
  testimoniesFromInput,
  timingOf,
  verdictLabelOf,
  wheelFromInput,
} from './horary';

const MIN = 19;

function minNeighbourGap(out: number[]): number {
  const s = [...out].sort((a, b) => a - b);
  let m = 360;
  for (let i = 0; i < s.length; i++) {
    const next = i + 1 < s.length ? s[i + 1]! : s[0]! + 360;
    m = Math.min(m, next - s[i]!);
  }
  return m;
}

describe('spreadAngles', () => {
  it('далёкие углы не трогает', () => {
    expect(spreadAngles([10, 100, 200], MIN)).toEqual([10, 100, 200]);
  });

  it('соединение трёх планет разводит симметрично вокруг центра', () => {
    const out = spreadAngles([100, 101, 102], MIN);
    expect(out[0]).toBeCloseTo(101 - MIN);
    expect(out[1]).toBeCloseTo(101);
    expect(out[2]).toBeCloseTo(101 + MIN);
  });

  it('стеллиум через 0° и все семь планет в 40°: соседи не ближе minGap, порядок сохранён', () => {
    const cases = [
      [355, 358, 2, 5, 120, 240, 300],
      [10, 12, 15, 20, 25, 30, 50],
      [0, 0, 0, 0, 0, 0, 0],
      [350, 351, 352, 9, 10, 11, 180],
    ];
    for (const angles of cases) {
      const out = spreadAngles(angles, MIN);
      expect(minNeighbourGap(out)).toBeGreaterThanOrEqual(MIN - 1e-6);
      for (const a of out) expect(a).toBeGreaterThanOrEqual(0);
      for (const a of out) expect(a).toBeLessThan(360);
      // никто не уехал дальше половины дуги группы
      angles.forEach((a, i) => expect(angularDistance(a, out[i]!)).toBeLessThan(MIN * 4));
    }
  });

  it('места не хватает: равномерно', () => {
    const out = spreadAngles([0, 1, 2, 3], 100);
    expect(minNeighbourGap(out)).toBeCloseTo(90);
  });
});

describe('геометрия', () => {
  it('ASC слева, MC сверху при MC = ASC + 90 (против часовой)', () => {
    expect(screenAngle(200, 200)).toBe(180);
    expect(polar(screenAngle(200, 200), 100)).toEqual({ x: -100, y: 0 });
    const mc = polar(screenAngle(110, 200), 100);
    expect(mc.x).toBeCloseTo(0);
    expect(mc.y).toBeCloseTo(-100);
  });

  it('середина дома через 0°', () => {
    const cusps = [350, 20, 50, 80, 110, 140, 170, 200, 230, 260, 290, 320];
    expect(houseMidpoint(cusps, 1)).toBe(5);
    expect(houseMidpoint(cusps, 12)).toBe(335);
  });
});

const chart: StreamChart = {
  moment_utc: '2026-10-29T14:26:00Z',
  city: { id: 1, name_ru: 'Москва' },
  asc: 200,
  mc: 110,
  cusps: [200, 230, 260, 290, 320, 350, 20, 50, 80, 110, 140, 170],
  planets: [
    { id: 'venus', lon: 205, sign: 'libra', degree_in_sign: 25, house: 1, retrograde: false },
    { id: 'mars', lon: 25, sign: 'aries', degree_in_sign: 25, house: 7, retrograde: false },
    { id: 'moon', lon: 140, sign: 'leo', degree_in_sign: 20, house: 11, retrograde: false },
  ],
  aspects: [
    { a: 'venus', b: 'mars', kind: 'opposition', orb: 2, applying: true },
    { a: 'moon', b: 'mars', kind: 'trine', orb: 3, applying: true },
    { a: 'moon', b: 'venus', kind: 'sextile', orb: 5, applying: false },
    { a: 'sun', b: 'jupiter', kind: 'trine', orb: 1, applying: true },
  ],
  significators: { querent: 'venus', quesited: 'mars', quesited_house: 7 },
  verdict: 'yes',
  radical: true,
};

describe('данные хорара', () => {
  it('аспекты: только сходящиеся с сигнификаторами, главный последним', () => {
    expect(aspectLines(chart)).toEqual([
      { a: 'moon', b: 'mars', kind: 'trine', main: false },
      { a: 'venus', b: 'mars', kind: 'opposition', main: true },
    ]);
  });

  it('колесо из input.wheel, мусор → null', () => {
    expect(wheelFromInput({ wheel: chart })).toEqual(chart);
    expect(wheelFromInput({ wheel: { asc: 1 } })).toBeNull();
    expect(wheelFromInput(null)).toBeNull();
  });

  it('свидетельства: позиция, справочные, глиф планеты', () => {
    const t = testimoniesFromInput({
      judgement: {
        testimonies: [
          {
            id: 'significators',
            kind: 'neutral',
            weight: 0,
            text_ru_short: 'Ты: Венера',
            data: {},
          },
          {
            id: 'perfection',
            kind: 'positive',
            weight: 4,
            text_ru_short: 'Сходятся',
            data: { pair: 'venus-mars' },
          },
          {
            id: 'combust',
            kind: 'negative',
            weight: 2,
            text_ru_short: 'Сожжение',
            data: { planet: 'moon' },
          },
          { id: 'broken', kind: 'positive', weight: 1, text_ru_short: '' },
        ],
      },
    });
    expect(t).toEqual([
      { id: 'significators', stance: 'neutral', reference: true, text: 'Ты: Венера', glyph: null },
      { id: 'perfection', stance: 'positive', reference: false, text: 'Сходятся', glyph: '♀' },
      { id: 'combust', stance: 'negative', reference: false, text: 'Сожжение', glyph: '☽' },
    ]);
  });

  it('срок и вердикт: из output, иначе из суждения и колеса', () => {
    const timing = { unit: 'weeks', low: 3, high: 4, text_ru: 'ориентировочно 3–4 недели' };
    const r = { input: { judgement: { verdict: 'yes', timing } }, output: null };
    expect(timingOf(r)).toEqual(timing);
    expect(verdictLabelOf(r, null)).toBe('Скорее да');
    expect(verdictLabelOf({ input: {}, output: null }, { ...chart, verdict: 'unclear' })).toBe(
      'Пока рано',
    );
    expect(
      verdictLabelOf(
        {
          input: {},
          output: {
            title: 'x',
            paragraphs: [],
            advice: '',
            quote: '',
            verdict_label: 'Скорее нет',
          },
        },
        chart,
      ),
    ).toBe('Скорее нет');
  });

  it('момент вопроса в таймзоне пользователя', () => {
    expect(momentLabel('2026-10-29T14:26:00Z', 'Europe/Moscow')).toBe('29 окт, 17:26');
  });
});
