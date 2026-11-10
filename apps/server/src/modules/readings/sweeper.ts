import { and, inArray, sql } from 'drizzle-orm';
import type { DbOrTx } from '../../db/client';
import { readings } from '../../db/schema';
import { refundForFailed } from '../credits/credits';
import { recordEvent } from '../events/events';
import type { ReadingBus } from './bus';
import { ACTIVE_STATUSES } from './readings';

/**
 * Зависшей считаем генерацию, которая в pending/generating дольше 3 минут (docs/architecture.md
 * раздел 3). Отсчёт от начала текущей попытки: `started_at` после retry, иначе `created_at`.
 */
export const STUCK_AFTER_MS = 3 * 60_000;

export interface SweptReading {
  id: string;
  userId: number;
  kind: string;
  source: string;
  refunded: number;
}

/**
 * Закрывает зависшие генерации: `failed` + возврат кредита, в одной транзакции.
 * Runner сохраняет результат только из `generating`, поэтому поздний ответ LLM не перезапишет `failed`.
 */
export async function sweepStuck(
  db: DbOrTx,
  opts: { now?: Date; olderThanMs?: number } = {},
): Promise<SweptReading[]> {
  const now = opts.now ?? new Date();
  const border = new Date(now.getTime() - (opts.olderThanMs ?? STUCK_AFTER_MS));
  return db.transaction(async (tx) => {
    const rows = await tx
      .update(readings)
      .set({ status: 'failed', completedAt: now })
      .where(
        and(
          inArray(readings.status, [...ACTIVE_STATUSES]),
          // после retry отсчёт от started_at, иначе от created_at
          sql`coalesce(${readings.startedAt}, ${readings.createdAt}) < ${border.toISOString()}::timestamptz`,
        ),
      )
      .returning({
        id: readings.id,
        userId: readings.userId,
        kind: readings.kind,
        source: readings.source,
      });
    const out: SweptReading[] = [];
    for (const r of rows) {
      const refunded = await refundForFailed(tx, r.id);
      await recordEvent(tx, r.userId, 'reading_failed', { kind: r.kind, code: 'stuck' });
      out.push({ ...r, refunded });
    }
    return out;
  });
}

/** После коммита: закрыть SSE-подписчиков и сообщить админам. */
export async function afterSweep(
  swept: readonly SweptReading[],
  deps: { bus: ReadingBus; notify: (text: string) => Promise<number> },
): Promise<void> {
  if (swept.length === 0) return;
  for (const r of swept) deps.bus.fail(r.id, r.source);
  const refunded = swept.reduce((s, r) => s + r.refunded, 0);
  const ids = swept
    .slice(0, 10)
    .map((r) => `${r.kind} ${r.id}`)
    .join('\n');
  try {
    await deps.notify(
      `Sweeper: закрыто зависших генераций ${swept.length}, кредитов возвращено ${refunded}.\n${ids}`,
    );
  } catch {
    // алерт не должен ронять cron
  }
}
