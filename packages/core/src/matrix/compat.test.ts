import { describe, expect, it } from 'vitest';
import { calcMatrix, POINT_IDS } from './calc';
import { calcCompat, compatFromPoints } from './compat';
import { reduce } from './reduce';

const a = calcMatrix({ y: 1981, m: 9, d: 27 });
const b = calcMatrix({ y: 2000, m: 2, d: 29 });

describe('calcCompat', () => {
  it('каждая точка = reduce(точка1 + точка2)', () => {
    const { points } = calcCompat(a, b);
    for (const id of POINT_IDS) expect(points[id]).toBe(reduce(a[id] + b[id]));
  });

  it('симметрична: compat(a, b) равно compat(b, a)', () => {
    expect(calcCompat(a, b)).toEqual(calcCompat(b, a));
  });

  it('симметрична на множестве дат', () => {
    const dates = [
      { y: 1975, m: 1, d: 31 },
      { y: 1999, m: 12, d: 22 },
      { y: 2004, m: 2, d: 29 },
      { y: 1988, m: 7, d: 7 },
    ].map(calcMatrix);
    for (const x of dates)
      for (const y of dates) expect(calcCompat(x, y)).toEqual(calcCompat(y, x));
  });

  it('ключевые точки пары', () => {
    const { key, points } = calcCompat(a, b);
    // E: 11 + 3 = 14; relationsCenter: 9 + 10 = 19; D: 10 + 15 = 25 → 7
    expect(key).toEqual({ center: 14, relations: 19, karmicTask: 7 });
    expect(key.center).toBe(points.E);
    expect(key.karmicTask).toBe(points.D);
  });

  it('compatFromPoints восстанавливает пару из сохранённых точек', () => {
    const c = calcCompat(a, b);
    expect(compatFromPoints(c.points)).toEqual(c);
  });
});
