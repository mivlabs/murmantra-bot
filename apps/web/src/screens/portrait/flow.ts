import { ReadingText, type Reading } from '@ezokot/contracts';
import { ApiRequestError, type ApiClient } from '../../api/client';

export interface ResolveOptions {
  /** Сразу после онбординга: портрета ещё нет, создаём без `GET /readings`. */
  fresh: boolean;
  /** Ключ идемпотентности на это намерение (один на попытку). */
  idempotencyKey: string;
  signal?: AbortSignal;
}

/**
 * Находит или создаёт бесплатный портрет. Портрет у пользователя один (уникальный индекс на
 * сервере), поэтому повторный вход и перезагрузка посреди стрима не создают новую генерацию:
 * `GET /readings?kind=matrix_portrait` отдаёт тот же reading, и экран подключается к его стриму.
 * Упавший портрет `POST /readings` перезапускает (сервер сбрасывает его и генерирует заново).
 */
export async function resolvePortrait(
  client: Pick<ApiClient, 'listReadings' | 'createReading'>,
  opts: ResolveOptions,
): Promise<Reading> {
  if (!opts.fresh) {
    const page = await client.listReadings({ kind: 'matrix_portrait', limit: 1 }, opts.signal);
    const existing = page.items[0];
    if (existing && existing.status !== 'failed') return existing;
  }
  const res = await client.createReading({
    kind: 'matrix_portrait',
    idempotency_key: opts.idempotencyKey,
  });
  return res.reading;
}

export type PortraitErrorKind = 'network' | 'safety' | 'not_onboarded' | 'server';

export interface PortraitError {
  kind: PortraitErrorKind;
  message: string;
  /** Для `safety`: текст отказа от сервера. */
  refusal?: ReadingText;
}

/** Ошибка запроса или стрима → что показать. */
export function toPortraitError(err: unknown): PortraitError {
  if (err instanceof ApiRequestError) {
    if (err.code === 'network') return { kind: 'network', message: err.message };
    if (err.code === 'not_onboarded') return { kind: 'not_onboarded', message: err.message };
    if (err.code === 'safety_refused') {
      const r = ReadingText.safeParse(err.extra.refusal);
      return { kind: 'safety', message: err.message, ...(r.success ? { refusal: r.data } : {}) };
    }
    return { kind: 'server', message: err.message };
  }
  if (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    'message' in err &&
    typeof err.message === 'string'
  ) {
    // Событие `error` стрима: generation_failed, timeout, network (исчерпаны переподключения).
    return { kind: err.code === 'network' ? 'network' : 'server', message: err.message };
  }
  return { kind: 'server', message: 'Что-то пошло не так, попробуй ещё раз' };
}
