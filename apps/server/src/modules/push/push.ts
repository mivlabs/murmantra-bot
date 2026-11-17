import { PUSH_START_PREFIX } from '@ezokot/contracts';
import { buildAlmanac, moonEventMoments, type Almanac } from '@ezokot/core';
import { eq, sql } from 'drizzle-orm';
import type { Db, DbOrTx, Tx } from '../../db/client';
import { events, users } from '../../db/schema';
import type { Logger } from '../../logger';
import { serverEventRow, track } from '../analytics/events';
import { PUSH_BIG_RUN_THRESHOLD, PUSH_BIG_RUN_WARNING, PUSH_BUTTON, pushMessage } from './texts';

/**
 * Утренние пуши (docs/business-processes.md 2.10, реконцепт «Личный альманах»). Не больше одного
 * нетранзакционного в сутки, в час `push_hour` (8–12 по местному времени). Прогон раз в 15 минут:
 * 1) под advisory-lock пачками «забираем» получательниц: одним UPDATE ставим `last_push_on`
 *    на локальную дату ДО отправки (падение посреди рассылки не даст дубля, второй тик и второй
 *    процесс их уже не выберут);
 * 2) шлём очередью не быстрее 25 сообщений/с, на 429 ждём `retry_after`, на 403 выключаем пуши.
 *
 * Адаптивная частота (`users.push_mode`): три утренних листка подряд без захода в приложение →
 * `quiet` (только воскресенья и события неба); четыре пуша тихого режима без захода → `off`.
 * Любой заход (`markVisit` в `/auth`) возвращает `daily`. Заблокированный бот хуже пропущенного дня.
 */

export const PUSH_MODES = ['daily', 'quiet', 'off'] as const;
export type PushMode = (typeof PUSH_MODES)[number];
/** Сколько пушей подряд без захода переводит в следующий режим. */
export const QUIET_AFTER_MISSED = 3;
export const OFF_AFTER_MISSED = 4;

/** Сколько строк забирает один UPDATE. */
export const CLAIM_BATCH = 1000;
/** Сообщений в секунду (лимит Telegram на рассылку ~30/с, берём с запасом). */
export const PUSH_RATE_PER_SEC = 25;
/** Попыток на одно сообщение при 429. */
const MAX_ATTEMPTS = 3;
/** Дольше этого на 429 не ждём: сообщение пропускаем (пуш сегодня уже «забран»). */
const MAX_RETRY_AFTER_SEC = 60;

export type PushResult =
  | { ok: true }
  | { ok: false; reason: 'blocked' }
  | { ok: false; reason: 'rate_limited'; retryAfterSec: number }
  | { ok: false; reason: 'error' };

/** Bot API за интерфейсом: в проде `bot.api.sendMessage` с кнопкой web_app, в тестах фейк. */
export interface PushApi {
  send(
    userId: number,
    text: string,
    button: { text: string; startParam: string },
  ): Promise<PushResult>;
}

export interface Claimed {
  userId: number;
  /** Локальная дата получательницы `YYYY-MM-DD`, на которую забран пуш. */
  localDate: string;
  /** Её часовой пояс: событие неба считается в нём. */
  tz: string;
}

/**
 * Моменты событий неба (новолуние, полнолуние) вокруг `now`. Событие принадлежит той местной дате,
 * на которую приходится его момент, поэтому в SQL сравниваем `(момент at time zone tz)::date` с
 * местной датой получательницы: во Владивостоке событие может быть уже завтрашним.
 */
export function eventMomentsAround(now: Date): Date[] {
  return moonEventMoments(now, 2).map((e) => e.at);
}

/**
 * Условие «пора слать»: пуши включены, онбординг пройден, бот не заблокирован, аккаунт не удалён,
 * локальное время в окне `[push_hour:00, push_hour:15)` и сегодня (локально) пуша ещё не было.
 * Режим: `daily` каждый день, `quiet` только в красные дни (воскресенье, событие неба), `off` никогда.
 */
function dueWhere(now: Date) {
  const local = sql`(${now.toISOString()}::timestamptz at time zone ${users.tz})`;
  const events = eventMomentsAround(now);
  const eventDay =
    events.length > 0
      ? sql`(${local})::date in (${sql.join(
          events.map(
            (at) => sql`(${at.toISOString()}::timestamptz at time zone ${users.tz})::date`,
          ),
          sql`, `,
        )})`
      : sql`false`;
  return sql`${users.pushEnabled}
    and (${users.pushMode} = 'daily'
      or (${users.pushMode} = 'quiet' and (extract(dow from ${local}) = 0 or ${eventDay})))
    and ${users.onboardedAt} is not null
    and ${users.blockedAt} is null
    and ${users.deletedAt} is null
    and extract(hour from ${local}) = ${users.pushHour}
    and extract(minute from ${local}) < 15
    and ${users.lastPushOn} is distinct from (${local})::date`;
}

/** Сколько получательниц сейчас в окне (без побочных эффектов). */
export async function countDue(db: DbOrTx, now: Date): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(users)
    .where(dueWhere(now));
  return row?.n ?? 0;
}

/**
 * Забирает до `limit` получательниц: ставит им `last_push_on` = локальная дата и возвращает их.
 * `for update skip locked`: параллельный прогон (второй процесс без блокировки) не заберёт тех же.
 */
export async function claimDue(db: DbOrTx, now: Date, limit = CLAIM_BATCH): Promise<Claimed[]> {
  const rows = await db.execute<{ id: string | number; local_date: string; tz: string }>(sql`
    with due as (
      select ${users.id} as id from ${users}
      where ${dueWhere(now)}
      order by ${users.id}
      limit ${limit}
      for update skip locked
    )
    update ${users} set last_push_on = (${now.toISOString()}::timestamptz at time zone ${users.tz})::date
    from due where ${users.id} = due.id
    returning ${users.id} as id, ${users.lastPushOn}::text as local_date, ${users.tz} as tz`);
  return rows
    .map((r) => ({ userId: Number(r.id), localDate: r.local_date, tz: r.tz }))
    .sort((a, b) => a.userId - b.userId);
}

/** `push_<yyyymmdd>` по локальной дате. */
export const pushStartParam = (localDate: string) =>
  `${PUSH_START_PREFIX}${localDate.replaceAll('-', '')}`;

export interface PushDeps {
  db: Db;
  api: PushApi;
  logger: Logger;
  /** Сообщение админам (порог > 5000 за прогон). */
  notify: (text: string) => Promise<number>;
  /** Тесты подменяют: пауза между сообщениями и ожидание retry_after. */
  sleep?: (ms: number) => Promise<void>;
  /** Монотонные часы в мс для темпа отправки. */
  clock?: () => number;
  ratePerSec?: number;
  /** Блокировка прогона (cron: advisory-lock); по умолчанию просто транзакция. */
  lock?: <T>(fn: (tx: Tx) => Promise<T>) => Promise<{ ran: true; result: T } | { ran: false }>;
}

export interface PushRunStats {
  ran: boolean;
  selected: number;
  sent: number;
  blocked: number;
  failed: number;
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** Отдаём event loop между пачками (HTTP и бот не ждут конца рассылки). */
const yieldLoop = () => new Promise<void>((r) => setImmediate(r));

/** Один прогон рассылки на момент `now` (момент тика: окно считается от него, а не от часов). */
export async function runPush(deps: PushDeps, now: Date): Promise<PushRunStats> {
  const lock =
    deps.lock ??
    (async <T>(fn: (tx: Tx) => Promise<T>) => ({
      ran: true as const,
      result: await deps.db.transaction(fn),
    }));
  const claimed = await lock(async (tx) => {
    const total = await countDue(tx, now);
    const out: Claimed[] = [];
    if (total === 0) return { total, out };
    for (;;) {
      const batch = await claimDue(tx, now, CLAIM_BATCH);
      out.push(...batch);
      if (batch.length < CLAIM_BATCH) break;
      await yieldLoop();
    }
    return { total, out };
  });
  const stats: PushRunStats = { ran: claimed.ran, selected: 0, sent: 0, blocked: 0, failed: 0 };
  if (!claimed.ran) return stats;
  const list = claimed.result.out;
  stats.selected = list.length;
  if (list.length === 0) return stats;

  if (list.length > PUSH_BIG_RUN_THRESHOLD) {
    deps.logger.warn({ selected: list.length }, 'push: big run');
    await deps.notify(PUSH_BIG_RUN_WARNING(list.length)).catch(() => 0);
  }

  const sleep = deps.sleep ?? defaultSleep;
  const clock = deps.clock ?? (() => performance.now());
  const interval = 1000 / (deps.ratePerSec ?? PUSH_RATE_PER_SEC);
  let nextAt = clock();

  // Альманах считает небо: один раз на дату и пояс, а не на каждую получательницу.
  const almanacs = new Map<string, Almanac>();
  const almanacFor = (date: string, tz: string): Almanac => {
    const key = `${date}|${tz}`;
    let a = almanacs.get(key);
    if (!a) {
      a = buildAlmanac(date, { tz });
      almanacs.set(key, a);
    }
    return a;
  };

  const SEND_BATCH = 500;
  for (let i = 0; i < list.length; i += SEND_BATCH) {
    const batch = list.slice(i, i + SEND_BATCH);
    const sent: { userId: number; template: number; date: string }[] = [];
    const blocked: number[] = [];
    for (const c of batch) {
      const { template, text } = pushMessage(c.userId, almanacFor(c.localDate, c.tz));
      const button = { text: PUSH_BUTTON, startParam: pushStartParam(c.localDate) };
      let result: PushResult = { ok: false, reason: 'error' };
      for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
        const wait = nextAt - clock();
        if (wait > 0) await sleep(wait);
        nextAt = Math.max(nextAt, clock()) + interval;
        result = await deps.api
          .send(c.userId, text, button)
          .catch((): PushResult => ({ ok: false, reason: 'error' }));
        if (result.ok || result.reason !== 'rate_limited') break;
        const retryAfter = Math.min(Math.max(result.retryAfterSec, 1), MAX_RETRY_AFTER_SEC);
        deps.logger.warn({ userId: c.userId, retryAfter }, 'push: 429');
        // Пауза для всей очереди: следующий запрос (и повтор, и другой адресат) не раньше.
        nextAt = clock() + retryAfter * 1000;
      }
      if (result.ok) sent.push({ userId: c.userId, template, date: c.localDate });
      else if (result.reason === 'blocked') blocked.push(c.userId);
      else stats.failed++;
    }
    await recordBatch(deps.db, sent, blocked);
    stats.sent += sent.length;
    stats.blocked += blocked.length;
    await yieldLoop();
  }
  deps.logger.info(stats, 'push run done');
  return stats;
}

async function recordBatch(
  db: Db,
  sent: readonly { userId: number; template: number; date: string }[],
  blocked: readonly number[],
): Promise<void> {
  if (sent.length === 0 && blocked.length === 0) return;
  await db.transaction(async (tx) => {
    if (sent.length > 0) {
      await tx
        .insert(events)
        .values(
          sent.map((s) =>
            serverEventRow(s.userId, 'push_sent', { template: s.template, date: s.date }),
          ),
        );
    }
    if (sent.length > 0) {
      // Счётчик пропусков и переход режима одним UPDATE; кто сменил режим, тем событие.
      const ids = sql.join(
        sent.map((s) => sql`${s.userId}`),
        sql`, `,
      );
      const changed = await tx.execute<{ id: string | number; mode: string; prev: string }>(sql`
        with old as (
          select ${users.id} as id, ${users.pushMode} as mode, ${users.pushMissed} as missed
          from ${users} where ${users.id} in (${ids}) for update
        )
        update ${users} set
          push_missed = case
            when (old.mode = 'daily' and old.missed + 1 >= ${QUIET_AFTER_MISSED})
              or (old.mode = 'quiet' and old.missed + 1 >= ${OFF_AFTER_MISSED}) then 0
            else old.missed + 1 end,
          push_mode = case
            when old.mode = 'daily' and old.missed + 1 >= ${QUIET_AFTER_MISSED} then 'quiet'
            when old.mode = 'quiet' and old.missed + 1 >= ${OFF_AFTER_MISSED} then 'off'
            else old.mode end
        from old where ${users.id} = old.id
        returning ${users.id} as id, ${users.pushMode} as mode, old.mode as prev`);
      const moved = [...changed].filter((r) => r.mode !== r.prev);
      if (moved.length > 0) {
        await tx.insert(events).values(
          moved.map((r) =>
            serverEventRow(Number(r.id), 'push_mode_changed', {
              mode: r.mode === 'off' ? 'off' : 'quiet',
            }),
          ),
        );
      }
    }
    if (blocked.length > 0) {
      // 403: бот заблокирован. Пуши выключаем, пока она сама не вернётся (/start или настройки).
      const ids = sql.join(
        blocked.map((id) => sql`${id}`),
        sql`, `,
      );
      await tx
        .update(users)
        .set({ pushEnabled: false, blockedAt: sql`now()` })
        .where(sql`${users.id} in (${ids})`);
    }
  });
}

/**
 * Заход в приложение: возвращает ежедневный режим и обнуляет счётчик пропусков. Зовётся из
 * `/auth` с уже прочитанной строкой, так что обычный заход (режим daily, пропусков нет) в БД не пишет.
 */
export async function markVisit(
  db: Db,
  user: { id: number; pushMode: string; pushMissed: number },
): Promise<void> {
  if (user.pushMode === 'daily' && user.pushMissed === 0) return;
  await db.update(users).set({ pushMode: 'daily', pushMissed: 0 }).where(eq(users.id, user.id));
  if (user.pushMode !== 'daily') await track(db, user.id, 'push_mode_changed', { mode: 'daily' });
}

/** `/stop` и выключатель в настройках. */
export async function disablePush(db: DbOrTx, userId: number): Promise<void> {
  await db.update(users).set({ pushEnabled: false }).where(eq(users.id, userId));
}
