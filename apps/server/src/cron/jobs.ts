import type { Db } from '../db/client';
import type { Logger } from '../logger';
import { computeDailyReport, formatDailyReport } from '../modules/analytics/stats';
import { expireOrders } from '../modules/payments/payments';
import { runPush, type PushApi } from '../modules/push/push';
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

/**
 * Каждые 15 минут (:00, :15, :30, :45 UTC): утренние пуши тем, у кого сейчас окно
 * `[push_hour:00, push_hour:15)` по местному времени (docs/business-processes.md 2.10).
 * Окно считается от момента тика, округлённого вниз до 15 минут: опоздавший тик не сдвигает окно.
 */
export function pushJob(deps: {
  db: Db;
  api: PushApi;
  logger: Logger;
  notify: (text: string) => Promise<number>;
  now?: () => Date;
}): CronJob {
  return {
    name: 'push',
    schedule: '*/15 * * * *',
    run: async () => {
      const now = deps.now?.() ?? new Date();
      const tick = new Date(Math.floor(now.getTime() / 900_000) * 900_000);
      await runPush(
        {
          db: deps.db,
          api: deps.api,
          logger: deps.logger,
          notify: deps.notify,
          lock: (fn) => runLocked(deps.db, LOCK_KEYS.push, fn),
        },
        tick,
      );
    },
  };
}

/**
 * Каждый день в 10:00 МСК (07:00 UTC): отчёт админам за вчера. Считается под advisory-lock,
 * отправка после коммита. Если доставки не было ни одному админу, только лог: повтор не делаем.
 */
export function dailyReportJob(deps: {
  db: Db;
  logger: Logger;
  notify: (text: string) => Promise<number>;
  now?: () => Date;
}): CronJob {
  return {
    name: 'daily-report',
    schedule: '0 7 * * *',
    run: async () => {
      const now = deps.now?.() ?? new Date();
      const res = await runLocked(deps.db, LOCK_KEYS.dailyReport, (tx) =>
        computeDailyReport(tx, now),
      );
      if (!res.ran) return;
      const delivered = await deps.notify(formatDailyReport(res.result));
      if (delivered === 0) deps.logger.warn({ day: res.result.day }, 'daily report not delivered');
    },
  };
}
