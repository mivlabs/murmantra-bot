/**
 * Ретрай сетевых сбоев при подключении к удалённой тестовой БД (Railway): в полном прогоне
 * первый запрос иногда падает на ECONNRESET. Повторяем только сетевые ошибки соединения;
 * ошибки SQL (у них есть SQLSTATE, например 42P01) пробрасываются сразу.
 */

/** Коды Node (`err.code`) и postgres.js, означающие обрыв или отказ соединения. */
const TRANSIENT_CODES = new Set([
  'ECONNRESET',
  'ECONNREFUSED',
  'ETIMEDOUT',
  'EPIPE',
  'EAI_AGAIN',
  'ENOTFOUND',
  'CONNECT_TIMEOUT',
  'CONNECTION_CLOSED',
  'CONNECTION_ENDED',
  'CONNECTION_DESTROYED',
  // SQLSTATE: сервер закрыл соединение (рестарт, admin shutdown) или не принимает подключения
  '57P01',
  '57P02',
  '57P03',
  '08000',
  '08001',
  '08003',
  '08004',
  '08006',
]);

function codeOf(err: unknown): string | undefined {
  if (typeof err !== 'object' || err === null) return undefined;
  const code = (err as { code?: unknown }).code;
  return typeof code === 'string' ? code : undefined;
}

/** Сетевой ли это сбой. Смотрит и на `cause`: Drizzle оборачивает ошибку драйвера. */
export function isTransientDbError(err: unknown, depth = 0): boolean {
  if (depth > 5 || typeof err !== 'object' || err === null) return false;
  const code = codeOf(err);
  if (code && TRANSIENT_CODES.has(code)) return true;
  return isTransientDbError((err as { cause?: unknown }).cause, depth + 1);
}

export interface RetryOptions {
  attempts?: number;
  baseDelayMs?: number;
  onRetry?: (err: unknown, attempt: number) => void;
  sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Выполняет fn, повторяя при сетевых сбоях с экспоненциальной паузой (по умолчанию 3 попытки). */
export async function withDbRetry<T>(fn: () => Promise<T>, opts: RetryOptions = {}): Promise<T> {
  const attempts = opts.attempts ?? 3;
  const base = opts.baseDelayMs ?? 500;
  const sleep = opts.sleep ?? defaultSleep;
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (attempt >= attempts || !isTransientDbError(err)) throw err;
      opts.onRetry?.(err, attempt);
      await sleep(base * 2 ** (attempt - 1));
    }
  }
}
