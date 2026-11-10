import type { Db } from '../db/client';
import type { Logger } from '../logger';
import { expireOrders } from '../modules/payments/payments';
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

/** Раз в сутки (03:00 UTC): неоплаченные orders старше 24 ч → expired. */
export function expireOrdersJob(deps: { db: Db; logger: Logger }): CronJob {
  return {
    name: 'expire-orders',
    schedule: '0 3 * * *',
    run: async () => {
      const res = await runLocked(deps.db, LOCK_KEYS.expireOrders, (tx) => expireOrders(tx));
      if (res.ran && res.result > 0) deps.logger.info({ expired: res.result }, 'orders expired');
    },
  };
}
