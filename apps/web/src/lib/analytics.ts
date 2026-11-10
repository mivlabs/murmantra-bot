/**
 * Клиентские события воронки (docs/business-processes.md, раздел 4). Эндпоинта `POST /events`
 * пока нет (кусок 22): события копятся в очереди, отправка выключена флагом `VITE_EVENTS_ENABLED`.
 * В props только виды и коды: никаких имён, дат и текстов (CLAUDE.md, правило 4).
 */
export type ClientEventName =
  | 'onboarding_started'
  | 'onboarding_completed'
  | 'free_result_viewed'
  | 'paywall_shown'
  | 'invoice_opened'
  | 'paywall_cancelled'
  | 'compat_invite_shared'
  | 'referral_link_shared'
  | 'share_story'
  | 'share_message'
  | 'push_opened';

export type EventProps = Readonly<Record<string, string | number | boolean>>;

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

  async function flush(): Promise<void> {
    if (!opts.enabled || queue.length === 0) return;
    if (flushing) return flushing;
    const batch = queue;
    queue = [];
    flushing = opts
      .send(batch)
      .catch(() => {
        // Не дошло: вернём в начало очереди, отправим со следующим событием.
        queue = [...batch, ...queue].slice(-maxQueue);
      })
      .finally(() => {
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

const ENABLED = import.meta.env.VITE_EVENTS_ENABLED === '1';

/**
 * Отправка батча. Подключит кусок 22 (`POST /api/events`, белый список имён на сервере).
 * Пока флаг выключен, сюда не доходит.
 */
const sendToServer: SendEvents = async (batch) => {
  const { api } = await import('../api/client');
  await api.post('/events', { events: batch });
};

export const analytics = createAnalytics({ enabled: ENABLED, send: sendToServer });
export const track = analytics.track;
