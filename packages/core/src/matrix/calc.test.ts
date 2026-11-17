import { describe, expect, it } from 'vitest';
import { calcMatrix, POINT_IDS, type BirthDate, type Matrix } from './calc';

// Эталоны посчитаны вручную по docs/matrix-method.md.
// Первые две даты совпадают с примерами из внешних источников.
const REFERENCE: ReadonlyArray<{ name: string; date: BirthDate; expected: Matrix }> = [
  {
    name: '27.09.1981 (пример из источника)',
    date: { y: 1981, m: 9, d: 27 },
    expected: {
      A: 9, B: 9, C: 19, D: 10, E: 11, F: 18, G: 10, H: 11, I: 19,
      sky: 19, earth: 10, male: 11, female: 11,
      purposePersonal: 11, purposeSocial: 22, purposeSpiritual: 6, purposePlanetary: 10,
      talent1: 20, talent2: 11, parent1: 20, parent2: 11, tail1: 21, tail2: 4,
      materialKarma: 3, wealthCross: 6, relationsCenter: 9, moneyCenter: 9,
    },
  },
  {
    name: '19.08.1883 (Коко Шанель, пример из источника)',
    date: { y: 1883, m: 8, d: 19 },
    expected: {
      A: 19, B: 8, C: 20, D: 11, E: 13, F: 9, G: 10, H: 4, I: 3,
      sky: 19, earth: 12, male: 13, female: 13,
      purposePersonal: 4, purposeSocial: 8, purposeSpiritual: 12, purposePlanetary: 20,
      talent1: 21, talent2: 11, parent1: 5, parent2: 6, tail1: 6, tail2: 17,
      materialKarma: 6, wealthCross: 12, relationsCenter: 18, moneyCenter: 18,
    },
  },
  {
    name: '29.02.2000 (високосный)',
    date: { y: 2000, m: 2, d: 29 },
    expected: {
      A: 11, B: 2, C: 2, D: 15, E: 3, F: 13, G: 4, H: 17, I: 8,
      sky: 17, earth: 13, male: 3, female: 12,
      purposePersonal: 3, purposeSocial: 15, purposeSpiritual: 18, purposePlanetary: 6,
      talent1: 5, talent2: 7, parent1: 14, parent2: 7, tail1: 18, tail2: 6,
      materialKarma: 5, wealthCross: 5, relationsCenter: 10, moneyCenter: 5,
    },
  },
  {
    name: '31.12.1999 (день > 22, год с большой суммой)',
    date: { y: 1999, m: 12, d: 31 },
    expected: {
      A: 4, B: 12, C: 10, D: 8, E: 7, F: 16, G: 22, H: 18, I: 12,
      sky: 20, earth: 14, male: 7, female: 7,
      purposePersonal: 7, purposeSocial: 14, purposeSpiritual: 21, purposePlanetary: 8,
      talent1: 19, talent2: 4, parent1: 11, parent2: 15, tail1: 15, tail2: 5,
      materialKarma: 17, wealthCross: 5, relationsCenter: 22, moneyCenter: 20,
    },
  },
  {
    name: '22.02.2022 (день = 22 не сводится)',
    date: { y: 2022, m: 2, d: 22 },
    expected: {
      A: 22, B: 2, C: 6, D: 3, E: 6, F: 6, G: 8, H: 9, I: 7,
      sky: 5, earth: 10, male: 15, female: 15,
      purposePersonal: 15, purposeSocial: 3, purposeSpiritual: 18, purposePlanetary: 21,
      talent1: 8, talent2: 10, parent1: 10, parent2: 5, tail1: 9, tail2: 12,
      materialKarma: 12, wealthCross: 21, relationsCenter: 6, moneyCenter: 3,
    },
  },
];

describe('calcMatrix', () => {
  it.each(REFERENCE)('эталон: $name', ({ date, expected }) => {
    expect(calcMatrix(date)).toEqual(expected);
  });

  it('возвращает все точки из POINT_IDS и только их', () => {
    const matrix = calcMatrix({ y: 1990, m: 5, d: 17 });
    expect(Object.keys(matrix).sort()).toEqual([...POINT_IDS].sort());
  });

  it('все точки в диапазоне 1..22 на 20 лет подряд', () => {
    for (let y = 1980; y < 2000; y++) {
      for (let m = 1; m <= 12; m++) {
        const lastDay = new Date(y, m, 0).getDate();
        for (const d of [1, 15, 22, 28, lastDay]) {
          for (const v of Object.values(calcMatrix({ y, m, d }))) {
            expect(v).toBeGreaterThanOrEqual(1);
            expect(v).toBeLessThanOrEqual(22);
          }
        }
      }
    }
    // ~1.7 с в одиночку; под параллельным `pnpm -r test` на 4 ядрах не укладывался в 5 с.
  }, 30_000);

  it.each([
    { y: 2001, m: 2, d: 29 },
    { y: 2000, m: 2, d: 30 },
    { y: 2000, m: 4, d: 31 },
    { y: 999, m: 1, d: 1 },
    { y: 2000, m: 13, d: 1 },
    { y: 2000, m: 1, d: 0 },
  ])('отклоняет невалидную дату %o', (bad) => {
    expect(() => calcMatrix(bad)).toThrow();
  });
});
