import { PUSH_START_PREFIX } from '@ezokot/contracts';
import { eq, inArray, sql } from 'drizzle-orm';
import type { Db, DbOrTx, Tx } from '../../db/client';
import { events, users } from '../../db/schema';
import type { Logger } from '../../logger';
import { serverEventRow } from '../analytics/events';
import { PUSH_BIG_RUN_THRESHOLD, PUSH_BIG_RUN_WARNING, PUSH_BUTTON, PUSH_TEMPLATES } from './texts';

/**
 * Утренние пуши (docs/business-processes.md 2.10). Прогон раз в 15 минут:
 * 1) под advisory-lock пачками «забираем» получательниц: одним UPDATE ставим `last_push_on`
 *    на локальную дату ДО отправки (падение посреди рассылки не даст дубля, второй тик и второй
 *    процесс их уже не выберут);
 * 2) шлём очередью не быстрее 25 сообщений/с, на 429 ждём `retry_after`, на 403 выключаем пуши.
 */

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
}

/**
 * Условие «пора слать»: пуши включены, онбординг пройден, бот не заблокирован, аккаунт не удалён,
 * локальное время в окне `[push_hour:00, push_hour:15)` и сегодня (локально) пуша ещё не было.
 */
function dueWhere(now: Date) {
  const local = sql`(${now.toISOString()}::timestamptz at time zone ${users.tz})`;
  return sql`${users.pushEnabled}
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
  const rows = await db.execute<{ id: string | number; local_date: string }>(sql`
    with due as (
      select ${users.id} as id from ${users}
      where ${dueWhere(now)}
      order by ${users.id}
      limit ${limit}
      for update skip locked
    )
    update ${users} set last_push_on = (${now.toISOString()}::timestamptz at time zone ${users.tz})::date
    from due where ${users.id} = due.id
    returning ${users.id} as id, ${users.lastPushOn}::text as local_date`);
  return rows
    .map((r) => ({ userId: Number(r.id), localDate: r.local_date }))
    .sort((a, b) => a.userId - b.userId);
}

/** Детерминированный шаблон: по дню и id, у одной получательницы два дня подряд не совпадают. */
export function pickTemplate(userId: number, localDate: string): number {
  const day = Math.floor(Date.parse(`${localDate}T00:00:00Z`) / 86_400_000);
  const n = PUSH_TEMPLATES.length;
  return (((day + userId) % n) + n) % n;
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

  const SEND_BATCH = 500;
  for (let i = 0; i < list.length; i += SEND_BATCH) {
    const batch = list.slice(i, i + SEND_BATCH);
    const sent: { userId: number; template: number; date: string }[] = [];
    const blocked: number[] = [];
    for (const c of batch) {
      const template = pickTemplate(c.userId, c.localDate);
      const text = PUSH_TEMPLATES[template]!;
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
    if (blocked.length > 0) {
      // 403: бот заблокирован. Пуши выключаем, пока она сама не вернётся (/start или настройки).
      await tx
        .update(users)
        .set({ pushEnabled: false, blockedAt: sql`now()` })
        .where(inArray(users.id, [...blocked]));
    }
  });
}

/** `/stop` и выключатель в настройках. */
export async function disablePush(db: DbOrTx, userId: number): Promise<void> {
  await db.update(users).set({ pushEnabled: false }).where(eq(users.id, userId));
}
