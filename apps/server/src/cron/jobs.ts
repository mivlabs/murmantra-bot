import type { Db } from '../db/client';
import type { ReadingBus } from '../modules/readings/bus';
import { afterSweep, sweepStuck } from '../modules/readings/sweeper';
import { LOCK_KEYS, runLocked, type CronJob } from './index';

/** Каждые 5 минут: зависшие pending/generating > 3 мин → failed + возврат кредита. */
export function sweeperJob(deps: {
  db: Db;
  bus: ReadingBus;
  notify: (text: string) => Promise<number>;
}): CronJob {
  return {
    name: 'sweeper',
    schedule: '*/5 * * * *',
    run: async () => {
      const res = await runLocked(deps.db, LOCK_KEYS.sweeper, (tx) => sweepStuck(tx));
      if (res.ran) await afterSweep(res.result, deps);
    },
  };
}
