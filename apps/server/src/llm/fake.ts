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

const ZERO_USAGE: LlmUsage = {
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
};

export interface FakeLlmOptions {
  /** Ответ stream: текст, который будет отдан дельтами. */
  text?: string;
  /** Ответ json: объект, который пройдёт через схему. */
  json?: unknown;
  usage?: LlmUsage;
  /** Если задано, вызовы падают с этой ошибкой (для проверки fallback). */
  error?: LlmError;
  /** На каком по счёту куске текста оборвать стрим ошибкой. */
  failAfterChunks?: number;
}

/** Фейковый клиент для тестов: без сети, записывает запросы. */
export class FakeLlmClient implements LlmClient {
  readonly requests: LlmRequest[] = [];
  constructor(private readonly opts: FakeLlmOptions = {}) {}

  stream(req: LlmRequest): LlmStream {
    this.requests.push(req);
    const { text = '', usage = ZERO_USAGE, error, failAfterChunks } = this.opts;
    const chunks = text.match(/[\s\S]{1,8}/g) ?? [];
    const model = req.model;
    async function* gen(): AsyncGenerator<string> {
      if (error) throw error;
      let i = 0;
      for (const c of chunks) {
        if (failAfterChunks !== undefined && i >= failAfterChunks) {
          throw new LlmError('stream interrupted', 'api');
        }
        i++;
        yield c;
      }
    }
    return Object.assign(gen(), {
      final: async (): Promise<LlmResult> => {
        if (error) throw error;
        return { text, usage, model, stopReason: 'end_turn' };
      },
    });
  }

  async json<T>(req: LlmRequest, schema: z.ZodType<T>): Promise<LlmJsonResult<T>> {
    this.requests.push(req);
    if (this.opts.error) throw this.opts.error;
    const parsed = schema.safeParse(this.opts.json);
    if (!parsed.success) throw new LlmError('fake json does not match schema', 'bad_output');
    return { data: parsed.data, usage: this.opts.usage ?? ZERO_USAGE, model: req.model };
  }
}
