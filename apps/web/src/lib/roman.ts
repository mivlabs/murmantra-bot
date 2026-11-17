const NUMERALS: Array<[number, string]> = [
  [1000, 'M'],
  [900, 'CM'],
  [500, 'D'],
  [400, 'CD'],
  [100, 'C'],
  [90, 'XC'],
  [50, 'L'],
  [40, 'XL'],
  [10, 'X'],
  [9, 'IX'],
  [5, 'V'],
  [4, 'IV'],
  [1, 'I'],
];

/** Римская цифра аркана. Шут (0) остаётся «0», как в концепте. */
export function toRoman(n: number): string {
  if (!Number.isInteger(n) || n < 0) throw new Error(`Bad arcana number: ${n}`);
  if (n === 0) return '0';
  let rest = n;
  let out = '';
  for (const [value, sym] of NUMERALS) {
    while (rest >= value) {
      out += sym;
      rest -= value;
    }
  }
  return out;
}
