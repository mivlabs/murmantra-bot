import { describe, expect, it } from 'vitest';
import { failedMessage, ReadingBus, type BusEvent } from './bus';
import { localDate } from './time';

describe('ReadingBus', () => {
  it('подписчик посреди генерации получает снимок и дальнейшие дельты', () => {
    const bus = new ReadingBus();
    bus.begin('r1');
    bus.delta('r1', 'Привет, ');
    const got: BusEvent[] = [];
    const sub = bus.subscribe('r1', (ev) => got.push(ev));
    expect(sub.snapshot).toBe('Привет, ');
    bus.delta('r1', 'мир');
    bus.fail('r1', 'credit');
    expect(got.map((e) => e.type)).toEqual(['delta', 'error']);
    expect(got[1]).toMatchObject({ message: 'Не получилось, кредит вернулся на баланс' });
    expect(bus.size()).toBe(0);
    sub.unsubscribe();
    expect(bus.size()).toBe(0);
  });

  it('падающий слушатель не мешает остальным; пустой канал удаляется при отписке', () => {
    const bus = new ReadingBus();
    const got: string[] = [];
    const a = bus.subscribe('r2', () => {
      throw new Error('boom');
    });
    const b = bus.subscribe('r2', (ev) => got.push(ev.type));
    bus.delta('r2', 'x');
    expect(got).toEqual(['delta']);
    bus.begin('r2');
    a.unsubscribe();
    b.unsubscribe();
    expect(bus.size()).toBe(0);
  });
});

describe('ReadingBus: каналы без утечек', () => {
  it('delta без begin/subscribe канал не создаёт', () => {
    const bus = new ReadingBus();
    bus.delta('ghost', 'текст');
    expect(bus.size()).toBe(0);
  });

  it('после fail (sweeper) поздние дельты runner не воскрешают канал', () => {
    const bus = new ReadingBus();
    bus.begin('r3');
    bus.delta('r3', 'a');
    bus.fail('r3', 'credit'); // sweeper закрыл reading
    bus.delta('r3', 'b'); // LLM ещё досылает
    bus.done('r3', {} as never); // saveDone не сохранил, но и done не воскрешает
    expect(bus.size()).toBe(0);
    // новый подписчик видит пустой канал, а не хвост старой генерации
    const sub = bus.subscribe('r3', () => {});
    expect(sub.snapshot).toBe('');
    sub.unsubscribe();
    expect(bus.size()).toBe(0);
  });

  it('discard убирает канал, оставшийся после оборванной генерации', () => {
    const bus = new ReadingBus();
    bus.begin('r4');
    bus.delta('r4', 'кусок');
    bus.discard('r4');
    expect(bus.size()).toBe(0);
  });

  it('текст ошибки: про кредит только для source=credit', () => {
    expect(failedMessage('credit')).toContain('кредит вернулся');
    for (const source of ['free', 'referral', 'admin']) {
      expect(failedMessage(source)).not.toContain('кредит');
    }
  });
});

describe('localDate', () => {
  it('сутки в таймзоне пользователя', () => {
    const now = new Date('2026-11-09T22:30:00Z');
    expect(localDate('Europe/Moscow', now)).toBe('2026-11-10');
    expect(localDate('UTC', now)).toBe('2026-11-09');
    expect(localDate('America/New_York', now)).toBe('2026-11-09');
  });
  it('неизвестная таймзона: по Москве', () => {
    expect(localDate('Mars/Olympus', new Date('2026-11-09T22:30:00Z'))).toBe('2026-11-10');
  });
});
