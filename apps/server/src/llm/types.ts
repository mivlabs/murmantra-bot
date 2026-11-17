import type { z } from 'zod';

export type Effort = 'low' | 'medium' | 'high';

export interface LlmUsage {
  /** Входные токены без кэша. */
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
}

export interface LlmRequest {
  model: string;
  /**
   * Стабильная часть промпта (общий блок + инструкции продукта + примеры). Клиент помечает её
   * `cache_control`, поэтому в ней не должно быть ничего, что меняется от запроса к запросу.
   */
  system: string;
  /** Переменная часть: входные данные расклада. Тексты пользователя оборачиваем в теги. */
  user: string;
  maxTokens: number;
  effort: Effort;
}

export interface LlmResult {
  text: string;
  usage: LlmUsage;
  model: string;
  /** Причина остановки от API (`end_turn`, `max_tokens`, `refusal`, ...). */
  stopReason: string | null;
}

/** Поток текстовых дельт. После завершения итерации `final()` отдаёт полный текст и usage. */
export type LlmStream = AsyncIterable<string> & { final(): Promise<LlmResult> };

export interface LlmJsonResult<T> {
  data: T;
  usage: LlmUsage;
  model: string;
}

export interface LlmClient {
  stream(req: LlmRequest): LlmStream;
  json<T>(req: LlmRequest, schema: z.ZodType<T>): Promise<LlmJsonResult<T>>;
}

export class LlmError extends Error {
  constructor(
    message: string,
    readonly code: 'not_configured' | 'api' | 'refusal' | 'truncated' | 'bad_output',
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = 'LlmError';
  }
}
