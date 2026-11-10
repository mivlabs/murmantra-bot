import type { Reading } from '@ezokot/contracts';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../../api/client';
import { useReadingStream, type ReadingStreamStatus } from '../../api/sse';
import { newIdempotencyKey } from '../../lib/idempotency';
import { resolvePortrait, toPortraitError, type PortraitError } from './flow';

export type PortraitPhase =
  /** Ищем или создаём reading. */
  | 'resolving'
  /** Ждём первых слов: матрицу уже знаем или ещё нет. */
  | 'waiting'
  | 'streaming'
  | 'done'
  | 'error';

export interface PortraitState {
  phase: PortraitPhase;
  reading: Reading | null;
  /** `input` reading (`{matrix}`): из ответа POST/GET или первого события стрима. */
  input: Record<string, unknown> | null;
  /** Текст стрима (сырой, с разметкой). */
  text: string;
  error: PortraitError | null;
  retry: () => void;
}

/**
 * Портрет: найти или создать reading, затем либо сразу готовый текст, либо стрим. Готовый
 * reading стрим не открывает: повторный вход рисует сохранённый текст без запросов к LLM.
 */
export function usePortrait(fresh: boolean): PortraitState {
  const [attempt, setAttempt] = useState(0);
  const [resolved, setResolved] = useState<Reading | null>(null);
  const [resolveError, setResolveError] = useState<PortraitError | null>(null);
  // Один ключ на попытку: StrictMode и повторный эффект не создадут второй reading.
  const key = useMemo(() => newIdempotencyKey(), [attempt]);

  useEffect(() => {
    const ctrl = new AbortController();
    setResolved(null);
    setResolveError(null);
    resolvePortrait(api, {
      fresh: fresh && attempt === 0,
      idempotencyKey: key,
      signal: ctrl.signal,
    })
      .then((r) => {
        if (!ctrl.signal.aborted) setResolved(r);
      })
      .catch((err: unknown) => {
        if (!ctrl.signal.aborted) setResolveError(toPortraitError(err));
      });
    return () => ctrl.abort();
  }, [fresh, attempt, key]);

  const needsStream = resolved !== null && !(resolved.status === 'done' && resolved.output);
  // Повтор сначала сбрасывает resolved в null: id уходит в null и стрим переподключается.
  const stream = useReadingStream(needsStream ? resolved.id : null);

  const retry = useCallback(() => setAttempt((a) => a + 1), []);

  const reading = stream.reading ?? (resolved?.status === 'done' ? resolved : null);
  const input = stream.input ?? resolved?.input ?? null;

  let phase: PortraitPhase;
  let error: PortraitError | null = resolveError;
  if (resolveError) phase = 'error';
  else if (!resolved) phase = 'resolving';
  else if (reading?.output) phase = 'done';
  else if (stream.status === 'error') {
    phase = 'error';
    error = toPortraitError(stream.error);
  } else phase = streamPhase(stream.status, stream.text);

  return { phase, reading, input, text: stream.text, error, retry };
}

function streamPhase(status: ReadingStreamStatus, text: string): PortraitPhase {
  if (status === 'done') return 'done';
  return text.trim() ? 'streaming' : 'waiting';
}
