import type { z } from 'zod';
import { FakeLlmClient, type FakeLlmOptions } from '../llm/fake';
import type { LlmClient, LlmJsonResult, LlmRequest, LlmResult, LlmStream } from '../llm/types';

/** Фейковый клиент, поведение которого можно менять между запросами теста. */
export class SwitchableLlm implements LlmClient {
  private inner: LlmClient;
  readonly requests: LlmRequest[] = [];
  constructor(opts: FakeLlmOptions = {}) {
    this.inner = new FakeLlmClient(opts);
  }
  set(opts: FakeLlmOptions | LlmClient): void {
    this.inner = 'stream' in opts ? opts : new FakeLlmClient(opts);
  }
  stream(req: LlmRequest): LlmStream {
    this.requests.push(req);
    return this.inner.stream(req);
  }
  json<T>(req: LlmRequest, schema: z.ZodType<T>): Promise<LlmJsonResult<T>> {
    this.requests.push(req);
    return this.inner.json(req, schema);
  }
}

/** Стрим, который отдаёт первую часть и ждёт `release()`: для проверки подключения посреди генерации. */
export class GatedLlm implements LlmClient {
  release!: () => void;
  private readonly gate = new Promise<void>((r) => (this.release = r));
  constructor(
    private readonly first: string,
    private readonly rest: string,
  ) {}
  stream(req: LlmRequest): LlmStream {
    const { first, rest, gate } = this;
    async function* gen(): AsyncGenerator<string> {
      yield first;
      await gate;
      yield rest;
    }
    return Object.assign(gen(), {
      final: async (): Promise<LlmResult> => ({
        text: first + rest,
        usage: { inputTokens: 10, outputTokens: 10, cacheReadTokens: 0, cacheWriteTokens: 0 },
        model: req.model,
        stopReason: 'end_turn',
      }),
    });
  }
  json<T>(): Promise<LlmJsonResult<T>> {
    return Promise.reject(new Error('not used'));
  }
}

export const READING_TEXT = `# Всё сложится
Первый абзац про карты.

Второй абзац с выводом.
## Совет
Сделай маленький шаг сегодня.
## Цитата
Маленький шаг тоже движение.`;
