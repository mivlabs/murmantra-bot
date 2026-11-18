// Схема по docs/data-model.md. Менять только через миграции Drizzle.
import { sql } from 'drizzle-orm';
import {
  bigint,
  bigserial,
  boolean,
  char,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';

const tstz = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });
const userRef = (name: string) => bigint(name, { mode: 'number' }).references(() => users.id);

export const readingKind = pgEnum('reading_kind', [
  'daily_card',
  'yesno',
  'tarot3',
  'tarot5',
  'tarot7',
  'followup',
  'matrix_portrait',
  'matrix_full',
  'compat_teaser',
  'compat_full',
  'horary',
  'natal_full',
]);

export const cities = pgTable(
  'cities',
  {
    id: integer('id').primaryKey(), // geonameid
    nameRu: text('name_ru').notNull(),
    nameEn: text('name_en').notNull(),
    country: char('country', { length: 2 }).notNull(),
    // Регион первого уровня по-русски (область, край, республика) из GeoNames admin1: различает
    // тёзок в списке поиска. null во временном сиде и у городов без региона.
    admin1Ru: text('admin1_ru'),
    lat: doublePrecision('lat').notNull(),
    lon: doublePrecision('lon').notNull(),
    tz: text('tz').notNull(),
    population: integer('population').notNull(),
    // Строка поиска: русское название и алиасы («питер», «спб») в нижнем регистре, ё → е,
    // дефисы → пробелы (modules/cities/normalize.ts). Заполняет загрузчик сида.
    search: text('search').notNull().default(''),
  },
  (t) => [
    index('cities_name_ru_trgm_idx').using('gin', t.nameRu.op('gin_trgm_ops')),
    index('cities_search_trgm_idx').using('gin', t.search.op('gin_trgm_ops')),
  ],
);

export const users = pgTable('users', {
  id: bigint('id', { mode: 'number' }).primaryKey(), // Telegram user id
  firstName: text('first_name').notNull(),
  username: text('username'),
  languageCode: text('language_code'),
  displayName: text('display_name'),
  birthDate: date('birth_date', { mode: 'string' }),
  cityId: integer('city_id').references(() => cities.id),
  tz: text('tz').notNull().default('Europe/Moscow'),
  refCode: text('ref_code').notNull().unique(),
  startParam: text('start_param'),
  pushEnabled: boolean('push_enabled').notNull().default(true),
  pushHour: smallint('push_hour').notNull().default(9),
  lastPushOn: date('last_push_on', { mode: 'string' }),
  // Адаптивная частота: daily (каждое утро) | quiet (только воскресенья и события неба) | off.
  pushMode: text('push_mode').notNull().default('daily'),
  // Сколько нетранзакционных пушей подряд ушло без захода в приложение (обнуляет любой заход).
  pushMissed: smallint('push_missed').notNull().default(0),
  // В каком роде писать о ней в ответах: f | m | neutral (не спрашивали или «без рода»).
  address: text('address').notNull().default('neutral'),
  blockedAt: tstz('blocked_at'),
  isAdmin: boolean('is_admin').notNull().default(false),
  createdAt: tstz('created_at').notNull().defaultNow(),
  onboardedAt: tstz('onboarded_at'),
  deletedAt: tstz('deleted_at'),
});

export const questions = pgTable(
  'questions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: userRef('user_id').notNull(),
    text: text('text').notNull(),
    normalized: text('normalized').notNull(),
    classification: jsonb('classification').notNull(), // {topic, house, quesited, is_yes_no, safety}
    createdAt: tstz('created_at').notNull().defaultNow(),
  },
  (t) => [index('questions_user_normalized_idx').on(t.userId, t.normalized, t.createdAt.desc())],
);

export const compatPairs = pgTable(
  'compat_pairs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userA: userRef('user_a').notNull(),
    userB: userRef('user_b'), // null, если дата введена вручную
    partnerName: text('partner_name'),
    partnerBirth: date('partner_birth', { mode: 'string' }),
    createdAt: tstz('created_at').notNull().defaultNow(),
  },
  (t) => [
    index('compat_pairs_user_a_idx').on(t.userA),
    index('compat_pairs_user_b_idx').on(t.userB),
    // Одна пара по ссылке на двоих людей в любом порядке: гонка двух ссылок не создаст вторую.
    uniqueIndex('compat_pairs_link_unique')
      .on(sql`least(${t.userA}, ${t.userB})`, sql`greatest(${t.userA}, ${t.userB})`)
      .where(sql`${t.userB} is not null`),
  ],
);

export const readings = pgTable(
  'readings',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: userRef('user_id').notNull(),
    pairId: uuid('pair_id').references(() => compatPairs.id),
    parentId: uuid('parent_id').references((): AnyPgColumn => readings.id),
    kind: readingKind('kind').notNull(),
    source: text('source').notNull(), // free | credit | referral | admin
    status: text('status').notNull(), // pending | generating | done | failed
    idempotencyKey: text('idempotency_key'),
    questionId: uuid('question_id').references(() => questions.id),
    input: jsonb('input').notNull(),
    output: jsonb('output'),
    isFallback: boolean('is_fallback').notNull().default(false),
    model: text('model'),
    tokensIn: integer('tokens_in'),
    tokensOut: integer('tokens_out'),
    costUsd: numeric('cost_usd', { precision: 10, scale: 6 }),
    shareImageKey: text('share_image_key'),
    createdAt: tstz('created_at').notNull().defaultNow(),
    // Начало текущей попытки генерации после retry; null: попытка первая, отсчёт от created_at.
    startedAt: tstz('started_at'),
    completedAt: tstz('completed_at'),
  },
  (t) => [
    unique('readings_user_idempotency_key_unique').on(t.userId, t.idempotencyKey),
    uniqueIndex('readings_matrix_portrait_unique')
      .on(t.userId)
      .where(sql`${t.kind} = 'matrix_portrait'`),
    uniqueIndex('readings_matrix_full_unique')
      .on(t.userId)
      .where(sql`${t.kind} = 'matrix_full'`),
    // Тизер и полный разбор совместимости: по одному на пару (reading принадлежит паре).
    uniqueIndex('readings_compat_teaser_unique')
      .on(t.pairId)
      .where(sql`${t.kind} = 'compat_teaser'`),
    uniqueIndex('readings_compat_full_unique')
      .on(t.pairId)
      .where(sql`${t.kind} = 'compat_full'`),
    index('readings_user_created_idx').on(t.userId, t.createdAt.desc()),
  ],
);

export const dailyCards = pgTable(
  'daily_cards',
  {
    userId: userRef('user_id').notNull(),
    localDate: date('local_date', { mode: 'string' }).notNull(),
    readingId: uuid('reading_id')
      .notNull()
      .references(() => readings.id),
  },
  (t) => [primaryKey({ columns: [t.userId, t.localDate] })],
);

export const compatInvites = pgTable(
  'compat_invites',
  {
    code: text('code').primaryKey(),
    ownerId: userRef('owner_id').notNull(),
    // Кто открыл ссылку (занимает invite атомарно); pair_id появляется, когда у обеих есть дата.
    inviteeId: userRef('invitee_id'),
    pairId: uuid('pair_id').references(() => compatPairs.id),
    createdAt: tstz('created_at').notNull().defaultNow(),
    usedAt: tstz('used_at'),
  },
  (t) => [
    index('compat_invites_owner_idx').on(t.ownerId, t.createdAt.desc()),
    index('compat_invites_invitee_idx').on(t.inviteeId),
  ],
);

export const referrals = pgTable(
  'referrals',
  {
    inviterId: userRef('inviter_id').notNull(),
    inviteeId: bigint('invitee_id', { mode: 'number' })
      .primaryKey()
      .references(() => users.id),
    // Награда выдана (обеим или только приглашённой, если у пригласившей исчерпан лимит).
    rewardedAt: tstz('rewarded_at'),
  },
  (t) => [index('referrals_inviter_rewarded_idx').on(t.inviterId, t.rewardedAt)],
);

export const orders = pgTable('orders', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: userRef('user_id').notNull(),
  sku: text('sku').notNull(),
  stars: integer('stars').notNull(),
  status: text('status').notNull(), // created | paid | refunded | expired
  createdAt: tstz('created_at').notNull().defaultNow(),
});

export const payments = pgTable('payments', {
  id: uuid('id').primaryKey().defaultRandom(),
  orderId: uuid('order_id')
    .notNull()
    .unique()
    .references(() => orders.id),
  userId: userRef('user_id').notNull(),
  telegramPaymentChargeId: text('telegram_payment_charge_id').notNull().unique(),
  stars: integer('stars').notNull(),
  status: text('status').notNull(), // paid | refunded
  raw: jsonb('raw').notNull(),
  createdAt: tstz('created_at').notNull().defaultNow(),
  refundedAt: tstz('refunded_at'),
});

// Единственный источник правды о балансе: баланс = sum(delta).
export const creditLedger = pgTable(
  'credit_ledger',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    userId: userRef('user_id').notNull(),
    creditKind: text('credit_kind').notNull(),
    delta: integer('delta').notNull(),
    reason: text('reason').notNull(), // purchase | consume | refund_failed | refund_unclear | referral | welcome | admin | payment_refund
    paymentId: uuid('payment_id').references(() => payments.id),
    readingId: uuid('reading_id').references(() => readings.id),
    createdAt: tstz('created_at').notNull().defaultNow(),
  },
  (t) => [index('credit_ledger_user_kind_idx').on(t.userId, t.creditKind)],
);

export const llmSpendDaily = pgTable(
  'llm_spend_daily',
  {
    day: date('day', { mode: 'string' }).notNull(),
    bucket: text('bucket').notNull(), // free | paid | service
    costUsd: numeric('cost_usd', { precision: 12, scale: 6 }).notNull().default('0'),
    calls: integer('calls').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.day, t.bucket] })],
);

export const events = pgTable(
  'events',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    userId: bigint('user_id', { mode: 'number' }),
    name: text('name').notNull(),
    props: jsonb('props')
      .notNull()
      .default(sql`'{}'::jsonb`),
    ts: tstz('ts').notNull().defaultNow(),
  },
  (t) => [index('events_name_ts_idx').on(t.name, t.ts)],
);
