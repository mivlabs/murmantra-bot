import type { Reading, StreamChart, StreamError } from '@ezokot/contracts';
import { useReadingStream } from './sse';

export interface LiveReading {
  /** Готовый reading из `done` стрима или исходный. */
  reading: Reading | null;
  /** Текст стрима с разметкой (пока нет готового output). */
  text: string;
  /** Идёт генерация (ждём первые слова или пишем). */
  streaming: boolean;
  /** Генерация упала или стрим не смог подключиться. */
  failed: boolean;
  error: StreamError | null;
  /** Хорар: колесо из стрима (у готового reading оно в `input.wheel`). */
  chart: StreamChart | null;
}

/**
 * Reading «вживую»: готовый показываем как есть, без запросов к LLM; незаконченный подключаем
 * к стриму. Повторное подключение к тому же id: сначала передать null, потом снова reading.
 */
export function useLiveReading(base: Reading | null): LiveReading {
  const ready = base !== null && base.status === 'done' && base.output !== null;
  const needsStream = base !== null && !ready && base.status !== 'failed';
  const stream = useReadingStream(needsStream ? base.id : null);
  const reading = stream.reading ?? base;
  const failed = base?.status === 'failed' || stream.status === 'error';
  const streaming = needsStream && !failed && stream.status !== 'done';
  return {
    reading,
    text: stream.text,
    streaming,
    failed,
    error: stream.error,
    chart: stream.chart,
  };
}
