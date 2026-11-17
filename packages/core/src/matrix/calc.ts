import { z } from 'zod';
import { reduce, reduceSum, type ArcanaNumber } from './reduce';

export const birthDateSchema = z
  .object({
    y: z.number().int().min(1000).max(2999),
    m: z.number().int().min(1).max(12),
    d: z.number().int().min(1).max(31),
  })
  .refine(({ y, m, d }) => {
    const date = new Date(Date.UTC(y, m - 1, d));
    return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
  }, 'Несуществующая дата');

export type BirthDate = z.infer<typeof birthDateSchema>;

/** id всех точек матрицы, формулы в docs/matrix-method.md. */
export const POINT_IDS = [
  'A', 'B', 'C', 'D', 'E',
  'F', 'G', 'H', 'I',
  'sky', 'earth', 'male', 'female',
  'purposePersonal', 'purposeSocial', 'purposeSpiritual', 'purposePlanetary',
  'talent1', 'talent2', 'parent1', 'parent2', 'tail1', 'tail2', 'materialKarma',
  'wealthCross', 'relationsCenter', 'moneyCenter',
] as const;

export type PointId = (typeof POINT_IDS)[number];
export type Matrix = Readonly<Record<PointId, ArcanaNumber>>;

/** Считает матрицу судьбы по дате рождения. Чистая функция. */
export function calcMatrix(input: BirthDate): Matrix {
  const { y, m, d } = birthDateSchema.parse(input);
  const digitSum = (n: number) => String(n).split('').reduce((s, c) => s + Number(c), 0);

  const A = reduce(d);
  const B = reduce(m);
  const C = reduce(digitSum(y));
  const D = reduceSum(A, B, C);
  const E = reduceSum(A, B, C, D);

  const F = reduceSum(A, B);
  const G = reduceSum(B, C);
  const H = reduceSum(C, D);
  const I = reduceSum(D, A);

  const sky = reduceSum(B, D);
  const earth = reduceSum(A, C);
  const male = reduceSum(F, H);
  const female = reduceSum(G, I);
  const purposePersonal = reduceSum(sky, earth);
  const purposeSocial = reduceSum(male, female);
  const purposeSpiritual = reduceSum(purposePersonal, purposeSocial);
  const purposePlanetary = reduceSum(purposeSocial, purposeSpiritual);

  const talent1 = reduceSum(B, E);
  const parent1 = reduceSum(A, E);
  const tail1 = reduceSum(D, E);
  const materialKarma = reduceSum(C, E);
  const wealthCross = reduceSum(tail1, materialKarma);

  return {
    A, B, C, D, E, F, G, H, I,
    sky, earth, male, female,
    purposePersonal, purposeSocial, purposeSpiritual, purposePlanetary,
    talent1, talent2: reduceSum(talent1, B),
    parent1, parent2: reduceSum(parent1, A),
    tail1, tail2: reduceSum(tail1, D),
    materialKarma,
    wealthCross,
    relationsCenter: reduceSum(wealthCross, materialKarma),
    moneyCenter: reduceSum(tail1, wealthCross),
  };
}
