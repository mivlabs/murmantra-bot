import type { Reading } from '@ezokot/contracts';

/**
 * In-memory шина генерации по `reading_id` (docs/architecture.md раздел 3). Работает только при
 * одном инстансе сервера: при росте меняем на Postgres LISTEN/NOTIFY.
 *
 * Канал копит текст, чтобы подключившийся посреди генерации клиент получил уже написанное.
 * Канал создают только `begin` (runner) и `subscribe` (SSE). После `done`/`fail` канал
 * удаляется: поздние подписчики берут результат из БД, а поздние дельты runner'а (reading уже
 * закрыл sweeper) никуда не пишутся и канал не воскрешают.
 */
export type BusEvent =
  | { type: 'delta'; text: string }
  | { type: 'done'; reading: Reading }
  | { type: 'error'; code: string; message: string };

type Listener = (ev: BusEvent) => void;

/** Текст ошибки для клиента: про возврат кредита говорим, только если кредит списывался. */
export function failedMessage(source: string): string {
  return source === 'credit'
    ? 'Не получилось, кредит вернулся на баланс'
    : 'Не получилось, попробуй ещё раз чуть позже';
}

interface Channel {
  text: string;
  listeners: Set<Listener>;
}

export class ReadingBus {
  private readonly channels = new Map<string, Channel>();

  private ensure(id: string): Channel {
    let ch = this.channels.get(id);
    if (!ch) {
      ch = { text: '', listeners: new Set() };
      this.channels.set(id, ch);
    }
    return ch;
  }

  /** Начало генерации: обнуляет накопленный текст (повторный запуск после retry). */
  begin(id: string): void {
    this.ensure(id).text = '';
  }

  delta(id: string, text: string): void {
    const ch = this.channels.get(id);
    if (!ch) return;
    ch.text += text;
    this.emit(ch, { type: 'delta', text });
  }

  done(id: string, reading: Reading): void {
    this.finish(id, { type: 'done', reading });
  }

  /** `source` reading'а нужен для текста: возврат кредита упоминаем только для `credit`. */
  fail(id: string, source: string, code = 'generation_failed'): void {
    this.finish(id, { type: 'error', code, message: failedMessage(source) });
  }

  /**
   * Подписка. Снимок текста и регистрация слушателя происходят синхронно, поэтому дельты не
   * теряются и не дублируются.
   */
  subscribe(id: string, listener: Listener): { snapshot: string; unsubscribe: () => void } {
    const ch = this.ensure(id);
    ch.listeners.add(listener);
    return {
      snapshot: ch.text,
      unsubscribe: () => {
        ch.listeners.delete(listener);
        if (ch.listeners.size === 0 && this.channels.get(id) === ch && ch.text === '') {
          this.channels.delete(id);
        }
      },
    };
  }

  /**
   * Runner закончил: если канал остался (генерация оборвалась без done/fail), убираем его, чтобы
   * не держать текст в памяти. Подписчики дождутся своего таймаута и прочитают итог из БД.
   */
  discard(id: string): void {
    this.channels.delete(id);
  }

  /** Для тестов и диагностики. */
  size(): number {
    return this.channels.size;
  }

  private finish(id: string, ev: BusEvent): void {
    const ch = this.channels.get(id);
    this.channels.delete(id);
    if (ch) this.emit(ch, ev);
  }

  private emit(ch: Channel, ev: BusEvent): void {
    for (const l of [...ch.listeners]) {
      try {
        l(ev);
      } catch {
        // слушатель (SSE-клиент) не должен ронять генерацию
      }
    }
  }
}
