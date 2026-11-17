import { z } from 'zod';
import raw from './arcana.ru.json';

const text = z.string().trim().min(1);

export const matrixArcanaSchema = z.object({
  /** Номер аркана матрицы 1..22 (22 = Шут). Нумерация Ладини: 8 = Справедливость, 11 = Сила. */
  number: z.number().int().min(1).max(22),
  /** id карты в колоде таро (для арта). */
  card_id: z.string().regex(/^major-\d{2}-[a-z-]+$/),
  name_ru: text,
  keywords_plus: z.array(text).min(3).max(5),
  keywords_minus: z.array(text).min(3).max(5),
  description: text,
});

export type MatrixArcana = z.infer<typeof matrixArcanaSchema>;

export const matrixArcanaListSchema = z.array(matrixArcanaSchema).length(22);

export const MATRIX_ARCANA: readonly MatrixArcana[] = matrixArcanaListSchema.parse(raw);

const BY_NUMBER: ReadonlyMap<number, MatrixArcana> = new Map(MATRIX_ARCANA.map((a) => [a.number, a]));

export function getMatrixArcana(n: number): MatrixArcana {
  const arcana = BY_NUMBER.get(n);
  if (!arcana) throw new RangeError(`Unknown matrix arcana number: ${n}`);
  return arcana;
}
