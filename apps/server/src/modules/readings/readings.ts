import type {
  CreateReadingRequest,
  FreeLimitsToday,
  Reading,
  ReadingsPage,
  ReadingsQuery,
} from '@ezokot/contracts';
import { ReadingOutput } from '@ezokot/contracts';
import {
  cryptoRng,
  dailyLeafText,
  drawDaily,
  FOLLOWUP_PARENT_KINDS,
  FREE_LIMITS,
  packsFor,
  READING_CREDIT_KIND,
  shiftIsoDate,
  type DeckKind,
  type Rng,
  type SkuId,
} from '@ezokot/core';
import { and, desc, eq, gt, lt, ne, or, sql } from 'drizzle-orm';
import type { Db, DbOrTx, Tx } from '../../db/client';
import { compatPairs, dailyCards, questions, readings } from '../../db/schema';
import { AppError } from '../../errors';
import { getCity } from '../cities/cities';
import { getMemberPair, pairBirthDates } from '../compat/compat';
import { natalChart } from '../natal/natal';
import { consume, isWelcomeGiftSpend, lockUser, refundUnclear } from '../credits/credits';
import { hasPurchased } from '../payments/payments';
import { track } from '../analytics/events';
import { allowedKindsFor, type StoredClassification } from '../questions/kinds';
import type { User } from '../users/users';
import {
  computeCompatInput,
  computeMatrix,
  drawTarot,
  followupInputSchema,
  natalKey,
  tarotInputSchema,
} from './compute';
import {
  canonicalQuestion,
  computeHorary,
  horaryChartView,
  horaryInputSchema,
  notRadicalOutput,
  type HoraryComputation,
} from './horary';
import { localDate } from './time';

export type ReadingRow = typeof readings.$inferSelect;

export interface ReadingsDeps {
  db: Db;
  /** Запуск генерации в фоне (runner.ts). Вызывается после коммита транзакции. */
  runner: { start(readingId: string): void };
  rng?: Rng;
  deck?: DeckKind;
  /**
   * Ссылка на оплату в ответе 402 (createInvoiceLink). Без хука клиент получает
   * `invoice_url: null` и сам зовёт `POST /orders`.
   */
  invoiceUrl?: (userId: number, sku: SkuId) => Promise<string | null>;
  now?: () => Date;
}

// ---------- представление ----------

/**
 * `input` для клиента. У хорара (в том числе `unsupported_latitude`) город урезан до `id` и
 * `name_ru`: координаты и таймзона города пользовательницы наружу не уходят.
 */
export function publicInput(r: Pick<ReadingRow, 'kind' | 'input'>): Record<string, unknown> {
  const input = (r.input ?? {}) as Record<string, unknown>;
  if (r.kind !== 'horary') return input;
  const city = input.city;
  if (typeof city !== 'object' || city === null) return input;
  const c = city as Record<string, unknown>;
  // Колесо для готового reading (стрим отдаёт то же событием `chart`).
  const parsed = horaryInputSchema.safeParse(input);
  // Координаты города наружу не отдаём: ни в city, ни в карте (buildChart хранит lat/lon).
  let chart = input.chart;
  if (typeof chart === 'object' && chart !== null) {
    const copy = { ...(chart as Record<string, unknown>) };
    delete copy.lat;
    delete copy.lon;
    chart = copy;
  }
  return {
    ...input,
    city: { id: c.id, name_ru: c.name_ru },
    ...(chart !== undefined ? { chart } : {}),
    ...(parsed.success ? { wheel: horaryChartView(parsed.data) } : {}),
  };
}

/**
 * Reading для клиента. `question` (нормализованный вопрос) передают только чтения с джойном
 * на questions: история и `GET /readings/:id`. Без аргумента поля в ответе нет.
 */
export function toReadingView(r: ReadingRow, question?: string | null): Reading {
  const output = r.output === null ? null : ReadingOutput.safeParse(r.output);
  return {
    id: r.id,
    kind: r.kind,
    status: r.status as Reading['status'],
    source: r.source,
    question_id: r.questionId,
    parent_id: r.parentId,
    ...(r.pairId ? { pair_id: r.pairId } : {}),
    input: publicInput(r),
    output: output?.success ? output.data : null,
    is_fallback: r.isFallback,
    created_at: r.createdAt.toISOString(),
    completed_at: r.completedAt ? r.completedAt.toISOString() : null,
    ...(question !== undefined ? { question } : {}),
  };
}

// ---------- бесплатные лимиты ----------

export interface FreeUsage {
  localDate: string;
  /** Бесплатных reading за локальные сутки (без упавших). */
  total: number;
  yesno: number;
  dailyCard: boolean;
  hasPortrait: boolean;
}

/** Сколько бесплатного уже потрачено за локальные сутки пользователя. */
export async function freeUsageToday(db: DbOrTx, user: User, now: Date): Promise<FreeUsage> {
  const day = localDate(user.tz, now);
  // Один запрос: БД может быть удалённой, каждый round-trip заметен.
  const [row] = await db
    .select({
      total: sql<string>`count(*)`,
      yesno: sql<string>`count(*) filter (where ${readings.kind} = 'yesno')`,
      dailyCard: sql<boolean>`exists (select 1 from ${dailyCards} where ${dailyCards.userId} = ${user.id} and ${dailyCards.localDate} = ${day}::date)`,
      hasPortrait: sql<boolean>`exists (select 1 from ${readings} p where p.user_id = ${user.id} and p.kind = 'matrix_portrait')`,
    })
    .from(readings)
    .where(
      and(
        eq(readings.userId, user.id),
        eq(readings.source, 'free'),
        ne(readings.status, 'failed'),
        // Хорар без списания (нерадикальная карта) идёт без LLM и бесплатных лимитов не тратит.
        ne(readings.kind, 'horary'),
        // Карта дня печатается на листке из текстов колоды, без LLM: предохранитель её не считает.
        ne(readings.kind, 'daily_card'),
        // Тизер пары создаётся и когда ссылку открыла вторая участница: лимиты автора не трогает.
        ne(readings.kind, 'compat_teaser'),
        sql`(${readings.createdAt} at time zone ${user.tz})::date = ${day}::date`,
      ),
    );
  return {
    localDate: day,
    total: Number(row?.total ?? 0),
    yesno: Number(row?.yesno ?? 0),
    dailyCard: row?.dailyCard === true,
    hasPortrait: row?.hasPortrait === true,
  };
}

export function freeLimitsView(u: FreeUsage): FreeLimitsToday {
  return {
    daily_card: !u.dailyCard,
    yesno_free: u.yesno < FREE_LIMITS.yesnoPerDay,
    matrix_portrait: !u.hasPortrait,
    free_generations_left: Math.max(0, FREE_LIMITS.freeGenerationsPerDay - u.total),
  };
}

/** Предохранитель: сверх лимита бесплатных генераций в сутки отдаём шаблонный текст без LLM. */
const overFreeCap = (u: FreeUsage) => u.total >= FREE_LIMITS.freeGenerationsPerDay;

// ---------- чтение ----------

/**
 * Доступ к reading: свой или reading пары, где она участница (тизер и полный разбор
 * совместимости принадлежат паре, строку держит автор пары или купившая).
 */
function accessible(userId: number) {
  const myPairs = sql`(select ${compatPairs.id} from ${compatPairs} where ${compatPairs.userA} = ${userId} or ${compatPairs.userB} = ${userId})`;
  return or(eq(readings.userId, userId), sql`${readings.pairId} in ${myPairs}`);
}

export async function getOwnReading(db: DbOrTx, userId: number, id: string): Promise<ReadingRow> {
  const [row] = await db
    .select()
    .from(readings)
    .where(and(eq(readings.id, id), accessible(userId)));
  // Чужой reading отдаёт тот же 404, что и несуществующий: не подтверждаем наличие id.
  if (!row) throw new AppError('not_found', 'Такого расклада нет', 404);
  return row;
}

/** Свой reading вместе с нормализованным вопросом (для `GET /readings/:id`). */
export async function getOwnReadingView(db: DbOrTx, userId: number, id: string): Promise<Reading> {
  const [row] = await db
    .select({ r: readings, question: questions.normalized })
    .from(readings)
    .leftJoin(questions, eq(questions.id, readings.questionId))
    .where(and(eq(readings.id, id), accessible(userId)));
  if (!row) throw new AppError('not_found', 'Такого расклада нет', 404);
  return toReadingView(row.r, row.question);
}

function encodeCursor(r: ReadingRow): string {
  return Buffer.from(`${r.createdAt.toISOString()}|${r.id}`).toString('base64url');
}

function decodeCursor(cursor: string): { ts: Date; id: string } {
  const raw = Buffer.from(cursor, 'base64url').toString('utf8');
  const [ts, id] = raw.split('|');
  const date = new Date(ts ?? '');
  if (!id || Number.isNaN(date.getTime()) || !/^[0-9a-f-]{36}$/i.test(id)) {
    throw new AppError('validation_error', 'Неверный курсор', 400);
  }
  return { ts: date, id };
}

/** История, новые сверху. Курсор непрозрачный: (created_at, id) последнего элемента страницы. */
export async function listReadings(
  db: DbOrTx,
  userId: number,
  q: ReadingsQuery,
): Promise<ReadingsPage> {
  const own = accessible(userId);
  const conds = own ? [own] : [eq(readings.userId, userId)];
  if (q.kind) conds.push(eq(readings.kind, q.kind));
  if (q.exclude_kind) conds.push(ne(readings.kind, q.exclude_kind));
  if (q.parent_id) conds.push(eq(readings.parentId, q.parent_id));
  if (q.cursor) {
    const c = decodeCursor(q.cursor);
    const cond = or(
      lt(readings.createdAt, c.ts),
      and(eq(readings.createdAt, c.ts), lt(readings.id, c.id)),
    );
    if (cond) conds.push(cond);
  }
  const rows = await db
    .select({ r: readings, question: questions.normalized })
    .from(readings)
    .leftJoin(questions, eq(questions.id, readings.questionId))
    .where(and(...conds))
    .orderBy(desc(readings.createdAt), desc(readings.id))
    .limit(q.limit + 1);
  const page = rows.slice(0, q.limit);
  const last = page.at(-1);
  return {
    items: page.map((x) => toReadingView(x.r, x.question)),
    next_cursor: rows.length > q.limit && last ? encodeCursor(last.r) : null,
  };
}

// ---------- создание ----------

async function findByKey(db: DbOrTx, userId: number, key: string): Promise<ReadingRow | null> {
  const [row] = await db
    .select()
    .from(readings)
    .where(and(eq(readings.userId, userId), eq(readings.idempotencyKey, key)));
  return row ?? null;
}

/**
 * Упавший reading снова в очередь (бесплатный портрет/карта дня, оплаченная заново матрица).
 * `created_at` не трогаем (история и дневные лимиты), отсчёт для sweeper идёт от `started_at`.
 * `is_fallback` для бесплатного пересчитываем по предохранителю на сегодня.
 * `buyer`: полный разбор пары перезапустила (и заплатила) другая участница: reading переходит к
 * ней вместе с ключом запроса, чтобы сообщение «разбор открыт» ушло второй относительно неё.
 */
async function resetForRetry(
  tx: Tx,
  existing: ReadingRow,
  user: User,
  now: Date,
  buyer?: { idempotencyKey: string },
): Promise<ReadingRow> {
  const isFallback = existing.source === 'free' && overFreeCap(await freeUsageToday(tx, user, now));
  const [row] = await tx
    .update(readings)
    .set({
      status: 'pending',
      output: null,
      isFallback,
      completedAt: null,
      startedAt: sql`now()`,
      ...(buyer ? { userId: user.id, idempotencyKey: buyer.idempotencyKey } : {}),
    })
    .where(and(eq(readings.id, existing.id), eq(readings.status, 'failed')))
    .returning();
  if (!row) throw new AppError('conflict', 'Расклад уже обновляется', 409);
  return row;
}

interface Prepared {
  input: Record<string, unknown>;
  questionId: string | null;
  parentId: string | null;
  /** Только хорар: исход расчёта. */
  horary?: { computed: HoraryComputation };
  /** Расклад на вопрос (три карты, пять карт, хорар): вопрос для дедупа за сутки. */
  dedup?: { normalized: string; text: string };
  /** Только compat_full: пара, где она участница. */
  pairId?: string;
  /** Только natal_full: ключ данных рождения, та же карта второй раз не продаётся. */
  natalKey?: string;
}

async function loadQuestion(db: DbOrTx, userId: number, id: string) {
  const [q] = await db
    .select({
      id: questions.id,
      classification: questions.classification,
      normalized: questions.normalized,
      text: questions.text,
    })
    .from(questions)
    .where(and(eq(questions.id, id), eq(questions.userId, userId)));
  if (!q) throw new AppError('not_found', 'Такого вопроса нет', 404);
  return {
    id: q.id,
    normalized: q.normalized,
    text: q.text,
    classification: q.classification as StoredClassification,
  };
}

/**
 * Дедуп расклада на вопрос: тот же вопрос тем же способом за сутки повторно не продаём
 * (docs/business-processes.md 2.8 п. 4, реконцепт: правило распространено с хорара на таро).
 */
export const QUESTION_DEDUP_MS = 24 * 60 * 60 * 1000;
export const DEDUP_KINDS = ['tarot3', 'tarot5', 'horary'] as const;
type DedupKind = (typeof DEDUP_KINDS)[number];

/**
 * Расклад того же пользователя того же вида на тот же вопрос за последние 24 ч: совпадает канон
 * (`canonicalQuestion`) нормализованного вопроса или исходного текста. Упавшие не считаются,
 * нерадикальные «пока рано» хорара (`source: 'free'`, без списания) тоже: текст зовёт спросить
 * позже. Идущие (pending, generating) считаются: иначе второй ключ спишет второй кредит.
 * Сравнение в коде, а не в SQL: раскладов за сутки у пользователя единицы, а канон один на оба места.
 */
async function findQuestionDuplicate(
  db: DbOrTx,
  userId: number,
  kind: DedupKind,
  question: { normalized: string; text: string },
  now: Date,
): Promise<ReadingRow | null> {
  const rows = await db
    .select({ r: readings, normalized: questions.normalized, text: questions.text })
    .from(readings)
    .innerJoin(questions, eq(questions.id, readings.questionId))
    .where(
      and(
        eq(readings.userId, userId),
        eq(readings.kind, kind),
        ne(readings.status, 'failed'),
        ne(readings.source, 'free'),
        gt(readings.createdAt, new Date(now.getTime() - QUESTION_DEDUP_MS)),
      ),
    )
    .orderBy(desc(readings.createdAt));
  const normalized = canonicalQuestion(question.normalized);
  const text = canonicalQuestion(question.text);
  const hit = rows.find(
    (x) =>
      (normalized !== '' && canonicalQuestion(x.normalized) === normalized) ||
      (text !== '' && canonicalQuestion(x.text) === text),
  );
  return hit?.r ?? null;
}

function isDedupKind(kind: string): kind is DedupKind {
  return (DEDUP_KINDS as readonly string[]).includes(kind);
}

/** Проверки доступа и расчёт до транзакции (без блокировок и без списания). */
async function prepare(
  deps: ReadingsDeps,
  user: User,
  req: CreateReadingRequest,
  now: Date,
): Promise<Prepared> {
  const rng = deps.rng ?? cryptoRng;
  const deck = deps.deck ?? 'majors';
  const bad = (m: string) => new AppError('validation_error', m, 400);

  if (req.kind !== 'followup' && req.parent_id) throw bad('parent_id нужен только для уточнения');
  if (req.kind !== 'compat_full' && req.pair_id) throw bad('pair_id нужен только совместимости');
  if (req.kind !== 'natal_full' && req.natal) throw bad('natal нужен только натальной карте');

  switch (req.kind) {
    case 'yesno':
    case 'tarot3':
    case 'tarot5': {
      let questionId: string | null = null;
      let dedup: Prepared['dedup'];
      if (req.question_id) {
        const q = await loadQuestion(deps.db, user.id, req.question_id);
        if (!allowedKindsFor(q.classification).includes(req.kind)) {
          throw bad('Для этого вопроса такой расклад не подходит');
        }
        questionId = q.id;
        if (req.kind !== 'yesno') dedup = { normalized: q.normalized, text: q.text };
      }
      return {
        input: drawTarot(req.kind, rng, deck),
        questionId,
        parentId: null,
        ...(dedup ? { dedup } : {}),
      };
    }
    case 'followup': {
      if (!req.parent_id) throw bad('Для уточнения нужен parent_id');
      if (!req.question_id) throw bad('Уточнение сначала проходит через /questions');
      const q = await loadQuestion(deps.db, user.id, req.question_id);
      const parent = await getOwnReading(deps.db, user.id, req.parent_id);
      if (!FOLLOWUP_PARENT_KINDS.includes(parent.kind)) {
        throw bad('Уточнять можно только расклады на 3 и 5 карт');
      }
      if (parent.status !== 'done') throw new AppError('conflict', 'Расклад ещё не готов', 409);
      const p = tarotInputSchema.parse(parent.input);
      const out = ReadingOutput.safeParse(parent.output);
      const input = followupInputSchema.parse({
        spread: p.spread,
        cards: p.cards,
        ...(out.success && out.data.title ? { parent_title: out.data.title } : {}),
      });
      return { input, questionId: q.id, parentId: parent.id };
    }
    case 'matrix_portrait':
    case 'matrix_full': {
      if (req.question_id) throw bad('Матрице вопрос не нужен');
      if (!user.birthDate)
        throw new AppError('not_onboarded', 'Сначала расскажи немного о себе', 403);
      return { input: computeMatrix(user.birthDate), questionId: null, parentId: null };
    }
    case 'compat_full': {
      if (!req.pair_id) throw bad('Для совместимости нужна пара: pair_id');
      if (req.question_id) throw bad('Совместимости вопрос не нужен');
      const pair = await getMemberPair(deps.db, user.id, req.pair_id);
      const dates = await pairBirthDates(deps.db, pair);
      if (!dates) {
        throw new AppError('conflict', 'Второй человек удалил свои данные, разбор недоступен', 409);
      }
      return {
        input: computeCompatInput(dates.a, dates.b),
        questionId: null,
        parentId: null,
        pairId: pair.id,
      };
    }
    case 'natal_full': {
      if (!req.natal) throw bad('Для натальной карты нужны дата, время и город рождения: natal');
      if (req.question_id) throw bad('Натальной карте вопрос не нужен');
      const key = natalKey(req.natal);
      const chart = await natalChart(deps.db, req.natal, now);
      return { input: { natal_key: key, chart }, questionId: null, parentId: null, natalKey: key };
    }
    case 'horary': {
      if (!req.question_id) throw bad('Хорару нужен вопрос: сначала /questions');
      const q = await loadQuestion(deps.db, user.id, req.question_id);
      const city = user.cityId === null ? null : await getCity(deps.db, user.cityId);
      if (!city) {
        throw new AppError(
          'city_required',
          'Выбери свой город: по нему строится карта неба на момент вопроса',
          409,
        );
      }
      // Момент карты = created_at reading (вставка ниже пишет тот же `now`).
      const computed = computeHorary({
        now,
        city: { id: city.id, name_ru: city.nameRu, lat: city.lat, lon: city.lon, tz: city.tz },
        house: q.classification.house,
        ...(q.classification.quesited ? { quesitedLabel: q.classification.quesited } : {}),
      });
      return {
        input: computed.input,
        questionId: q.id,
        parentId: null,
        horary: { computed },
        dedup: { normalized: q.normalized, text: q.text },
      };
    }
  }
}

export interface CreateResult {
  reading: Reading;
  /** true: создан новый reading (201), false: вернули существующий (200). */
  created: boolean;
  /** Тот же вопрос тем же способом за сутки: вернули прошлый ответ, кредит не списан. */
  duplicate?: boolean;
}

const YESNO_LIMIT_MESSAGE =
  'Карта «да или нет» отвечает раз в день, и сегодня она уже ответила. ' +
  'Хочешь глубже, спроси на три карты или у звёзд.';

/**
 * Создание reading (docs/business-processes.md 2.4). В одной транзакции под блокировкой строки
 * users: повторная проверка idempotency_key, лимитов и баланса, вставка reading и списание кредита.
 * Генерация запускается в фоне после коммита.
 */
export async function createReading(
  deps: ReadingsDeps,
  user: User,
  req: CreateReadingRequest,
): Promise<CreateResult> {
  const now = deps.now?.() ?? new Date();
  const sameKey = (row: ReadingRow): CreateResult => {
    if (row.kind !== req.kind) {
      throw new AppError(
        'conflict',
        'Этот idempotency_key уже использован для другого расклада',
        409,
      );
    }
    return { reading: toReadingView(row), created: false };
  };

  const early = await findByKey(deps.db, user.id, req.idempotency_key);
  if (early) return sameKey(early);

  const prepared = await prepare(deps, user, req, now);
  const creditKind = READING_CREDIT_KIND[req.kind];

  let outcome: { row: ReadingRow; created: boolean; start: boolean; duplicate?: boolean };
  try {
    outcome = await deps.db.transaction(async (tx) => {
      await lockUser(tx, user.id);
      const again = await findByKey(tx, user.id, req.idempotency_key);
      if (again) return { row: again, created: false, start: false };

      // Портрет и полная матрица существуют в одном экземпляре на пользователя.
      if (req.kind === 'matrix_portrait' || req.kind === 'matrix_full') {
        const [existing] = await tx
          .select()
          .from(readings)
          .where(and(eq(readings.userId, user.id), eq(readings.kind, req.kind)));
        if (existing) {
          if (existing.status !== 'failed') return { row: existing, created: false, start: false };
          const row = await resetForRetry(tx, existing, user, now);
          if (req.kind === 'matrix_full') await consume(tx, user.id, 'matrix_full', row.id);
          return { row, created: false, start: true };
        }
      }

      // Полный разбор пары один на пару: кто бы ни купил первой, вторая получает его без списания.
      // Блокировка строки пары выстраивает в очередь покупки обеих участниц.
      if (req.kind === 'compat_full' && prepared.pairId) {
        await tx
          .select({ id: compatPairs.id })
          .from(compatPairs)
          .where(eq(compatPairs.id, prepared.pairId))
          .for('update');
        const [existing] = await tx
          .select()
          .from(readings)
          .where(and(eq(readings.pairId, prepared.pairId), eq(readings.kind, 'compat_full')));
        if (existing) {
          if (existing.status !== 'failed') return { row: existing, created: false, start: false };
          const row = await resetForRetry(tx, existing, user, now, {
            idempotencyKey: req.idempotency_key,
          });
          await consume(tx, user.id, 'compat', row.id);
          return { row, created: false, start: true };
        }
      }

      // Та же натальная карта (дата, время, город) второй раз не продаётся: отдаём открытое
      // толкование. Упавшее перезапускаем со списанием, как полную матрицу.
      if (req.kind === 'natal_full' && prepared.natalKey) {
        const [existing] = await tx
          .select()
          .from(readings)
          .where(
            and(
              eq(readings.userId, user.id),
              eq(readings.kind, 'natal_full'),
              sql`${readings.input}->>'natal_key' = ${prepared.natalKey}`,
            ),
          )
          .orderBy(desc(readings.createdAt))
          .limit(1);
        if (existing) {
          if (existing.status !== 'failed') return { row: existing, created: false, start: false };
          const row = await resetForRetry(tx, existing, user, now);
          await consume(tx, user.id, 'natal', row.id);
          return { row, created: false, start: true };
        }
      }

      if (prepared.dedup && req.kind !== 'yesno' && isDedupKind(req.kind)) {
        const dup = await findQuestionDuplicate(tx, user.id, req.kind, prepared.dedup, now);
        // Дедуп отдаёт reading с другим ключом: вид тот же, sameKey ниже пропустит.
        if (dup) return { row: dup, created: false, start: false, duplicate: true };
      }

      if (prepared.horary) {
        const { computed } = prepared.horary;
        // За полярным кругом и при нерадикальной карте кредит не списываем и LLM не зовём:
        // reading сразу закрыт (failed с понятным текстом или done с ответом «пока рано»).
        if (computed.kind === 'unsupported_latitude' || !computed.radical) {
          const done = computed.kind === 'ok';
          const [row] = await tx
            .insert(readings)
            .values({
              userId: user.id,
              kind: 'horary',
              source: 'free',
              status: done ? 'done' : 'failed',
              idempotencyKey: req.idempotency_key,
              questionId: prepared.questionId,
              input: prepared.input,
              output: done ? notRadicalOutput(computed.input) : null,
              createdAt: now,
              completedAt: now,
            })
            .returning();
          if (!row) throw new Error('insert reading returned nothing');
          await track(tx, user.id, 'reading_created', {
            kind: 'horary',
            source: 'free',
            outcome: done ? 'not_radical' : 'unsupported_latitude',
          });
          return { row, created: true, start: false };
        }
      }

      if (req.kind === 'followup' && prepared.parentId) {
        const [cnt] = await tx
          .select({ n: sql<string>`count(*)` })
          .from(readings)
          .where(
            and(
              eq(readings.parentId, prepared.parentId),
              eq(readings.kind, 'followup'),
              ne(readings.status, 'failed'),
            ),
          );
        if (Number(cnt?.n ?? 0) >= FREE_LIMITS.followupsPerParent) {
          throw new AppError(
            'limit_reached',
            `К одному раскладу можно задать до ${FREE_LIMITS.followupsPerParent} уточнений`,
            429,
          );
        }
      }

      const usage = await freeUsageToday(tx, user, now);
      // «Да или нет» только бесплатное, раз в локальные сутки: повтор не продаём, зовём глубже.
      if (req.kind === 'yesno' && usage.yesno >= FREE_LIMITS.yesnoPerDay) {
        throw new AppError('limit_reached', YESNO_LIMIT_MESSAGE, 429);
      }
      const source: 'free' | 'credit' =
        req.kind === 'matrix_portrait' || req.kind === 'yesno' ? 'free' : 'credit';

      const [row] = await tx
        .insert(readings)
        .values({
          userId: user.id,
          kind: req.kind,
          source,
          status: 'pending',
          idempotencyKey: req.idempotency_key,
          questionId: prepared.questionId,
          parentId: prepared.parentId,
          pairId: prepared.pairId ?? null,
          input: prepared.input,
          isFallback: source === 'free' && overFreeCap(usage),
          // Хорар: момент карты совпадает с created_at.
          ...(prepared.horary ? { createdAt: now } : {}),
        })
        .returning();
      if (!row) throw new Error('insert reading returned nothing');

      if (source === 'credit') {
        if (!creditKind) throw new Error(`no credit kind for ${req.kind}`);
        await consume(tx, user.id, creditKind, row.id);
        if (req.kind === 'tarot3' && (await isWelcomeGiftSpend(tx, user.id))) {
          await track(tx, user.id, 'welcome_gift_used');
        }
        // Небо не ответило (вердикт движка `unclear`): объяснение она получит, а расклад сразу
        // возвращается в запас. Купить вопрос всё равно нужно: исход заранее неизвестен.
        if (prepared.horary?.computed.kind === 'ok') {
          if (prepared.horary.computed.input.judgement.verdict === 'unclear') {
            await refundUnclear(tx, row.id);
            await track(tx, user.id, 'horary_unclear_refund');
          }
        }
      }
      await track(tx, user.id, 'reading_created', { kind: req.kind, source });
      return { row, created: true, start: true };
    });
  } catch (err) {
    if (err instanceof AppError && err.code === 'payment_required' && creditKind) {
      // Талон покупки: первой покупке предлагаем стартовый набор, дальше пакет. Ссылку на инвойс
      // готовим сразу для предложенного варианта; другой вариант клиент закажет через POST /orders.
      const firstPurchase = !(await hasPurchased(deps.db, user.id));
      const sku: SkuId = packsFor(creditKind, { firstPurchase }).preferred;
      const url = deps.invoiceUrl ? await deps.invoiceUrl(user.id, sku) : null;
      throw new AppError(err.code, err.message, err.status, { sku, invoice_url: url });
    }
    throw err;
  }

  if (outcome.start) deps.runner.start(outcome.row.id);
  if (outcome.duplicate)
    return { reading: toReadingView(outcome.row), created: false, duplicate: true };
  if (!outcome.created && !outcome.start) return sameKey(outcome.row);
  return { reading: toReadingView(outcome.row), created: outcome.created };
}

// ---------- карта дня ----------

export interface DailyResult {
  localDate: string;
  reading: Reading;
  /** true: листок оторван этим вызовом (карты дня за эти сутки ещё не было). */
  torn: boolean;
  /** Сколько листков подряд оторвано, считая этот. */
  streak: number;
}

async function findDaily(db: DbOrTx, userId: number, day: string): Promise<ReadingRow | null> {
  const [row] = await db
    .select({ reading: readings })
    .from(dailyCards)
    .innerJoin(readings, eq(readings.id, dailyCards.readingId))
    .where(and(eq(dailyCards.userId, userId), eq(dailyCards.localDate, day)));
  return row?.reading ?? null;
}

/** Дальше этого серию не считаем: год листков подряд и так предел календаря. */
const STREAK_LOOKBACK = 400;

/**
 * Сколько листков подряд оторвано к дате `day`: серия заканчивается в `day`, а если этот листок
 * ещё висит, то накануне (сегодняшний день серию не рвёт, пока не кончился).
 */
export async function leafStreak(db: DbOrTx, userId: number, day: string): Promise<number> {
  const rows = await db
    .select({ d: sql<string>`${dailyCards.localDate}::text` })
    .from(dailyCards)
    .where(and(eq(dailyCards.userId, userId), sql`${dailyCards.localDate} <= ${day}::date`))
    .orderBy(desc(dailyCards.localDate))
    .limit(STREAK_LOOKBACK);
  const days = new Set(rows.map((r) => r.d));
  let cursor = days.has(day) ? day : shiftIsoDate(day, -1);
  let n = 0;
  while (days.has(cursor)) {
    n++;
    cursor = shiftIsoDate(cursor, -1);
  }
  return n;
}

/**
 * Карта дня на листке (реконцепт «Личный альманах»): одна запись `daily_cards(user_id, local_date)`
 * за локальные сутки. Без LLM: карту считает `core` из id и даты, текст берётся из колоды, так что
 * reading сразу `done` и листок показывается мгновенно. Первый вызов за сутки и есть «оторвать
 * листок»: он пишет `leaf_torn`. Гонку держат блокировка строки users и первичный ключ daily_cards.
 * Онбординг не нужен: дата рождения карте дня не нужна.
 */
export async function getOrCreateDaily(deps: ReadingsDeps, user: User): Promise<DailyResult> {
  const now = deps.now?.() ?? new Date();
  const day = localDate(user.tz, now);
  const existing = await findDaily(deps.db, user.id, day);
  if (existing && existing.status === 'done') {
    return {
      localDate: day,
      reading: toReadingView(existing),
      torn: false,
      streak: await leafStreak(deps.db, user.id, day),
    };
  }

  return deps.db.transaction(async (tx) => {
    await lockUser(tx, user.id);
    const again = await findDaily(tx, user.id, day);
    if (again && again.status === 'done') {
      return {
        localDate: day,
        reading: toReadingView(again),
        torn: false,
        streak: await leafStreak(tx, user.id, day),
      };
    }
    const drawn = drawDaily(user.id, day, deps.deck ?? 'majors');
    const values = {
      status: 'done',
      input: { spread: 'daily_card', deck: deps.deck ?? 'majors', cards: [drawn], local_date: day },
      output: dailyLeafText(drawn),
      isFallback: false,
      completedAt: now,
    } as const;
    let row: ReadingRow | undefined;
    if (again) {
      // Запись старого образца (карта дня через LLM), которая не доехала: печатаем из колоды.
      [row] = await tx.update(readings).set(values).where(eq(readings.id, again.id)).returning();
    } else {
      [row] = await tx
        .insert(readings)
        .values({
          userId: user.id,
          kind: 'daily_card',
          source: 'free',
          // Двоеточие запрещено в клиентском idempotency_key (контракт), так что POST /readings
          // не может занять ключ карты дня.
          idempotencyKey: `daily:${day}`,
          ...values,
        })
        .returning();
      if (row) {
        await tx.insert(dailyCards).values({ userId: user.id, localDate: day, readingId: row.id });
      }
    }
    if (!row) throw new Error('daily reading was not saved');
    const streak = await leafStreak(tx, user.id, day);
    if (!again) {
      await track(tx, user.id, 'reading_created', { kind: 'daily_card', source: 'free' });
      await track(tx, user.id, 'leaf_torn', { streak });
    }
    return { localDate: day, reading: toReadingView(row), torn: !again, streak };
  });
}

/** Статусы, в которых reading ещё генерируется. */
export const ACTIVE_STATUSES = ['pending', 'generating'] as const;
