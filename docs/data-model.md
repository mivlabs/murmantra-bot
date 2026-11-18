# Схема данных (Postgres)

Версия 1.0, 29.10.2026. Все времена `timestamptz` в UTC. Деньги в Stars (`int`), расходы LLM в долларах (`numeric(10,6)`).

## Пользователи
```sql
users (
  id              bigint primary key,        -- Telegram user id
  first_name      text not null,
  username        text,
  language_code   text,
  display_name    text,                      -- как к ней обращаться
  birth_date      date,                      -- null до онбординга
  city_id         int references cities(id), -- для хорара
  tz              text not null default 'Europe/Moscow',
  ref_code        text unique not null,      -- короткий код для ссылок
  start_param     text,                      -- откуда пришла (первый вход)
  push_enabled    boolean not null default true,
  push_hour       smallint not null default 9,   -- 8..12
  push_mode       text not null default 'daily', -- daily | quiet | off (адаптивная частота, business-processes 2.10)
  push_missed     smallint not null default 0,   -- пушей подряд без захода; любой заход обнуляет
  address         text not null default 'neutral', -- в каком роде писать о ней в ответах: f | m | neutral
  last_push_on    date,
  blocked_at      timestamptz,               -- заблокировала бота
  is_admin        boolean not null default false,
  created_at      timestamptz not null default now(),
  onboarded_at    timestamptz,
  deleted_at      timestamptz
)
```

## Справочник городов (статичный сид)
```sql
cities (
  id         int primary key,       -- geonameid
  name_ru    text not null,
  name_en    text not null,
  country    char(2) not null,
  admin1_ru  text,                  -- регион по-русски («Мурманская область»): различает тёзок; null во временном сиде
  lat        double precision not null,
  lon        double precision not null,
  tz         text not null,
  population int not null,
  search     text not null default ''  -- name_ru + алиасы («питер», «спб»), нормализовано
)
-- источник: GeoNames cities15000 + admin1CodesASCII + alternateNames (CC BY 4.0), фильтр: СНГ + столицы мира
-- + города > 500 тыс. Сид apps/server/src/db/seed/cities.json.gz, грузится в db:migrate.
-- Сид меньше 50% строк таблицы считается усечённым: db:migrate падает и ничего не удаляет.
-- GET /cities отдаёт id, name_ru, name_en, country, admin1_ru, tz, population (без координат).
create index on cities using gin (name_ru gin_trgm_ops);
create index on cities using gin (search gin_trgm_ops);
```

## Расклады и результаты
```sql
reading_kind: daily_card | yesno | tarot3 | tarot5 | tarot7 | followup
            | matrix_portrait | matrix_full | compat_teaser | compat_full
            | horary | natal_full

readings (
  id               uuid primary key default gen_random_uuid(),
  user_id          bigint not null references users(id),
  pair_id          uuid references compat_pairs(id),  -- для совместимости
  parent_id        uuid references readings(id),      -- уточнения к раскладу
  kind             reading_kind not null,
  source           text not null,          -- free | credit | referral | admin
  status           text not null,          -- pending | generating | done | failed
  idempotency_key  text,                  -- от клиента; карта дня: daily:<local_date> (с «:» клиент прислать не может)
  question_id      uuid references questions(id),
  input            jsonb not null,         -- карты / точки матрицы / карта неба + свидетельства
  output           jsonb,                  -- {title, paragraphs[], advice, quote, verdict?}
  is_fallback      boolean not null default false,
  model            text,
  tokens_in        int, tokens_out int,
  cost_usd         numeric(10,6),
  share_image_key  text,
  created_at       timestamptz not null default now(),
  started_at       timestamptz,            -- начало повторной попытки (retry); sweeper считает от coalesce(started_at, created_at)
  completed_at     timestamptz,
  unique (user_id, idempotency_key)
)
create unique index on readings(user_id) where kind = 'matrix_portrait';
create unique index on readings(user_id) where kind = 'matrix_full';
create index on readings(user_id, created_at desc);

daily_cards (
  user_id    bigint references users(id),
  local_date date,
  reading_id uuid not null references readings(id),
  primary key (user_id, local_date)
)
-- yesno бесплатный лимит считаем по readings(kind=yesno, source=free) за local_date
```

## Совместимость и рефералы
```sql
compat_invites (
  code        text primary key,
  owner_id    bigint not null references users(id),
  invitee_id  bigint references users(id),
  pair_id     uuid references compat_pairs(id),
  created_at  timestamptz not null default now(),
  used_at     timestamptz
)

compat_pairs (
  id            uuid primary key default gen_random_uuid(),
  user_a        bigint not null references users(id),
  user_b        bigint references users(id),   -- null, если дата введена вручную
  partner_name  text,                          -- для ручного ввода
  partner_birth date,                          -- для ручного ввода
  created_at    timestamptz not null default now()
)
-- доступ к compat_full: user_a или user_b
create unique index compat_pairs_link_unique on compat_pairs
  (least(user_a, user_b), greatest(user_a, user_b)) where user_b is not null;

referrals (
  inviter_id  bigint not null references users(id),
  invitee_id  bigint primary key references users(id),
  rewarded_at timestamptz
)
```

## Деньги
```sql
orders (
  id          uuid primary key default gen_random_uuid(),
  user_id     bigint not null references users(id),
  sku         text not null,
  stars       int not null,
  status      text not null,     -- created | paid | refunded | expired
  created_at  timestamptz not null default now()
)

payments (
  id                          uuid primary key default gen_random_uuid(),
  order_id                    uuid not null unique references orders(id),
  user_id                     bigint not null references users(id),
  telegram_payment_charge_id  text not null unique,  -- идемпотентность
  stars                       int not null,
  status                      text not null,          -- paid | refunded
  raw                         jsonb not null,
  created_at                  timestamptz not null default now(),
  refunded_at                 timestamptz
)

credit_ledger (                -- единственный источник правды о балансе
  id          bigserial primary key,
  user_id     bigint not null references users(id),
  credit_kind text not null,   -- tarot3 | tarot5 | followup | matrix_full | compat | horary | natal (кредита yesno больше нет)
  delta       int not null,    -- +N покупка/награда, -1 списание, +1 возврат за failed
  reason      text not null,   -- purchase | consume | refund_failed | refund_unclear | referral | welcome | admin | payment_refund
  payment_id  uuid references payments(id),
  reading_id  uuid references readings(id),
  created_at  timestamptz not null default now()
)
create index on credit_ledger(user_id, credit_kind);
-- баланс = sum(delta); списание в транзакции с select ... for update на строку users
```

## Учёт и аналитика
```sql
llm_spend_daily (
  day      date,
  bucket   text,              -- free | paid | service | alert_sent (служебная, см. ниже)
  cost_usd numeric(12,6) not null default 0,
  calls    int not null default 0,
  primary key (day, bucket)
)
-- bucket = 'alert_sent': служебная строка-флаг «алерт о дневном расходе уже доставлен админам»
-- (apps/server/src/llm/spend.ts). cost_usd = 0, calls = 0, на суммы не влияет. Ставится через
-- insert ... on conflict do nothing (один алерт в сутки даже при гонке); если ни одному админу
-- не доставлено или отправка упала, строка удаляется, и алерт повторится при следующей трате.

events (
  id      bigserial primary key,
  user_id bigint,
  name    text not null,
  props   jsonb not null default '{}',
  ts      timestamptz not null default now()
)
create index on events(name, ts);
```

## Правила
- Все изменения схемы только миграциями в репо (`db/migrations/NNNN_*.sql`).
- Drizzle генерирует только прямые миграции, down-миграций нет. Откат вручную SQL-ом (и удалить
  строку миграции из `drizzle.__drizzle_migrations`, если её надо применить заново):

  | Миграция | Что делает | Ручной откат |
  |---|---|---|
  | `0001_readings_started_at` | `readings.started_at` | `alter table readings drop column started_at;` |
  | `0002_cities_search` | `cities.search` + gin-индекс по триграммам | `drop index cities_search_trgm_idx; alter table cities drop column search;` (поиск `GET /cities` перестанет работать, нужен откат кода) |
  | `0003_cities_admin1` | `cities.admin1_ru` (регион) | `alter table cities drop column admin1_ru;` (нужен откат кода: загрузчик сида и `GET /cities` пишут и читают колонку) |
  | `0004_compat_referrals` | индексы пар/приглашений/рефералов, уникальные `readings(pair_id)` для `compat_teaser` и `compat_full` | down-миграции нет. `drop index compat_invites_owner_idx, compat_invites_invitee_idx, compat_pairs_user_a_idx, compat_pairs_user_b_idx, readings_compat_teaser_unique, readings_compat_full_unique, referrals_inviter_rewarded_idx;` (без уникальных индексов полный разбор пары держит только блокировка строки пары) |
  | `0005_compat_pairs_link_unique` | уникальный индекс `compat_pairs (least(user_a,user_b), greatest(user_a,user_b)) where user_b is not null`: одна пара по ссылке на двоих | down-миграции нет. `drop index compat_pairs_link_unique;`. Если в базе уже есть дубли пар по ссылке, миграция упадёт: дубли надо слить руками (перенести `readings.pair_id` и `compat_invites.pair_id` на старшую пару) |
- Клиент никогда не ходит в БД напрямую, только сервер. БД: Railway Postgres 16, ORM Drizzle.
- `/deleteme`: удалить `readings`, `events`, `daily_cards`, `compat_*` пользователя, обнулить персональные поля в `users`, `payments.raw` очистить от имени. `referrals` остаются (только id): иначе удаление и повторный вход по ссылке давали бы пригласившей вторую награду. Пара по ссылке, которую держит полный разбор второй участницы, переходит к той (`user_a := user_b`, `user_b := null`). Картинки сторис её readings и readings её пар (там её имя) удаляются из хранилища после коммита, `share_image_key` у оставшихся обнуляется.
- Повтор упавшего `compat_full` другой участницей переносит reading к ней (`user_id` и `idempotency_key` новой покупки): «разбор открыт» уходит той, что не платила за удачную попытку.
- Совместимость: reading пары (`compat_teaser`, `compat_full`) один на пару, строку держит автор пары (тизер) или купившая (полный), доступ у `user_a` и `user_b`. Invite занимается атомарно (`invitee_id is null and used_at is null`), `used_at` остаётся и после /deleteme приглашённой.
- Рефералка: `referrals` пишется только при настоящем создании пользователя (первый вход), награда в транзакции первого онбординга, лимит пригласившей 20 за 30 дней (`REFERRAL_REWARD` в core catalog); приглашённая получает подарок всегда.

## Вопросы (добавлено в v0.2)
```sql
questions (
  id              uuid primary key default gen_random_uuid(),
  user_id         bigint not null references users(id),
  text            text not null,
  normalized      text not null,
  classification  jsonb not null,   -- {topic, house, quesited, is_yes_no, safety}
  created_at      timestamptz not null default now()
)
create index on questions(user_id, normalized, created_at desc);
```
