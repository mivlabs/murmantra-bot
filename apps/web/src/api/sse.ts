import {
  StreamChart,
  StreamDelta,
  StreamDone,
  StreamError,
  type Reading,
  type ReadingStreamEvent,
} from '@ezokot/contracts';
import { useEffect, useReducer } from 'react';
import { api, ApiRequestError, parseApiError, type ApiClient } from './client';

// ---------- разбор SSE ----------

export interface SseMessage {
  event: string;
  data: string;
}

/**
 * Потоковый парсер text/event-stream. Принимает куски текста как придут (границы произвольные),
 * отдаёт целые сообщения. Комментарии (`: ping`) пропускает, `data:` в несколько строк склеивает.
 */
export function createSseParser(onMessage: (msg: SseMessage) => void) {
  let buf = '';
  let event = '';
  let data: string[] = [];

  const dispatch = () => {
    if (data.length > 0) onMessage({ event: event || 'message', data: data.join('\n') });
    event = '';
    data = [];
  };

  const line = (l: string) => {
    if (l === '') return dispatch();
    if (l.startsWith(':')) return;
    const i = l.indexOf(':');
    const field = i < 0 ? l : l.slice(0, i);
    let value = i < 0 ? '' : l.slice(i + 1);
    if (value.startsWith(' ')) value = value.slice(1);
    if (field === 'event') event = value;
    else if (field === 'data') data.push(value);
  };

  return {
    push(chunk: string) {
      buf += chunk;
      let m: RegExpExecArray | null;
      const re = /\r\n|\r|\n/g;
      let start = 0;
      while ((m = re.exec(buf))) {
        // \r в самом конце куска может оказаться половинкой \r\n: ждём следующий кусок
        if (m[0] === '\r' && m.index === buf.length - 1) break;
        line(buf.slice(start, m.index));
        start = m.index + m[0].length;
      }
      buf = buf.slice(start);
    },
  };
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * SSE-сообщение → типизированное событие потока reading. Данные проверяются схемами контрактов
 * (`StreamDelta`, `StreamDone`, `StreamError`): незнакомые события, битый JSON и данные не по
 * схеме → null (событие пропускается).
 */
export function toStreamEvent(msg: SseMessage): ReadingStreamEvent | null {
  let data: unknown;
  try {
    data = JSON.parse(msg.data);
  } catch {
    return null;
  }
  switch (msg.event) {
    case 'cards':
    case 'input':
      return isRecord(data) ? { event: msg.event, data } : null;
    case 'chart': {
      const r = StreamChart.safeParse(data);
      return r.success ? { event: 'chart', data: r.data } : null;
    }
    case 'delta': {
      const r = StreamDelta.safeParse(data);
      return r.success ? { event: 'delta', data: r.data } : null;
    }
    case 'done': {
      const r = StreamDone.safeParse(data);
      return r.success ? { event: 'done', data: r.data } : null;
    }
    case 'error': {
      const r = StreamError.safeParse(data);
      return r.success ? { event: 'error', data: r.data } : null;
    }
    default:
      return null;
  }
}

// ---------- подключение с переподключением ----------

export interface StreamHandlers {
  /** Новое подключение: накопленный текст надо сбросить, сервер пришлёт его заново. */
  onConnect?: (attempt: number) => void;
  onEvent: (ev: ReadingStreamEvent) => void;
  /** Окончательная ошибка: HTTP-ошибка или исчерпаны попытки переподключения. */
  onFail: (err: ApiRequestError) => void;
}

export interface StreamOptions {
  client?: ApiClient;
  maxRetries?: number;
  /** Задержка перед попыткой `attempt` (1, 2, …). */
  backoffMs?: (attempt: number) => number;
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
}

const defaultBackoff = (attempt: number) => Math.min(1000 * 2 ** (attempt - 1), 8000);

/** Пауза, которую прерывает abort. Слушатель снимается и по таймауту, и после abort. */
export function abortableSleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const onAbort = () => {
      clearTimeout(t);
      resolve();
    };
    const t = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

/** 4xx (кроме 408 и 429) не лечится повтором. */
function isRetryable(status: number): boolean {
  return status >= 500 || status === 408 || status === 429;
}

/**
 * Читает `GET /readings/:id/stream` через fetch (EventSource не умеет заголовок Authorization).
 * Обрыв до `done`/`error` → переподключение с бэкоффом; счётчик попыток сбрасывается, когда
 * поток снова отдал данные. Возвращает функцию остановки.
 */
export function connectReadingStream(
  id: string,
  handlers: StreamHandlers,
  opts: StreamOptions = {},
): () => void {
  const client = opts.client ?? api;
  const maxRetries = opts.maxRetries ?? 5;
  const backoff = opts.backoffMs ?? defaultBackoff;
  const sleep = opts.sleep ?? abortableSleep;
  const ctrl = new AbortController();

  /** true: поток дошёл до финального события. */
  async function once(attempt: number): Promise<{ final: boolean; gotData: boolean }> {
    const res = await client.raw(`/readings/${encodeURIComponent(id)}/stream`, {
      headers: { Accept: 'text/event-stream' },
      signal: ctrl.signal,
    });
    if (!res.ok) {
      const body: unknown = await res.json().catch(() => undefined);
      const err = parseApiError(res.status, body);
      if (isRetryable(res.status)) throw err;
      handlers.onFail(err);
      return { final: true, gotData: false };
    }
    if (!res.body) throw new ApiRequestError(res.status, 'bad_response', 'Пустой поток');
    handlers.onConnect?.(attempt);

    let final = false;
    let gotData = false;
    const parser = createSseParser((msg) => {
      const ev = toStreamEvent(msg);
      if (!ev || final) return;
      gotData = true;
      if (ev.event === 'done' || ev.event === 'error') final = true;
      handlers.onEvent(ev);
    });
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    try {
      while (!final) {
        const { done, value } = await reader.read();
        if (done) break;
        parser.push(value);
      }
    } finally {
      if (final) await reader.cancel().catch(() => undefined);
    }
    return { final, gotData };
  }

  void (async () => {
    let failures = 0;
    let lastError: ApiRequestError | null = null;
    for (let attempt = 0; !ctrl.signal.aborted; attempt++) {
      try {
        const r = await once(attempt);
        if (r.final) return;
        if (r.gotData) failures = 0;
      } catch (err) {
        if (ctrl.signal.aborted) return;
        lastError = err instanceof ApiRequestError ? err : null;
      }
      failures++;
      if (failures > maxRetries) {
        handlers.onFail(
          lastError ?? new ApiRequestError(0, 'network', 'Связь прервалась, попробуй ещё раз'),
        );
        return;
      }
      await sleep(backoff(failures), ctrl.signal);
    }
  })();

  return () => ctrl.abort();
}

// ---------- хук ----------

export type ReadingStreamStatus = 'idle' | 'connecting' | 'streaming' | 'done' | 'error';

export interface ReadingStreamState {
  status: ReadingStreamStatus;
  /** Что посчитал сервер (карты или точки матрицы), приходит первым событием. */
  input: Record<string, unknown> | null;
  /** Хорар: колесо карты (событие `chart`). */
  chart: StreamChart | null;
  /** Текст, накопленный из дельт. */
  text: string;
  reading: Reading | null;
  error: StreamError | null;
  /** Номер подключения: 0 первое, дальше переподключения. */
  attempt: number;
}

export const initialStreamState: ReadingStreamState = {
  status: 'idle',
  input: null,
  chart: null,
  text: '',
  reading: null,
  error: null,
  attempt: 0,
};

export type StreamAction =
  | { type: 'start' }
  | { type: 'connect'; attempt: number }
  | { type: 'event'; ev: ReadingStreamEvent }
  | { type: 'fail'; error: StreamError };

export function streamReducer(s: ReadingStreamState, a: StreamAction): ReadingStreamState {
  switch (a.type) {
    case 'start':
      return { ...initialStreamState, status: 'connecting' };
    case 'connect':
      // Сервер повторит input и весь накопленный текст: начинаем текст заново.
      return { ...s, status: 'streaming', text: '', attempt: a.attempt };
    case 'fail':
      return { ...s, status: 'error', error: a.error };
    case 'event': {
      const { ev } = a;
      switch (ev.event) {
        case 'cards':
        case 'input':
          return { ...s, input: ev.data };
        case 'chart':
          return { ...s, chart: ev.data };
        case 'delta':
          return { ...s, text: s.text + ev.data.text };
        case 'done':
          return { ...s, status: 'done', reading: ev.data.reading };
        case 'error':
          return { ...s, status: 'error', error: ev.data };
      }
    }
  }
}

/** Стрим reading по id. `id = null` → ничего не делает (status `idle`). */
export function useReadingStream(id: string | null, opts?: StreamOptions): ReadingStreamState {
  const [state, dispatch] = useReducer(streamReducer, initialStreamState);
  useEffect(() => {
    if (!id) return;
    dispatch({ type: 'start' });
    return connectReadingStream(
      id,
      {
        onConnect: (attempt) => dispatch({ type: 'connect', attempt }),
        onEvent: (ev) => dispatch({ type: 'event', ev }),
        onFail: (err) =>
          dispatch({ type: 'fail', error: { code: err.code, message: err.message } }),
      },
      opts,
    );
    // opts не в зависимостях: переподключаемся только при смене id
  }, [id]);
  return state;
}
