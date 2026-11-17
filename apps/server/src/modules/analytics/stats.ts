import { sql } from 'drizzle-orm';
import type { DbOrTx } from '../../db/client';

/**
 * Метрики MVP для `/stats`, `/spend` и ежедневного отчёта (docs/tz-mvp.md 1,
 * docs/business-processes.md 4). Те же запросы, что в docs/analytics.sql, в упрощённом виде.
 *
 * Сутки считаются по Москве (отчёт приходит в 10:00 МСК). Исключение: расходы LLM лежат в
 * `llm_spend_daily` по суткам UTC (так их копит llm/spend.ts), поэтому день расходов сдвинут на 3 ч.
 * Удалённые через /deleteme в когорту не входят: их события и readings удалены.
 */

/** Цели MVP (docs/tz-mvp.md 1), доли. */
export const MVP_TARGETS = {
  activation: 0.6,
  d1: 0.25,
  payers: 0.03,
  share: 0.1,
} as const;

/** Результаты `share_*`, которые считаем «поделилась» (не отмена и не «не поддерживается»). */
export const SHARE_DONE_RESULTS = ['opened', 'fallback', 'shared', 'copied'] as const;

const MSK_OFFSET_MS = 3 * 60 * 60 * 1000; // Москва UTC+3 без перехода на летнее время

/** Календарная дата по Москве, `YYYY-MM-DD`. */
export function mskDate(d: Date): string {
  return new Date(d.getTime() + MSK_OFFSET_MS).toISOString().slice(0, 10);
}

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export interface SourceRow {
  source: string;
  users: number;
  activated: number;
  payers: number;
}

export interface Stats {
  /** Первый и последний день периода (МСК), включительно. */
  from: string;
  to: string;
  /** Пришли впервые за период (когорта). */
  newUsers: number;
  onboarded: number;
  /** Получили бесплатный результат (готовый бесплатный reading или `free_result_viewed`). */
  activated: number;
  /** D1: из когорты, у кого следующий день уже прошёл, сколько открыли приложение на следующий день. */
  d1Eligible: number;
  d1Returned: number;
  d7Eligible: number;
  d7Returned: number;
  /** Из активированных когорты: оплатили хотя бы раз (не возвращённый платёж). */
  payers: number;
  /** Из активированных когорты: поделились карточкой. */
  sharers: number;
  /** По всем пользователям за период: оплаченные (без возвратов) платежи и Stars. */
  payments: number;
  revenueStars: number;
  /** Расходы LLM за те же даты (сутки UTC), без служебной строки `alert_sent`. */
  spendUsd: number;
  /** Упавшие генерации (`reading_failed`). */
  failedReadings: number;
  sources: SourceRow[];
}

const num = (v: unknown): number => (v === null || v === undefined ? 0 : Number(v));

const SOURCE_EXPR = sql`case
  when u.start_param is null then 'direct'
  when starts_with(u.start_param, 'ref_') then 'ref'
  when starts_with(u.start_param, 'compat_') then 'compat'
  when starts_with(u.start_param, 'pair_') then 'compat'
  when starts_with(u.start_param, 'push_') then 'push'
  when starts_with(u.start_param, 'src_') then left(u.start_param, 64)
  else 'other' end`;

/**
 * Метрики за дни `[from, to]` по Москве. `today` (тоже МСК) нужен для D1/D7: в них входят только
 * те, у кого нужный день уже закончился.
 */
export async function computeStats(
  db: DbOrTx,
  range: { from: string; to: string; today: string },
): Promise<Stats> {
  const { from, to, today } = range;
  const shareDone = sql.join(
    SHARE_DONE_RESULTS.map((r) => sql`${r}`),
    sql`, `,
  );
  const cohort = sql`
    cohort as (
      select u.id, (u.created_at at time zone 'Europe/Moscow')::date as d0, u.onboarded_at,
             ${SOURCE_EXPR} as source
      from users u
      where u.deleted_at is null
        and u.created_at >= (${from}::date)::timestamp at time zone 'Europe/Moscow'
        and u.created_at < (${to}::date + 1)::timestamp at time zone 'Europe/Moscow'
    ),
    flags as (
      select c.*,
        (exists (select 1 from readings r where r.user_id = c.id and r.source = 'free'
                   and r.status = 'done' and r.kind <> 'horary')
         or exists (select 1 from events e where e.user_id = c.id
                      and e.name = 'free_result_viewed')) as activated,
        exists (select 1 from payments p where p.user_id = c.id and p.status = 'paid') as payer,
        exists (select 1 from events e where e.user_id = c.id
                  and e.name in ('share_story', 'share_message')
                  and e.props->>'result' in (${shareDone})) as sharer,
        exists (select 1 from events e where e.user_id = c.id and e.name = 'app_opened'
                  and (e.ts at time zone 'Europe/Moscow')::date = c.d0 + 1) as d1,
        exists (select 1 from events e where e.user_id = c.id and e.name = 'app_opened'
                  and (e.ts at time zone 'Europe/Moscow')::date = c.d0 + 7) as d7
      from cohort c
    )`;

  const [main] = await db.execute<Record<string, unknown>>(sql`
    with ${cohort}
    select
      count(*) as new_users,
      count(*) filter (where onboarded_at is not null) as onboarded,
      count(*) filter (where activated) as activated,
      count(*) filter (where d0 + 1 < ${today}::date) as d1_eligible,
      count(*) filter (where d0 + 1 < ${today}::date and d1) as d1_returned,
      count(*) filter (where d0 + 7 < ${today}::date) as d7_eligible,
      count(*) filter (where d0 + 7 < ${today}::date and d7) as d7_returned,
      count(*) filter (where activated and payer) as payers,
      count(*) filter (where activated and sharer) as sharers,
      (select count(*) from payments p
         where p.status = 'paid'
           and p.created_at >= (${from}::date)::timestamp at time zone 'Europe/Moscow'
           and p.created_at < (${to}::date + 1)::timestamp at time zone 'Europe/Moscow')
        as payments,
      (select coalesce(sum(p.stars), 0) from payments p
         where p.status = 'paid'
           and p.created_at >= (${from}::date)::timestamp at time zone 'Europe/Moscow'
           and p.created_at < (${to}::date + 1)::timestamp at time zone 'Europe/Moscow')
        as revenue,
      (select coalesce(sum(s.cost_usd), 0) from llm_spend_daily s
         where s.day between ${from}::date and ${to}::date and s.bucket <> 'alert_sent')
        as spend,
      (select count(*) from events e
         where e.name = 'reading_failed'
           and e.ts >= (${from}::date)::timestamp at time zone 'Europe/Moscow'
           and e.ts < (${to}::date + 1)::timestamp at time zone 'Europe/Moscow')
        as failed
    from flags
  `);

  const sources = await db.execute<Record<string, unknown>>(sql`
    with ${cohort}
    select source, count(*) as users,
      count(*) filter (where activated) as activated,
      count(*) filter (where activated and payer) as payers
    from flags
    group by source
    order by count(*) desc, source
  `);

  const m = main ?? {};
  return {
    from,
    to,
    newUsers: num(m.new_users),
    onboarded: num(m.onboarded),
    activated: num(m.activated),
    d1Eligible: num(m.d1_eligible),
    d1Returned: num(m.d1_returned),
    d7Eligible: num(m.d7_eligible),
    d7Returned: num(m.d7_returned),
    payers: num(m.payers),
    sharers: num(m.sharers),
    payments: num(m.payments),
    revenueStars: num(m.revenue),
    spendUsd: num(m.spend),
    failedReadings: num(m.failed),
    sources: sources.map((r) => ({
      source: String(r.source),
      users: num(r.users),
      activated: num(r.activated),
      payers: num(r.payers),
    })),
  };
}

/** Последние `days` дней по Москве, включая сегодняшний. */
export function statsRange(days: number, now: Date): { from: string; to: string; today: string } {
  const today = mskDate(now);
  return { from: addDays(today, -(days - 1)), to: today, today };
}

const pct = (n: number, d: number) => (d > 0 ? `${((n / d) * 100).toFixed(1)}%` : '—');
const mark = (n: number, d: number, target: number) =>
  d > 0 ? (n / d >= target ? ' ✓' : ' ✗') : '';
const target = (t: number) => `цель ≥ ${Math.round(t * 100)}%`;
const usd = (v: number) => `$${v.toFixed(2)}`;
const ddmm = (day: string) => `${day.slice(8, 10)}.${day.slice(5, 7)}`;

export function formatStats(s: Stats, days: number): string {
  const lines = [
    `Статистика за ${days} дн. (${ddmm(s.from)}–${ddmm(s.to)}, МСК)`,
    '',
    `Пришли: ${s.newUsers}`,
    `Онбординг: ${s.onboarded} (${pct(s.onboarded, s.newUsers)})`,
    `Активация: ${s.activated} (${pct(s.activated, s.newUsers)}), ${target(MVP_TARGETS.activation)}${mark(s.activated, s.newUsers, MVP_TARGETS.activation)}`,
    `D1: ${s.d1Returned} из ${s.d1Eligible} (${pct(s.d1Returned, s.d1Eligible)}), ${target(MVP_TARGETS.d1)}${mark(s.d1Returned, s.d1Eligible, MVP_TARGETS.d1)}`,
    `D7: ${s.d7Returned} из ${s.d7Eligible} (${pct(s.d7Returned, s.d7Eligible)})`,
    `Платящие: ${s.payers} из ${s.activated} активированных (${pct(s.payers, s.activated)}), ${target(MVP_TARGETS.payers)}${mark(s.payers, s.activated, MVP_TARGETS.payers)}`,
    `Шеринг: ${s.sharers} из ${s.activated} (${pct(s.sharers, s.activated)}), ${target(MVP_TARGETS.share)}${mark(s.sharers, s.activated, MVP_TARGETS.share)}`,
    '',
    `Выручка: ${s.revenueStars} ⭐ (${s.payments} платежей)`,
    `Расходы LLM: ${usd(s.spendUsd)}`,
    `Ошибки генерации: ${s.failedReadings}`,
  ];
  if (s.sources.length > 0) {
    lines.push('', 'Источники (пришли → активированы → платят):');
    for (const r of s.sources)
      lines.push(`• ${r.source}: ${r.users} → ${r.activated} → ${r.payers}`);
  }
  return lines.join('\n');
}

export interface SpendDay {
  day: string;
  free: number;
  paid: number;
  service: number;
  calls: number;
}

/** Расходы LLM по дням UTC за последние `days` дней (включая сегодня), по bucket. */
export async function computeSpend(db: DbOrTx, days: number, now: Date): Promise<SpendDay[]> {
  const today = now.toISOString().slice(0, 10);
  const from = addDays(today, -(days - 1));
  const rows = await db.execute<Record<string, unknown>>(sql`
    select day::text as day,
      coalesce(sum(cost_usd) filter (where bucket = 'free'), 0) as free,
      coalesce(sum(cost_usd) filter (where bucket = 'paid'), 0) as paid,
      coalesce(sum(cost_usd) filter (where bucket = 'service'), 0) as service,
      coalesce(sum(calls) filter (where bucket <> 'alert_sent'), 0) as calls
    from llm_spend_daily
    where day between ${from}::date and ${today}::date
    group by day
    order by day desc
  `);
  return rows.map((r) => ({
    day: String(r.day),
    free: num(r.free),
    paid: num(r.paid),
    service: num(r.service),
    calls: num(r.calls),
  }));
}

export function formatSpend(rows: readonly SpendDay[], days: number): string {
  if (rows.length === 0) return `Расходов LLM за ${days} дн. нет.`;
  const total = rows.reduce((a, r) => a + r.free + r.paid + r.service, 0);
  return [
    `Расходы LLM за ${days} дн. (сутки UTC): ${usd(total)}`,
    '',
    ...rows.map(
      (r) =>
        `${ddmm(r.day)}: ${usd(r.free + r.paid + r.service)} ` +
        `(бесплатные ${usd(r.free)}, платные ${usd(r.paid)}, служебные ${usd(r.service)}; ${r.calls} вызовов)`,
    ),
  ].join('\n');
}

export interface DailyReport {
  day: string;
  newUsers: number;
  activated: number;
  /** Разные пользовательницы с оплатой за день (любой когорты). */
  payers: number;
  revenueStars: number;
  spendUsd: number;
  failedReadings: number;
}

/** Отчёт за вчера (МСК) для админа: 10:00 МСК, cron. */
export async function computeDailyReport(db: DbOrTx, now: Date): Promise<DailyReport> {
  const day = addDays(mskDate(now), -1);
  const s = await computeStats(db, { from: day, to: day, today: mskDate(now) });
  const [p] = await db.execute<Record<string, unknown>>(sql`
    select count(distinct user_id) as payers from payments
    where status = 'paid'
      and created_at >= (${day}::date)::timestamp at time zone 'Europe/Moscow'
      and created_at < (${day}::date + 1)::timestamp at time zone 'Europe/Moscow'
  `);
  return {
    day,
    newUsers: s.newUsers,
    activated: s.activated,
    payers: num(p?.payers),
    revenueStars: s.revenueStars,
    spendUsd: s.spendUsd,
    failedReadings: s.failedReadings,
  };
}

export function formatDailyReport(r: DailyReport): string {
  return [
    `Отчёт за ${ddmm(r.day)} (МСК)`,
    `Новые: ${r.newUsers}`,
    `Активированы: ${r.activated} (${pct(r.activated, r.newUsers)})`,
    `Платящие: ${r.payers}`,
    `Выручка: ${r.revenueStars} ⭐`,
    `Расходы LLM: ${usd(r.spendUsd)}`,
    `Ошибки генерации: ${r.failedReadings}`,
  ].join('\n');
}
