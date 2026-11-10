import { describe, expect, it } from 'vitest';
import { ReadingBus, type BusEvent } from './bus';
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
    bus.fail('r1');
    expect(got.map((e) => e.type)).toEqual(['delta', 'error']);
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
