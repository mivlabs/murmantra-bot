import { POINT_IDS, type Matrix, type PointId } from './calc';
import { reduceSum, type ArcanaNumber } from './reduce';

export interface CompatKeyPoints {
  /** Центр пары. */
  center: ArcanaNumber;
  /** Линия отношений. */
  relations: ArcanaNumber;
  /** Кармическая задача пары: D пары (docs/matrix-method.md, раздел 4). */
  karmicTask: ArcanaNumber;
}

export interface CompatMatrix {
  points: Matrix;
  key: CompatKeyPoints;
}

/** Матрица пары: каждая точка = reduce(точка1 + точка2). Симметрична по аргументам. */
export function calcCompat(a: Matrix, b: Matrix): CompatMatrix {
  const points = Object.fromEntries(
    POINT_IDS.map((id: PointId) => [id, reduceSum(a[id], b[id])]),
  ) as Matrix;
  return {
    points,
    key: { center: points.E, relations: points.relationsCenter, karmicTask: points.D },
  };
}
