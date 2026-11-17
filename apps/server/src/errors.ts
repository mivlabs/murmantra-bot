import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { AppEnv } from './types';

/** Коды ошибок API, раздел 4 docs/architecture.md. */
export type ErrorCode =
  | 'unauthorized'
  | 'not_onboarded'
  | 'payment_required'
  | 'limit_reached'
  | 'safety_refused'
  | 'not_found'
  | 'conflict'
  | 'validation_error'
  | 'internal'
  | 'unavailable'
  | 'city_required';

export class AppError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
    public readonly status: ContentfulStatusCode,
    /** Доп. поля ответа рядом с `error` (например, `sku` при 402, `refusal` при 422). */
    public readonly extra?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export function errorBody(code: string, message: string) {
  return { error: { code, message } };
}

export function onError(err: Error, c: Context<AppEnv>) {
  if (err instanceof AppError) {
    return c.json({ ...err.extra, ...errorBody(err.code, err.message) }, err.status);
  }
  // Логируем только ошибку и id запроса, без тела и заголовков (персданные).
  c.var.log.error({ err }, 'unhandled error');
  return c.json(errorBody('internal', 'Что-то пошло не так, попробуй ещё раз'), 500);
}

export function onNotFound(c: Context<AppEnv>) {
  return c.json(errorBody('not_found', 'Такого здесь нет'), 404);
}
