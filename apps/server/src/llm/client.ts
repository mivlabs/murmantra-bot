import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import type { z } from 'zod';
import {
  LlmError,
  type LlmClient,
  type LlmJsonResult,
  type LlmRequest,
  type LlmResult,
  type LlmStream,
  type LlmUsage,
} from './types';

/** Максимальная пауза между байтами стрима (пинги SSE тоже считаются активностью). */
export const STREAM_IDLE_TIMEOUT_MS = 30_000;
/** Общий дедлайн на весь стрим, от вызова `stream()` до последнего события. */
export const STREAM_DEADLINE_MS = 90_000;
const JSON_TIMEOUT_MS = 30_000;

export interface AnthropicClientOptions {
  apiKey: string;
  /** Для тестов: подмена транспорта. */
  fetch?: typeof fetch;
}

function toUsage(u: Anthropic.Usage): LlmUsage {
  return {
    inputTokens: u.input_tokens,
    outputTokens: u.output_tokens,
    cacheReadTokens: u.cache_read_input_tokens ?? 0,
    cacheWriteTokens: u.cache_creation_input_tokens ?? 0,
  };
}

function toResult(message: Anthropic.Message): LlmResult {
  const text = message.content
    .flatMap((b) => (b.type === 'text' ? [b.text] : []))
    .join('');
  return {
    text,
    usage: toUsage(message.usage),
    model: message.model,
    stopReason: message.stop_reason,
  };
}

function wrap(err: unknown): LlmError {
  if (err instanceof LlmError) return err;
  // В message не кладём ничего из запроса: только статус и тип ошибки.
  const status = err instanceof Anthropic.APIError ? err.status : undefined;
  return new LlmError(`LLM API error${status ? ` ${status}` : ''}`, 'api', { cause: err });
}

/**
 * Обёртка над `@anthropic-ai/sdk`. Ретраи: SDK сам повторяет запрос на сетевые ошибки, 408/409/429
 * и 5xx, мы ограничиваем это одним повтором (`maxRetries: 1`). Ретрай действует до первого байта
 * ответа: оборванный на середине стрим отдаётся наверх как ошибка, дальше решает вызывающий код
 * (fallback из `llm/fallback.ts`).
 *
 * Параметры сэмплинга (temperature и т.п.) не задаём: на моделях 5.x они отвергаются или фиксированы.
 * Размышление модель включает сама, его токены тарифицируются как выходные и входят в `maxTokens`.
 */
export class AnthropicLlmClient implements LlmClient {
  private readonly sdk: Anthropic;
  private readonly baseFetch: typeof fetch;

  constructor(opts: AnthropicClientOptions) {
    this.baseFetch = opts.fetch ?? globalThis.fetch;
    this.sdk = new Anthropic({
      apiKey: opts.apiKey,
      maxRetries: 1,
      ...(opts.fetch ? { fetch: opts.fetch } : {}),
    });
  }

  private params(req: LlmRequest) {
    return {
      model: req.model,
      max_tokens: req.maxTokens,
      system: [
        { type: 'text' as const, text: req.system, cache_control: { type: 'ephemeral' as const } },
      ],
      messages: [{ role: 'user' as const, content: req.user }],
    };
  }

  /**
   * Таймауты стрима. `timeout` SDK действует только до заголовков ответа, а тело SSE может
   * зависнуть сколько угодно. Поэтому свои таймеры: idle (пауза между байтами тела, пинги тоже
   * считаются, SDK их не отдаёт событиями) и общий дедлайн. По срабатыванию `ms.abort()`,
   * наверх уходит `LlmError(..., 'api')`.
   */
  stream(req: LlmRequest): LlmStream {
    let timedOut: 'idle' | 'deadline' | null = null;
    let finished = false;
    const fire = (reason: 'idle' | 'deadline') => {
      if (finished || timedOut) return;
      timedOut = reason;
      ms.abort(); // таймеры срабатывают асинхронно, ms к этому моменту создан
    };
    const deadline = setTimeout(() => fire('deadline'), STREAM_DEADLINE_MS);
    let idle = setTimeout(() => fire('idle'), STREAM_IDLE_TIMEOUT_MS);
    const touch = () => {
      if (finished || timedOut) return;
      clearTimeout(idle);
      idle = setTimeout(() => fire('idle'), STREAM_IDLE_TIMEOUT_MS);
    };
    const cleanup = () => {
      finished = true;
      clearTimeout(deadline);
      clearTimeout(idle);
    };

    const baseFetch = this.baseFetch;
    const watchedFetch = (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      const res = await baseFetch(input, init);
      touch();
      if (!res.body) return res;
      const body = res.body.pipeThrough(
        new TransformStream<Uint8Array, Uint8Array>({
          transform(chunk, controller) {
            touch();
            controller.enqueue(chunk);
          },
        }),
      );
      return new Response(body, { status: res.status, statusText: res.statusText, headers: res.headers });
    }) as typeof fetch;

    const ms = this.sdk
      .withOptions({ fetch: watchedFetch })
      .messages.stream(
        { ...this.params(req), output_config: { effort: req.effort } },
        { timeout: STREAM_DEADLINE_MS },
      );
    ms.on('end', cleanup);
    ms.on('error', cleanup);
    ms.on('abort', cleanup);

    const toError = (err: unknown): LlmError => {
      cleanup();
      if (timedOut) return new LlmError(`LLM stream timeout (${timedOut})`, 'api', { cause: err });
      return wrap(err);
    };

    async function* deltas(): AsyncGenerator<string> {
      try {
        for await (const ev of ms) {
          if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') {
            yield ev.delta.text;
          }
        }
      } catch (err) {
        throw toError(err);
      }
    }
    return Object.assign(deltas(), {
      final: async (): Promise<LlmResult> => {
        let message: Anthropic.Message;
        try {
          message = await ms.finalMessage();
        } catch (err) {
          throw toError(err);
        }
        cleanup();
        if (message.stop_reason === 'refusal') throw new LlmError('LLM refusal', 'refusal');
        if (message.stop_reason === 'max_tokens') throw new LlmError('LLM output truncated', 'truncated');
        return toResult(message);
      },
    });
  }

  async json<T>(req: LlmRequest, schema: z.ZodType<T>): Promise<LlmJsonResult<T>> {
    let message: Anthropic.Message;
    try {
      message = await this.sdk.messages.create(
        {
          ...this.params(req),
          output_config: { effort: req.effort, format: zodOutputFormat(schema) },
        },
        { timeout: JSON_TIMEOUT_MS },
      );
    } catch (err) {
      throw wrap(err);
    }
    if (message.stop_reason === 'refusal') throw new LlmError('LLM refusal', 'refusal');
    if (message.stop_reason === 'max_tokens') throw new LlmError('LLM output truncated', 'truncated');
    const result = toResult(message);
    let raw: unknown;
    try {
      raw = JSON.parse(result.text);
    } catch (err) {
      throw new LlmError('LLM returned non-JSON', 'bad_output', { cause: err });
    }
    const parsed = schema.safeParse(raw);
    if (!parsed.success) throw new LlmError('LLM JSON does not match schema', 'bad_output');
    return { data: parsed.data, usage: result.usage, model: result.model };
  }
}

/** Заглушка на случай, когда ключа нет: любой вызов даёт `not_configured`, вызывающий код уходит в fallback. */
export class UnconfiguredLlmClient implements LlmClient {
  stream(): LlmStream {
    const fail = () => new LlmError('ANTHROPIC_API_KEY не задан', 'not_configured');
    const empty: AsyncIterable<string> = {
      [Symbol.asyncIterator]: () => ({ next: () => Promise.reject(fail()) }),
    };
    return Object.assign(empty, { final: () => Promise.reject(fail()) });
  }
  json<T>(): Promise<LlmJsonResult<T>> {
    return Promise.reject(new LlmError('ANTHROPIC_API_KEY не задан', 'not_configured'));
  }
}

export function createLlmClient(config: { ANTHROPIC_API_KEY?: string | undefined }): LlmClient {
  return config.ANTHROPIC_API_KEY
    ? new AnthropicLlmClient({ apiKey: config.ANTHROPIC_API_KEY })
    : new UnconfiguredLlmClient();
}
