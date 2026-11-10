import type { Reading } from '@ezokot/contracts';

/**
 * In-memory шина генерации по `reading_id` (docs/architecture.md раздел 3). Работает только при
 * одном инстансе сервера: при росте меняем на Postgres LISTEN/NOTIFY.
 *
 * Канал копит текст, чтобы подключившийся посреди генерации клиент получил уже написанное.
 * После `done`/`fail` канал удаляется: поздние подписчики берут результат из БД.
 */
export type BusEvent =
  | { type: 'delta'; text: string }
  | { type: 'done'; reading: Reading }
  | { type: 'error'; code: string; message: string };

type Listener = (ev: BusEvent) => void;

interface Channel {
  text: string;
  listeners: Set<Listener>;
}

export class ReadingBus {
  private readonly channels = new Map<string, Channel>();

  private channel(id: string): Channel {
    let ch = this.channels.get(id);
    if (!ch) {
      ch = { text: '', listeners: new Set() };
      this.channels.set(id, ch);
    }
    return ch;
  }

  /** Начало генерации: обнуляет накопленный текст (повторный запуск после retry). */
  begin(id: string): void {
    this.channel(id).text = '';
  }

  delta(id: string, text: string): void {
    const ch = this.channel(id);
    ch.text += text;
    this.emit(ch, { type: 'delta', text });
  }

  done(id: string, reading: Reading): void {
    this.finish(id, { type: 'done', reading });
  }

  fail(
    id: string,
    code = 'generation_failed',
    message = 'Не получилось, кредит вернулся на баланс',
  ): void {
    this.finish(id, { type: 'error', code, message });
  }

  /**
   * Подписка. Снимок текста и регистрация слушателя происходят синхронно, поэтому дельты не
   * теряются и не дублируются.
   */
  subscribe(id: string, listener: Listener): { snapshot: string; unsubscribe: () => void } {
    const ch = this.channel(id);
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
