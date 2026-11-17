import { and, eq, sql } from 'drizzle-orm';
import type { Db } from '../db/client';
import { llmSpendDaily } from '../db/schema';
import type { LlmUsage } from './types';

/** Цены за 1M токенов, USD. Источник: docs/business-processes.md раздел 3 + prompt caching (чтение 0.1x, запись 5 мин 1.25x). */
export interface ModelPrice {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

function price(input: number, output: number): ModelPrice {
  return { input, output, cacheRead: input * 0.1, cacheWrite: input * 1.25 };
}

export const MODEL_PRICES: Readonly<Record<string, ModelPrice>> = {
  'claude-haiku-5-5': price(0.1, 0.5),
  'claude-sonnet-5-5': price(2, 10),
};

/** Для неизвестной модели (например, подставленной через LLM_MODEL_*) считаем по самой дорогой цене: лучше перестраховаться. */
const FALLBACK_PRICE: ModelPrice = price(
  Math.max(...Object.values(MODEL_PRICES).map((p) => p.input)),
  Math.max(...Object.values(MODEL_PRICES).map((p) => p.output)),
);

export function getPrice(model: string): ModelPrice {
  return MODEL_PRICES[model] ?? FALLBACK_PRICE;
}

/** Стоимость генерации в USD по usage ответа API. */
export function costUsd(model: string, usage: LlmUsage): number {
  const p = getPrice(model);
  return (
    (usage.inputTokens * p.input +
      usage.outputTokens * p.output +
      usage.cacheReadTokens * p.cacheRead +
      usage.cacheWriteTokens * p.cacheWrite) /
    1_000_000
  );
}

export type SpendBucket = 'free' | 'paid' | 'service';

/**
 * Служебная строка в llm_spend_daily: «алерт за этот день уже отправлен» (docs/data-model.md).
 * Стоимость и вызовы 0, на суммы не влияет.
 */
const ALERT_SENTINEL_BUCKET = 'alert_sent';

/** Дата по UTC, как граница суток для потолков (docs/business-processes.md раздел 3). */
export function utcDay(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export interface AlertOptions {
  thresholdUsd: number;
  /** Обычно `(text) => notifyAdmins(deps, text)`. Возвращает число доставок. */
  notify: (text: string) => Promise<number>;
}

export async function recordSpend(
  db: Db,
  bucket: SpendBucket,
  cost: number,
  opts: { now?: Date; alert?: AlertOptions } = {},
): Promise<void> {
  const now = opts.now ?? new Date();
  const day = utcDay(now);
  const amount = cost.toFixed(6);
  await db
    .insert(llmSpendDaily)
    .values({ day, bucket, costUsd: amount, calls: 1 })
    .onConflictDoUpdate({
      target: [llmSpendDaily.day, llmSpendDaily.bucket],
      set: {
        costUsd: sql`${llmSpendDaily.costUsd} + ${amount}::numeric`,
        calls: sql`${llmSpendDaily.calls} + 1`,
      },
    });
  if (opts.alert) await alertIfOverTotal(db, opts.alert, now);
}

async function sumCost(db: Db, day: string, bucket?: string): Promise<number> {
  const where = bucket
    ? and(eq(llmSpendDaily.day, day), eq(llmSpendDaily.bucket, bucket))
    : eq(llmSpendDaily.day, day);
  const [row] = await db
    .select({ total: sql<string>`coalesce(sum(${llmSpendDaily.costUsd}), 0)` })
    .from(llmSpendDaily)
    .where(where);
  return Number(row?.total ?? 0);
}

export function spentToday(db: Db, bucket?: SpendBucket, now: Date = new Date()): Promise<number> {
  return sumCost(db, utcDay(now), bucket);
}

/** Можно ли делать бесплатную LLM-генерацию: расход бесплатного bucket за сутки (UTC) ниже потолка. */
export async function canSpendFree(db: Db, capUsd: number, now: Date = new Date()): Promise<boolean> {
  return (await sumCost(db, utcDay(now), 'free')) < capUsd;
}

/**
 * Если общий расход за сутки достиг порога, шлёт алерт ровно один раз за сутки.
 * «Один раз» гарантирует вставка служебной строки с `ON CONFLICT DO NOTHING` (работает и при гонке).
 * Если `notify` никому не доставил (0) или упал, служебная строка снимается, и следующий
 * `recordSpend` попробует снова: алерт не теряется.
 * Возвращает true, если алерт доставлен в этом вызове.
 */
export async function alertIfOverTotal(
  db: Db,
  alert: AlertOptions,
  now: Date = new Date(),
): Promise<boolean> {
  if (alert.thresholdUsd <= 0) return false;
  const day = utcDay(now);
  const total = await sumCost(db, day);
  if (total < alert.thresholdUsd) return false;
  const inserted = await db
    .insert(llmSpendDaily)
    .values({ day, bucket: ALERT_SENTINEL_BUCKET, costUsd: '0', calls: 0 })
    .onConflictDoNothing()
    .returning({ day: llmSpendDaily.day });
  if (inserted.length === 0) return false;
  const releaseFlag = () =>
    db
      .delete(llmSpendDaily)
      .where(and(eq(llmSpendDaily.day, day), eq(llmSpendDaily.bucket, ALERT_SENTINEL_BUCKET)));
  let delivered: number;
  try {
    delivered = await alert.notify(
      `LLM: расход за ${day} (UTC) уже $${total.toFixed(2)}, порог алерта $${alert.thresholdUsd.toFixed(2)}.`,
    );
  } catch (err) {
    await releaseFlag();
    throw err;
  }
  if (delivered > 0) return true;
  await releaseFlag();
  return false;
}
