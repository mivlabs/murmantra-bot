import type { Reading, ReadingStreamEvent } from '@ezokot/contracts';
import { describe, expect, it, vi } from 'vitest';
import { createApiClient, type ApiRequestError } from './client';
import {
  connectReadingStream,
  createSseParser,
  initialStreamState,
  streamReducer,
  toStreamEvent,
  type SseMessage,
} from './sse';

function parseAll(chunks: string[]): SseMessage[] {
  const out: SseMessage[] = [];
  const p = createSseParser((m) => out.push(m));
  chunks.forEach((c) => p.push(c));
  return out;
}

describe('createSseParser', () => {
  it('собирает сообщения через границы кусков', () => {
    expect(parseAll(['event: del', 'ta\ndata: {"text":"При', 'вет"}\n', '\n'])).toEqual([
      { event: 'delta', data: '{"text":"Привет"}' },
    ]);
  });
  it('пропускает комментарии-пинги, понимает CRLF и data в несколько строк', () => {
    expect(parseAll([': ping\r\n\r\n', 'data: a\r', '\ndata: b\r\n\r\n'])).toEqual([
      { event: 'message', data: 'a\nb' },
    ]);
  });
  it('без пустой строки сообщение не отдаётся', () => {
    expect(parseAll(['event: done\ndata: {}\n'])).toEqual([]);
  });
});

describe('toStreamEvent', () => {
  it('знакомое событие с JSON', () =>
    expect(toStreamEvent({ event: 'delta', data: '{"text":"a"}' })).toEqual({
      event: 'delta',
      data: { text: 'a' },
    }));
  it('незнакомое или битое → null', () => {
    expect(toStreamEvent({ event: 'weird', data: '{}' })).toBeNull();
    expect(toStreamEvent({ event: 'delta', data: '{oops' })).toBeNull();
  });
});

const sse = (...msgs: Array<[string, unknown]>) =>
  msgs.map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`).join('');

const streamResponse = (body: string) =>
  new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });

const reading = { id: 'r1', status: 'done' } as unknown as Reading;

interface RunResult {
  events: ReadingStreamEvent[];
  connects: number[];
  fail?: ApiRequestError;
  fetch: ReturnType<typeof vi.fn<typeof globalThis.fetch>>;
}

function run(responses: Array<() => Response>, maxRetries = 3): Promise<RunResult> {
  let i = 0;
  const fetch = vi.fn<typeof globalThis.fetch>(async () =>
    responses[Math.min(i++, responses.length - 1)]!(),
  );
  const client = createApiClient({ fetch, getInitData: () => 'init' });
  const events: ReadingStreamEvent[] = [];
  const connects: number[] = [];
  return new Promise((resolve) => {
    connectReadingStream(
      'r1',
      {
        onConnect: (a) => connects.push(a),
        onEvent: (ev) => {
          events.push(ev);
          if (ev.event === 'done' || ev.event === 'error') resolve({ events, connects, fetch });
        },
        onFail: (fail) => resolve({ events, connects, fail, fetch }),
      },
      { client, maxRetries, sleep: async () => undefined },
    );
  });
}

describe('connectReadingStream', () => {
  it('input → delta → done, с заголовком авторизации', async () => {
    const r = await run([
      () =>
        streamResponse(
          sse(
            ['input', { a: 1 }],
            ['delta', { text: 'При' }],
            ['delta', { text: 'вет' }],
            ['done', { reading }],
          ),
        ),
    ]);
    expect(r.events.map((e) => e.event)).toEqual(['input', 'delta', 'delta', 'done']);
    expect(r.fetch.mock.calls[0]![0]).toBe('/api/readings/r1/stream');
    expect(new Headers(r.fetch.mock.calls[0]![1]?.headers).get('Authorization')).toBe('tma init');
  });

  it('обрыв до done → переподключение', async () => {
    const r = await run([
      () => streamResponse(sse(['cards', { cards: [] }], ['delta', { text: 'При' }])),
      () =>
        streamResponse(
          sse(['cards', { cards: [] }], ['delta', { text: 'Привет' }], ['done', { reading }]),
        ),
    ]);
    expect(r.connects).toEqual([0, 1]);
    expect(r.events.at(-1)?.event).toBe('done');
  });

  it('событие error завершает поток без повторов', async () => {
    const r = await run([
      () => streamResponse(sse(['error', { code: 'generation_failed', message: 'упало' }])),
    ]);
    expect(r.fetch).toHaveBeenCalledTimes(1);
    expect(r.events).toEqual([
      { event: 'error', data: { code: 'generation_failed', message: 'упало' } },
    ]);
  });

  it('404 не повторяет, отдаёт ошибку API', async () => {
    const r = await run([
      () =>
        new Response(JSON.stringify({ error: { code: 'not_found', message: 'Нет такого' } }), {
          status: 404,
        }),
    ]);
    expect(r.fetch).toHaveBeenCalledTimes(1);
    expect(r.fail).toMatchObject({ status: 404, code: 'not_found' });
  });

  it('сеть недоступна → после maxRetries ошибка network', async () => {
    const r = await run(
      [
        () => {
          throw new TypeError('Failed to fetch');
        },
      ],
      2,
    );
    expect(r.fetch).toHaveBeenCalledTimes(3);
    expect(r.fail?.code).toBe('network');
  });
});

describe('streamReducer', () => {
  it('переподключение сбрасывает текст, дельты копятся, done фиксирует reading', () => {
    let s = streamReducer(initialStreamState, { type: 'start' });
    s = streamReducer(s, { type: 'connect', attempt: 0 });
    s = streamReducer(s, { type: 'event', ev: { event: 'delta', data: { text: 'При' } } });
    s = streamReducer(s, { type: 'connect', attempt: 1 });
    s = streamReducer(s, { type: 'event', ev: { event: 'input', data: { a: 1 } } });
    s = streamReducer(s, { type: 'event', ev: { event: 'delta', data: { text: 'Привет' } } });
    expect(s).toMatchObject({ status: 'streaming', text: 'Привет', input: { a: 1 }, attempt: 1 });
    s = streamReducer(s, { type: 'event', ev: { event: 'done', data: { reading } } });
    expect(s).toMatchObject({ status: 'done', reading, text: 'Привет' });
  });
  it('error-событие → status error', () => {
    const s = streamReducer(initialStreamState, {
      type: 'event',
      ev: { event: 'error', data: { code: 'x', message: 'y' } },
    });
    expect(s).toMatchObject({ status: 'error', error: { code: 'x', message: 'y' } });
  });
});
