import { GrammyError, HttpError } from 'grammy';

/**
 * Поля ошибки бота для лога. Без `payload` (там текст сообщения и chat_id) и без вложенной
 * ошибки HttpError (в ней может быть URL запроса с токеном). Сообщение HttpError grammY
 * собирает без токена, пока `sensitiveLogs` выключен (у нас по умолчанию).
 */
export function describeBotError(err: unknown): Record<string, unknown> {
  if (err instanceof GrammyError) {
    return {
      err: err.name,
      method: err.method,
      errorCode: err.error_code,
      description: err.description,
    };
  }
  if (err instanceof HttpError) return { err: err.name, message: err.message };
  return { err: err instanceof Error ? err.name : 'unknown' };
}
