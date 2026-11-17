import type { z } from 'zod';
import { AppError } from '../errors';

/** Тело запроса по zod-схеме из packages/contracts; ошибка → 400 validation_error. */
export async function parseBody<T extends z.ZodType>(req: Request, schema: T): Promise<z.infer<T>> {
  const body: unknown = await req.json().catch(() => undefined);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new AppError(
      'validation_error',
      parsed.error.issues[0]?.message ?? 'Неверные данные',
      400,
    );
  }
  return parsed.data;
}
