import type { ReadingOutput } from '@ezokot/contracts';
import { and, eq, inArray } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { questions, readings, users } from '../../db/schema';
import { fallbackReading } from '../../llm/fallback';
import { LLM_KINDS, type LlmKind, type ProductInputs } from '../../llm/inputs';
import { parseReading } from '../../llm/parse';
import { buildReadingRequest, type ModelOverrides } from '../../llm/products';
import { canSpendFree, costUsd, recordSpend, type AlertOptions } from '../../llm/spend';
import { LlmError, type LlmClient } from '../../llm/types';
import type { Logger } from '../../logger';
import { refundForFailed } from '../credits/credits';
import { track } from '../analytics/events';
import { toAddress } from '../users/users';
import type { ReadingBus } from './bus';
import { tarotInputSchema, toProductInput, type ReadingTexts } from './compute';
import { horaryInputSchema, horaryVerdictFields } from './horary';
import { ACTIVE_STATUSES, toReadingView, type ReadingRow } from './readings';

export interface RunnerDeps {
  db: Db;
  llm: LlmClient;
  bus: ReadingBus;
  logger: Logger;
  overrides?: ModelOverrides;
  /** LLM_FREE_DAILY_CAP_USD: выше него бесплатное идёт на шаблонных текстах. */
  freeCapUsd: number;
  /** Алерт об общем дневном расходе (LLM_TOTAL_DAILY_ALERT_USD). */
  alert?: AlertOptions;
  /** Сообщение админам об упавшей платной генерации (notifyAdmins). */
  notify: (text: string) => Promise<number>;
  /**
   * После сохранения готового reading (не вызывается, если его закрыл sweeper). Ошибка хука не
   * влияет на reading: например, сообщение второй участнице пары о полном разборе.
   */
  onDone?: (row: ReadingRow) => Promise<void>;
}

export interface Runner {
  /** Запускает генерацию в фоне и сразу возвращает управление. Повторный вызов для того же id ничего не делает. */
  start(readingId: string): void;
  /** Ждёт окончания всех запущенных генераций (тесты, graceful shutdown). */
  idle(): Promise<void>;
}

export function createRunner(deps: RunnerDeps): Runner {
  const active = new Map<string, Promise<void>>();
  return {
    start(id) {
      if (active.has(id)) return;
      const p = runReading(deps, id)
        .catch((err: unknown) => {
          deps.logger.error(
            { readingId: id, err: err instanceof Error ? err.name : 'unknown' },
            'runner crashed',
          );
        })
        .finally(() => {
          active.delete(id);
          deps.bus.discard(id);
        });
      active.set(id, p);
    },
    async idle() {
      while (active.size > 0) await Promise.allSettled([...active.values()]);
    },
  };
}

function isLlmKind(kind: string): kind is LlmKind {
  return (LLM_KINDS as readonly string[]).includes(kind);
}

async function loadQuestion(
  db: Db,
  id: string | null,
): Promise<{ text: string; normalized: string } | undefined> {
  if (!id) return undefined;
  const [q] = await db
    .select({ text: questions.text, normalized: questions.normalized })
    .from(questions)
    .where(eq(questions.id, id));
  return q;
}

async function questionText(db: Db, id: string | null): Promise<string | undefined> {
  return (await loadQuestion(db, id))?.text;
}

async function loadTexts(db: Db, row: ReadingRow): Promise<ReadingTexts> {
  const texts: ReadingTexts = {};
  const q = await loadQuestion(db, row.questionId);
  if (q) {
    texts.question = q.text;
    texts.normalizedQuestion = q.normalized;
  }
  if (row.parentId) {
    const [parent] = await db
      .select({ questionId: readings.questionId })
      .from(readings)
      .where(eq(readings.id, row.parentId));
    const pq = await questionText(db, parent?.questionId ?? null);
    if (pq) texts.parentQuestion = pq;
  }
  return texts;
}

/**
 * Вердикт (да/нет, хорар) всегда из расчёта в input, а не из текста LLM. У хорара и заголовок
 * не из LLM: он мог бы противоречить движку («Да, точно вернётся» при `verdict: no`), поэтому
 * `title` = `verdict_label`.
 */
function withVerdict(row: ReadingRow, text: ReturnType<typeof parseReading>): ReadingOutput {
  if (row.kind === 'horary') {
    const inp = horaryInputSchema.safeParse(row.input);
    if (!inp.success) return text;
    const fields = horaryVerdictFields(inp.data);
    // «Небо молчит» за кредит: расклад вернулся в запас ещё при создании (refund_unclear).
    const refunded = fields.verdict === 'unclear' && row.source === 'credit';
    return {
      ...text,
      ...fields,
      title: fields.verdict_label ?? text.title,
      ...(refunded ? { refunded: true } : {}),
    };
  }
  if (row.kind !== 'yesno') return text;
  const inp = tarotInputSchema.safeParse(row.input);
  return inp.success && inp.data.verdict ? { ...text, verdict: inp.data.verdict } : text;
}

/** Сохраняет готовый output, если reading всё ещё в генерации (его мог закрыть sweeper). */
async function saveDone(
  deps: RunnerDeps,
  row: ReadingRow,
  output: ReadingOutput,
  meta: {
    isFallback: boolean;
    model?: string;
    tokensIn?: number;
    tokensOut?: number;
    cost?: number;
  },
): Promise<void> {
  const [saved] = await deps.db
    .update(readings)
    .set({
      status: 'done',
      output,
      isFallback: meta.isFallback,
      model: meta.model ?? null,
      tokensIn: meta.tokensIn ?? null,
      tokensOut: meta.tokensOut ?? null,
      costUsd: meta.cost === undefined ? null : meta.cost.toFixed(6),
      completedAt: new Date(),
    })
    .where(and(eq(readings.id, row.id), eq(readings.status, 'generating')))
    .returning();
  if (!saved) return; // reading закрыл sweeper (и сам разбудил подписчиков), канал уберёт discard
  deps.bus.done(row.id, toReadingView(saved));
  if (deps.onDone) {
    try {
      await deps.onDone(saved);
    } catch (err) {
      deps.logger.warn(
        { readingId: row.id, err: err instanceof Error ? err.name : 'unknown' },
        'onDone hook failed',
      );
    }
  }
}

async function finishWithFallback(
  deps: RunnerDeps,
  row: ReadingRow,
  kind: LlmKind,
  input: ProductInputs[LlmKind],
  reason: string,
): Promise<void> {
  const text = fallbackReading(kind, input);
  await saveDone(deps, row, withVerdict(row, text), { isFallback: true });
  await track(deps.db, row.userId, 'llm_fallback', { kind, reason });
}

/**
 * Платная генерация упала: `failed` + возврат кредита в одной транзакции, событие и сообщение
 * админам. Если reading уже закрыт (sweeper), ничего не делает.
 */
export async function failReading(
  deps: Pick<RunnerDeps, 'db' | 'bus' | 'logger' | 'notify'>,
  row: Pick<ReadingRow, 'id' | 'userId' | 'kind' | 'source'>,
  code: string,
): Promise<boolean> {
  const failed = await deps.db.transaction(async (tx) => {
    const [r] = await tx
      .update(readings)
      .set({ status: 'failed', completedAt: new Date() })
      .where(and(eq(readings.id, row.id), inArray(readings.status, [...ACTIVE_STATUSES])))
      .returning({ id: readings.id });
    if (!r) return null;
    return { refunded: await refundForFailed(tx, row.id) };
  });
  if (!failed) return false;
  deps.bus.fail(row.id, row.source);
  await track(deps.db, row.userId, 'reading_failed', { kind: row.kind, code });
  deps.logger.warn({ readingId: row.id, kind: row.kind, code }, 'reading failed');
  try {
    await deps.notify(
      `Генерация упала: ${row.kind}, reading ${row.id}, причина ${code}. Кредитов возвращено: ${failed.refunded}.`,
    );
  } catch {
    // алерт не должен ронять runner
  }
  return true;
}

async function runReading(deps: RunnerDeps, id: string): Promise<void> {
  const [row] = await deps.db
    .update(readings)
    .set({ status: 'generating' })
    .where(and(eq(readings.id, id), eq(readings.status, 'pending')))
    .returning();
  if (!row) return; // уже запущен, готов или закрыт sweeper
  deps.bus.begin(id);

  const kind = row.kind;
  const free = row.source === 'free';
  if (!isLlmKind(kind)) {
    await failReading(deps, row, 'unsupported_kind');
    return;
  }

  let input: ProductInputs[LlmKind];
  try {
    input = toProductInput(kind, row.input, await loadTexts(deps.db, row));
  } catch {
    await failReading(deps, row, 'bad_input');
    return;
  }

  if (free && (row.isFallback || !(await canSpendFree(deps.db, deps.freeCapUsd)))) {
    await finishWithFallback(deps, row, kind, input, row.isFallback ? 'user_cap' : 'daily_cap');
    return;
  }

  try {
    const [owner] = await deps.db
      .select({ address: users.address })
      .from(users)
      .where(eq(users.id, row.userId));
    const req = buildReadingRequest(kind, input, deps.overrides, toAddress(owner?.address ?? ''));
    const stream = deps.llm.stream(req);
    for await (const delta of stream) deps.bus.delta(id, delta);
    const result = await stream.final();
    const parsed = parseReading(result.text);
    if (parsed.paragraphs.length === 0) throw new LlmError('LLM returned empty text', 'bad_output');
    const cost = costUsd(result.model, result.usage);
    const u = result.usage;
    await saveDone(deps, row, withVerdict(row, parsed), {
      isFallback: false,
      model: result.model,
      tokensIn: u.inputTokens + u.cacheReadTokens + u.cacheWriteTokens,
      tokensOut: u.outputTokens,
      cost,
    });
    // Деньги потрачены, даже если reading успел закрыть sweeper: учитываем всегда.
    await recordSpend(
      deps.db,
      free ? 'free' : 'paid',
      cost,
      deps.alert ? { alert: deps.alert } : {},
    );
  } catch (err) {
    const code = err instanceof LlmError ? err.code : 'internal';
    if (free) {
      // Бесплатное не падает: отдаём шаблонный текст (docs/architecture.md раздел 6).
      await finishWithFallback(deps, row, kind, input, code);
      return;
    }
    await failReading(deps, row, code);
  }
}
