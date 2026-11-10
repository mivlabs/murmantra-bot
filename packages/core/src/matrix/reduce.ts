/** Номер аркана матрицы: 1..22 (22 = Шут). */
export type ArcanaNumber = number;

/**
 * Сведение по методу Ладини: если n > 22, берём сумму цифр и повторяем, пока не станет ≤ 22.
 * Значения 1..22 остаются как есть (22 не сводится).
 */
export function reduce(n: number): ArcanaNumber {
  if (!Number.isInteger(n) || n < 1) {
    throw new RangeError(`reduce expects a positive integer, got ${n}`);
  }
  let value = n;
  while (value > 22) {
    let sum = 0;
    for (let rest = value; rest > 0; rest = Math.floor(rest / 10)) sum += rest % 10;
    value = sum;
  }
  return value;
}

/** Сведение суммы нескольких точек. */
export function reduceSum(...values: number[]): ArcanaNumber {
  return reduce(values.reduce((acc, v) => acc + v, 0));
}
