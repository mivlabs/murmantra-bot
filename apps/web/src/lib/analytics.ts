import { EVENTS_BATCH_MAX, type ClientEventName } from '@ezokot/contracts';

/**
 * Клиентские события воронки (docs/business-processes.md, раздел 4). Отправка в `POST /api/events`
 * батчами по 20 (выключается `VITE_EVENTS_ENABLED=0`); сервер пишет только имена из белого списка
 * (`CLIENT_EVENT_PROPS` в contracts) с верными props, остальное молча отбрасывает.
 * `onboarding_completed` и `app_opened` пишет сервер. В props только виды и коды: никаких имён,
 * дат и текстов (CLAUDE.md, правило 4).
 */
export type { ClientEventName };

export type EventProps = Readonly<Record<string, string | number | boolean | readonly string[]>>;

export interface ClientEvent {
  name: ClientEventName;
  props: EventProps;
  /** ISO-время на клиенте: сервер может положить его рядом со своим ts. */
  ts: string;
}

export type SendEvents = (batch: readonly ClientEvent[]) => Promise<void>;

export interface AnalyticsOptions {
  /** false: события только копятся (no-op отправка). */
  enabled: boolean;
  send: SendEvents;
  /** Потолок очереди: старые события выкидываем, чтобы не расти без конца. */
  maxQueue?: number;
  now?: () => Date;
}

export function createAnalytics(opts: AnalyticsOptions) {
  const maxQueue = opts.maxQueue ?? 100;
  const now = opts.now ?? (() => new Date());
  let queue: ClientEvent[] = [];
  let flushing: Promise<void> | null = null;
  /** Ключи событий, которые шлём один раз за запуск (free_result_viewed на перерисовке). */
  const once = new Set<string>();

  /** Шлёт очередь батчами по EVENTS_BATCH_MAX (лимит сервера), пока она не опустеет или не сбой. */
  async function drain(): Promise<void> {
    while (queue.length > 0) {
      const batch = queue.slice(0, EVENTS_BATCH_MAX);
      queue = queue.slice(batch.length);
      try {
        await opts.send(batch);
      } catch {
        // Не дошло: вернём в начало очереди, отправим со следующим событием.
        queue = [...batch, ...queue].slice(-maxQueue);
        return;
      }
    }
  }

  async function flush(): Promise<void> {
    if (!opts.enabled || queue.length === 0) return;
    if (flushing) return flushing;
    flushing = drain().finally(() => {
      flushing = null;
    });
    return flushing;
  }

  function track(name: ClientEventName, props: EventProps = {}, onceKey?: string): void {
    if (onceKey) {
      if (once.has(onceKey)) return;
      once.add(onceKey);
    }
    queue.push({ name, props, ts: now().toISOString() });
    if (queue.length > maxQueue) queue = queue.slice(-maxQueue);
    void flush();
  }

  return {
    track,
    flush,
    /** Для тестов и отладки: что лежит в очереди. */
    pending: (): readonly ClientEvent[] => queue,
  };
}

export type Analytics = ReturnType<typeof createAnalytics>;

// Эндпоинт есть (кусок 22): отправка включена по умолчанию, `VITE_EVENTS_ENABLED=0` выключает.
const ENABLED = import.meta.env.VITE_EVENTS_ENABLED !== '0';

/** Отправка батча в `POST /api/events`. При выключенном флаге сюда не доходит. */
const sendToServer: SendEvents = async (batch) => {
  const { api } = await import('../api/client');
  await api.post('/events', { events: batch });
};

export const analytics = createAnalytics({ enabled: ENABLED, send: sendToServer });
export const track = analytics.track;
