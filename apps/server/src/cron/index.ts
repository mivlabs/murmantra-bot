import { sql } from 'drizzle-orm';
import cron, { type ScheduledTask } from 'node-cron';
import type { Db, Tx } from '../db/client';
import type { Logger } from '../logger';

/**
 * Cron в том же процессе (docs/architecture.md раздел 3). Каждая задача выполняется под
 * `pg_try_advisory_xact_lock`: если параллельно жив второй процесс (например, во время деплоя),
 * задачу выполнит только один. Блокировка транзакционная, снимается сама на коммите.
 */

export const LOCK_KEYS = {
  sweeper: 9_000_001,
  expireOrders: 9_000_002,
  push: 9_000_003,
  dailyReport: 9_000_004,
} as const;

/** Выполняет `fn` внутри транзакции, если удалось взять advisory-lock; иначе `{ran: false}`. */
export async function runLocked<T>(
  db: Db,
  key: number,
  fn: (tx: Tx) => Promise<T>,
): Promise<{ ran: true; result: T } | { ran: false }> {
  return db.transaction(async (tx) => {
    const rows = await tx.execute<{ locked: boolean }>(
      sql`select pg_try_advisory_xact_lock(${key}) as locked`,
    );
    if (!rows[0]?.locked) return { ran: false as const };
    return { ran: true as const, result: await fn(tx) };
  });
}

export interface CronJob {
  name: string;
  /** Выражение node-cron, время по UTC. */
  schedule: string;
  run: () => Promise<void>;
}

export function startCron(jobs: readonly CronJob[], logger: Logger): { stop: () => Promise<void> } {
  const tasks: ScheduledTask[] = jobs.map((job) =>
    cron.schedule(
      job.schedule,
      async () => {
        try {
          await job.run();
        } catch (err) {
          logger.error(
            { job: job.name, err: err instanceof Error ? err.name : 'unknown' },
            'cron job failed',
          );
        }
      },
      { name: job.name, timezone: 'UTC', noOverlap: true },
    ),
  );
  return {
    stop: async () => {
      for (const t of tasks) await t.stop();
    },
  };
}
