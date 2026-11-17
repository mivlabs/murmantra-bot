-- Аналитика MVP (docs/business-processes.md 4, цели в docs/tz-mvp.md 1).
-- Запросы для ручного запуска в Railway Postgres (read-only). Параметры периода задаются в CTE
-- `params` в начале каждого запроса: дни по Москве, включительно.
-- Сутки по Москве: (ts at time zone 'Europe/Moscow')::date. Исключение: llm_spend_daily хранит сутки UTC.
-- Удалённые через /deleteme (users.deleted_at) из когорт исключены: их events и readings удалены.
-- Те же метрики в упрощённом виде считает бот: /stats [days], /spend, отчёт в 10:00 МСК
-- (apps/server/src/modules/analytics/stats.ts).

-- 1. Воронка за период: app_opened → onboarding_completed → free_result_viewed → paywall_shown
--    → payment_succeeded. Когорта: пришли впервые за период; шаг засчитан, если событие было
--    хоть раз (в любое время после прихода). «Активация» дополнительно засчитывается по готовому
--    бесплатному reading (события клиента могут не дойти).
with params as (
  select date '2026-11-01' as d_from, date '2026-11-14' as d_to
),
cohort as (
  select u.id
  from users u, params p
  where u.deleted_at is null
    and u.created_at >= p.d_from::timestamp at time zone 'Europe/Moscow'
    and u.created_at < (p.d_to + 1)::timestamp at time zone 'Europe/Moscow'
),
steps as (
  select c.id,
    exists (select 1 from events e where e.user_id = c.id and e.name = 'app_opened') as opened,
    exists (select 1 from events e where e.user_id = c.id and e.name = 'onboarding_completed') as onboarded,
    (exists (select 1 from events e where e.user_id = c.id and e.name = 'free_result_viewed')
     or exists (select 1 from readings r where r.user_id = c.id and r.source = 'free'
                  and r.status = 'done' and r.kind <> 'horary')) as activated,
    exists (select 1 from events e where e.user_id = c.id and e.name = 'paywall_shown') as paywall,
    exists (select 1 from events e where e.user_id = c.id and e.name = 'payment_succeeded') as paid
  from cohort c
)
select
  count(*)                                   as arrived,
  count(*) filter (where opened)             as app_opened,
  count(*) filter (where onboarded)          as onboarding_completed,
  count(*) filter (where activated)          as activated,
  round(100.0 * count(*) filter (where activated) / nullif(count(*), 0), 1) as activation_pct, -- цель ≥ 60
  count(*) filter (where paywall)            as paywall_shown,
  count(*) filter (where paid)               as paid,
  round(100.0 * count(*) filter (where paid and activated)
        / nullif(count(*) filter (where activated), 0), 1) as payers_of_activated_pct  -- цель ≥ 3
from steps;

-- 2. D1 / D7 по когортам дня первого входа (МСК). Вернулась = app_opened ровно на день 1 / 7.
--    Когорты, у которых нужный день ещё не закончился, показывают null.
with params as (
  select date '2026-11-01' as d_from, date '2026-11-14' as d_to,
         (now() at time zone 'Europe/Moscow')::date as today
),
cohort as (
  select u.id, (u.created_at at time zone 'Europe/Moscow')::date as d0
  from users u, params p
  where u.deleted_at is null
    and u.created_at >= p.d_from::timestamp at time zone 'Europe/Moscow'
    and u.created_at < (p.d_to + 1)::timestamp at time zone 'Europe/Moscow'
),
opens as (
  select distinct e.user_id, (e.ts at time zone 'Europe/Moscow')::date as d
  from events e where e.name = 'app_opened'
)
select c.d0 as cohort_day,
  count(*) as users,
  case when c.d0 + 1 < p.today then
    round(100.0 * count(*) filter (where exists (
      select 1 from opens o where o.user_id = c.id and o.d = c.d0 + 1)) / count(*), 1) end as d1_pct, -- цель ≥ 25
  case when c.d0 + 7 < p.today then
    round(100.0 * count(*) filter (where exists (
      select 1 from opens o where o.user_id = c.id and o.d = c.d0 + 7)) / count(*), 1) end as d7_pct
from cohort c, params p
group by c.d0, p.today
order by c.d0;

-- 3. Конверсия в платящих: из активированных за период, сколько оплатили (платёж не возвращён).
with params as (
  select date '2026-11-01' as d_from, date '2026-11-14' as d_to
),
activated as (
  select u.id
  from users u, params p
  where u.deleted_at is null
    and u.created_at >= p.d_from::timestamp at time zone 'Europe/Moscow'
    and u.created_at < (p.d_to + 1)::timestamp at time zone 'Europe/Moscow'
    and (exists (select 1 from readings r where r.user_id = u.id and r.source = 'free'
                   and r.status = 'done' and r.kind <> 'horary')
         or exists (select 1 from events e where e.user_id = u.id and e.name = 'free_result_viewed'))
)
select count(*) as activated,
  count(*) filter (where exists (
    select 1 from payments pm where pm.user_id = a.id and pm.status = 'paid')) as payers,
  round(100.0 * count(*) filter (where exists (
    select 1 from payments pm where pm.user_id = a.id and pm.status = 'paid'))
    / nullif(count(*), 0), 1) as payers_pct  -- цель ≥ 3
from activated a;

-- 4. Выручка в Stars по SKU за период (по дате платежа, все пользователи, включая удалённых:
--    payments хранятся обезличенно). Возвраты отдельной колонкой.
with params as (
  select date '2026-11-01' as d_from, date '2026-11-14' as d_to
)
select o.sku,
  count(*) filter (where pm.status = 'paid')                     as payments,
  coalesce(sum(pm.stars) filter (where pm.status = 'paid'), 0)   as stars,
  count(*) filter (where pm.status = 'refunded')                 as refunds,
  coalesce(sum(pm.stars) filter (where pm.status = 'refunded'), 0) as refunded_stars
from payments pm
join orders o on o.id = pm.order_id, params p
where pm.created_at >= p.d_from::timestamp at time zone 'Europe/Moscow'
  and pm.created_at < (p.d_to + 1)::timestamp at time zone 'Europe/Moscow'
group by o.sku
order by stars desc;

-- 5. Доля шеринга: из активированных за период, сколько поделились карточкой
--    (share_story / share_message с результатом, а не отменой). Цель ≥ 10%.
with params as (
  select date '2026-11-01' as d_from, date '2026-11-14' as d_to
),
activated as (
  select u.id
  from users u, params p
  where u.deleted_at is null
    and u.created_at >= p.d_from::timestamp at time zone 'Europe/Moscow'
    and u.created_at < (p.d_to + 1)::timestamp at time zone 'Europe/Moscow'
    and (exists (select 1 from readings r where r.user_id = u.id and r.source = 'free'
                   and r.status = 'done' and r.kind <> 'horary')
         or exists (select 1 from events e where e.user_id = u.id and e.name = 'free_result_viewed'))
)
select count(*) as activated,
  count(*) filter (where exists (
    select 1 from events e where e.user_id = a.id and e.name in ('share_story', 'share_message')
      and e.props->>'result' in ('opened', 'fallback', 'shared', 'copied'))) as sharers,
  round(100.0 * count(*) filter (where exists (
    select 1 from events e where e.user_id = a.id and e.name in ('share_story', 'share_message')
      and e.props->>'result' in ('opened', 'fallback', 'shared', 'copied')))
    / nullif(count(*), 0), 1) as share_pct
from activated a;

-- 5а. Шеринг по видам карточек (сколько раз, не людей).
select e.name, e.props->>'kind' as kind, e.props->>'result' as result, count(*)
from events e
where e.name in ('share_story', 'share_message')
  and e.ts >= now() - interval '14 days'
group by 1, 2, 3
order by 4 desc;

-- 6. Источники по start_param первого входа (users.start_param): ref, compat, push, посевы
--    в каналах src_<name> (ссылка `https://t.me/<bot>/app?startapp=src_<name>`), прямые заходы.
with params as (
  select date '2026-11-01' as d_from, date '2026-11-14' as d_to
),
cohort as (
  select u.id,
    case
      when u.start_param is null then 'direct'
      when starts_with(u.start_param, 'ref_') then 'ref'
      when starts_with(u.start_param, 'compat_') or starts_with(u.start_param, 'pair_') then 'compat'
      when starts_with(u.start_param, 'push_') then 'push'
      when starts_with(u.start_param, 'src_') then u.start_param
      else 'other'
    end as source,
    (exists (select 1 from readings r where r.user_id = u.id and r.source = 'free'
               and r.status = 'done' and r.kind <> 'horary')
     or exists (select 1 from events e where e.user_id = u.id and e.name = 'free_result_viewed')) as activated,
    exists (select 1 from payments pm where pm.user_id = u.id and pm.status = 'paid') as payer
  from users u, params p
  where u.deleted_at is null
    and u.created_at >= p.d_from::timestamp at time zone 'Europe/Moscow'
    and u.created_at < (p.d_to + 1)::timestamp at time zone 'Europe/Moscow'
)
select source, count(*) as users,
  count(*) filter (where activated) as activated,
  count(*) filter (where payer) as payers
from cohort
group by source
order by users desc;

-- 6а. Запуски по start_param конкретного запуска (app_opened пишется на каждый вход): видно,
--     сколько раз открывали из пушей и посевов, включая вернувшихся.
select coalesce(e.props->>'start_param', '(нет)') as start_param, count(*) as opens,
  count(distinct e.user_id) as users
from events e
where e.name = 'app_opened' and e.ts >= now() - interval '7 days'
group by 1
order by opens desc
limit 50;

-- 7. Расходы LLM по дням (сутки UTC) и bucket; alert_sent — служебная строка, не деньги.
select day, bucket, cost_usd, calls
from llm_spend_daily
where day >= current_date - 14 and bucket <> 'alert_sent'
order by day desc, bucket;

-- 7а. Себестоимость против выручки по дням (по reading.cost_usd, сутки МСК).
select (r.created_at at time zone 'Europe/Moscow')::date as day, r.kind,
  count(*) as readings, round(sum(r.cost_usd), 4) as cost_usd,
  count(*) filter (where r.is_fallback) as fallbacks
from readings r
where r.created_at >= now() - interval '14 days'
group by 1, 2
order by 1 desc, cost_usd desc nulls last;

-- 8. Ошибки генерации и безопасность за 7 дней.
select e.name, coalesce(e.props->>'kind', e.props->>'topic') as detail,
  coalesce(e.props->>'code', e.props->>'reason') as code, count(*)
from events e
where e.name in ('reading_failed', 'llm_fallback', 'safety_refusal', 'safety_crisis')
  and e.ts >= now() - interval '7 days'
group by 1, 2, 3
order by 4 desc;
