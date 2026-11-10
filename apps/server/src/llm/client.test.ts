import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { AnthropicLlmClient, createLlmClient, UnconfiguredLlmClient } from './client';
import { FakeLlmClient } from './fake';
import { parseReading } from './parse';
import { buildReadingRequest } from './products';
import { SAMPLES } from './samples';
import { LlmError } from './types';

async function collect(stream: AsyncIterable<string>): Promise<string> {
  let out = '';
  for await (const d of stream) out += d;
  return out;
}

describe('FakeLlmClient.stream', () => {
  const TEXT = '# Заголовок\n\nАбзац текста.\n\n## Совет\nСделай шаг.\n\n## Цитата\nКоротко и ясно.';

  it('отдаёт дельты, final() даёт полный текст и usage, парсер собирает структуру', async () => {
    const usage = { inputTokens: 100, outputTokens: 50, cacheReadTokens: 10, cacheWriteTokens: 0 };
    const client = new FakeLlmClient({ text: TEXT, usage });
    const req = buildReadingRequest('daily_card', SAMPLES.daily_card);
    const stream = client.stream(req);
    const deltas: string[] = [];
    for await (const d of stream) deltas.push(d);
    expect(deltas.length).toBeGreaterThan(1);
    expect(deltas.join('')).toBe(TEXT);
    const final = await stream.final();
    expect(final.text).toBe(TEXT);
    expect(final.usage).toEqual(usage);
    expect(parseReading(final.text).quote).toBe('Коротко и ясно.');
    expect(client.requests[0]).toBe(req);
  });

  it('обрыв стрима поднимает LlmError, уже полученный текст не теряется у вызывающего', async () => {
    const client = new FakeLlmClient({ text: TEXT, failAfterChunks: 2 });
    const received: string[] = [];
    await expect(
      (async () => {
        for await (const d of client.stream(buildReadingRequest('daily_card', SAMPLES.daily_card))) {
          received.push(d);
        }
      })(),
    ).rejects.toBeInstanceOf(LlmError);
    expect(received).toHaveLength(2);
  });

  it('ошибка API в final()', async () => {
    const client = new FakeLlmClient({ error: new LlmError('x', 'api') });
    await expect(
      client.stream(buildReadingRequest('daily_card', SAMPLES.daily_card)).final(),
    ).rejects.toBeInstanceOf(LlmError);
  });
});

describe('UnconfiguredLlmClient', () => {
  it('без ключа даёт not_configured', async () => {
    const client = createLlmClient({});
    expect(client).toBeInstanceOf(UnconfiguredLlmClient);
    await expect(client.json({} as never, z.object({}))).rejects.toMatchObject({ code: 'not_configured' });
    const stream = client.stream({} as never);
    await expect(collect(stream)).rejects.toMatchObject({ code: 'not_configured' });
    await expect(stream.final()).rejects.toMatchObject({ code: 'not_configured' });
  });
});

describe('AnthropicLlmClient (подменённый fetch, без сети)', () => {
  const message = (text: string, stop_reason = 'end_turn') => ({
    id: 'msg_1',
    type: 'message',
    role: 'assistant',
    model: 'claude-haiku-5-5',
    content: [{ type: 'text', text }],
    stop_reason,
    stop_sequence: null,
    usage: {
      input_tokens: 120,
      output_tokens: 40,
      cache_read_input_tokens: 500,
      cache_creation_input_tokens: 0,
    },
  });
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

  const req = {
    model: 'claude-haiku-5-5',
    system: 'SYSTEM',
    user: 'USER',
    maxTokens: 500,
    effort: 'low' as const,
  };
  const schema = z.object({ ok: z.boolean() });

  it('json: один ретрай на 5xx, затем успех; в запросе кэш системной части, effort и формат', async () => {
    const bodies: Record<string, unknown>[] = [];
    let calls = 0;
    const fakeFetch = (async (_url: unknown, init?: RequestInit) => {
      calls++;
      bodies.push(JSON.parse(String(init?.body)));
      if (calls === 1) return json(500, { type: 'error', error: { type: 'api_error', message: 'oops' } });
      return json(200, message('{"ok":true}'));
    }) as typeof fetch;
    const client = new AnthropicLlmClient({ apiKey: 'test', fetch: fakeFetch });
    const res = await client.json(req, schema);
    expect(calls).toBe(2);
    expect(res.data).toEqual({ ok: true });
    expect(res.usage).toEqual({ inputTokens: 120, outputTokens: 40, cacheReadTokens: 500, cacheWriteTokens: 0 });
    const body = bodies[1]!;
    expect(body.model).toBe('claude-haiku-5-5');
    expect(body.system).toEqual([{ type: 'text', text: 'SYSTEM', cache_control: { type: 'ephemeral' } }]);
    expect(body.messages).toEqual([{ role: 'user', content: 'USER' }]);
    const oc = body.output_config as { effort: string; format: { type: string } };
    expect(oc.effort).toBe('low');
    expect(oc.format.type).toBe('json_schema');
    expect(body).not.toHaveProperty('temperature');
  });

  it('json: не больше одного ретрая, потом LlmError без текста запроса', async () => {
    let calls = 0;
    const fakeFetch = (async () => {
      calls++;
      return json(529, { type: 'error', error: { type: 'overloaded_error', message: 'busy' } });
    }) as typeof fetch;
    const client = new AnthropicLlmClient({ apiKey: 'test', fetch: fakeFetch });
    const err = await client.json({ ...req, user: 'СЕКРЕТНЫЙ ВОПРОС' }, schema).catch((e: unknown) => e);
    expect(calls).toBe(2);
    expect(err).toBeInstanceOf(LlmError);
    expect((err as LlmError).code).toBe('api');
    expect((err as Error).message).not.toContain('СЕКРЕТНЫЙ');
  });

  it('json: 400 не ретраится', async () => {
    let calls = 0;
    const fakeFetch = (async () => {
      calls++;
      return json(400, { type: 'error', error: { type: 'invalid_request_error', message: 'bad' } });
    }) as typeof fetch;
    const client = new AnthropicLlmClient({ apiKey: 'test', fetch: fakeFetch });
    await expect(client.json(req, schema)).rejects.toBeInstanceOf(LlmError);
    expect(calls).toBe(1);
  });

  it('json: не-JSON, неверная схема, обрезка и отказ превращаются в LlmError с кодом', async () => {
    const run = (m: unknown) =>
      new AnthropicLlmClient({ apiKey: 'test', fetch: (async () => json(200, m)) as typeof fetch }).json(
        req,
        schema,
      );
    await expect(run(message('не json'))).rejects.toMatchObject({ code: 'bad_output' });
    await expect(run(message('{"ok":"yes"}'))).rejects.toMatchObject({ code: 'bad_output' });
    await expect(run(message('{"ok":tr', 'max_tokens'))).rejects.toMatchObject({ code: 'truncated' });
    await expect(run(message('', 'refusal'))).rejects.toMatchObject({ code: 'refusal' });
  });
});
