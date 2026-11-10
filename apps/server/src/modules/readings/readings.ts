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
  FOLLOWUP_PARENT_KINDS,
  FREE_LIMITS,
  READING_CREDIT_KIND,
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
import { consume, lockUser } from '../credits/credits';
import { recordEvent } from '../events/events';
import { allowedKindsFor, type StoredClassification } from '../questions/kinds';
import type { User } from '../users/users';
import {
  computeCompatInput,
  computeMatrix,
  drawTarot,
  followupInputSchema,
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
   * Хук для ссылки на оплату в ответе 402. Срез 10 (оплата) подставит createInvoiceLink,
   * пока ссылки нет и клиент получает `invoice_url: null`.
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
  if (!row) throw new AppError('not_found', 'Не нашла такой расклад', 404);
  return row;
}

/** Свой reading вместе с нормализованным вопросом (для `GET /readings/:id`). */
export async function getOwnReadingView(db: DbOrTx, userId: number, id: string): Promise<Reading> {
  const [row] = await db
    .select({ r: readings, question: questions.normalized })
    .from(readings)
    .leftJoin(questions, eq(questions.id, readings.questionId))
    .where(and(eq(readings.id, id), accessible(userId)));
  if (!row) throw new AppError('not_found', 'Не нашла такой расклад', 404);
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
  /** Только хорар: исход расчёта и нормализованный вопрос для дедупа. */
  horary?: { computed: HoraryComputation; normalized: string; text: string };
  /** Только compat_full: пара, где она участница. */
  pairId?: string;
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
  if (!q) throw new AppError('not_found', 'Не нашла такой вопрос', 404);
  return {
    id: q.id,
    normalized: q.normalized,
    text: q.text,
    classification: q.classification as StoredClassification,
  };
}

/** Дедуп хорара: «один вопрос, одна карта» за сутки (docs/business-processes.md 2.8 п. 4). */
export const HORARY_DEDUP_MS = 24 * 60 * 60 * 1000;

/**
 * Хорар того же пользователя на тот же вопрос за последние 24 ч: совпадает канон
 * (`canonicalQuestion`) нормализованного вопроса или исходного текста. Упавшие не считаются,
 * нерадикальные «пока рано» (`source: 'free'`, без списания) тоже: текст зовёт спросить позже.
 * Идущие (pending, generating) считаются: иначе второй ключ спишет второй кредит.
 * Сравнение в коде, а не в SQL: хораров за сутки у пользователя единицы, а канон один на оба места.
 */
async function findHoraryDuplicate(
  db: DbOrTx,
  userId: number,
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
        eq(readings.kind, 'horary'),
        ne(readings.status, 'failed'),
        ne(readings.source, 'free'),
        gt(readings.createdAt, new Date(now.getTime() - HORARY_DEDUP_MS)),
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

  switch (req.kind) {
    case 'yesno':
    case 'tarot3':
    case 'tarot5': {
      let questionId: string | null = null;
      if (req.question_id) {
        const q = await loadQuestion(deps.db, user.id, req.question_id);
        if (!allowedKindsFor(q.classification).includes(req.kind)) {
          throw bad('Для этого вопроса такой расклад не подходит');
        }
        questionId = q.id;
      }
      return { input: drawTarot(req.kind, rng, deck), questionId, parentId: null };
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
        horary: { computed, normalized: q.normalized, text: q.text },
      };
    }
  }
}

export interface CreateResult {
  reading: Reading;
  /** true: создан новый reading (201), false: вернули существующий (200). */
  created: boolean;
  /** Хорар: тот же вопрос за сутки, вернули прошлый ответ. */
  duplicate?: boolean;
}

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

      if (prepared.horary) {
        const dup = await findHoraryDuplicate(tx, user.id, prepared.horary, now);
        // Дедуп отдаёт reading с другим ключом: вид тот же, sameKey ниже пропустит.
        if (dup) return { row: dup, created: false, start: false, duplicate: true };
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
          await recordEvent(tx, user.id, 'reading_created', {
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
      let source: 'free' | 'credit';
      if (req.kind === 'matrix_portrait') source = 'free';
      else if (req.kind === 'yesno' && usage.yesno < FREE_LIMITS.yesnoPerDay) source = 'free';
      else source = 'credit';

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
      }
      await recordEvent(tx, user.id, 'reading_created', { kind: req.kind, source });
      return { row, created: true, start: true };
    });
  } catch (err) {
    if (
      err instanceof AppError &&
      err.code === 'payment_required' &&
      deps.invoiceUrl &&
      creditKind
    ) {
      const sku = err.extra?.sku as SkuId;
      const url = await deps.invoiceUrl(user.id, sku);
      throw new AppError(err.code, err.message, err.status, { ...err.extra, invoice_url: url });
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
}

async function findDaily(db: DbOrTx, userId: number, day: string): Promise<ReadingRow | null> {
  const [row] = await db
    .select({ reading: readings })
    .from(dailyCards)
    .innerJoin(readings, eq(readings.id, dailyCards.readingId))
    .where(and(eq(dailyCards.userId, userId), eq(dailyCards.localDate, day)));
  return row?.reading ?? null;
}

/**
 * Карта дня (docs/business-processes.md 2.3): одна запись `daily_cards(user_id, local_date)` за
 * локальные сутки. Первый запрос тянет карту и запускает генерацию, повторные отдают ту же запись.
 * Гонку держат блокировка строки users и первичный ключ daily_cards.
 */
export async function getOrCreateDaily(deps: ReadingsDeps, user: User): Promise<DailyResult> {
  const now = deps.now?.() ?? new Date();
  const day = localDate(user.tz, now);
  const existing = await findDaily(deps.db, user.id, day);
  if (existing && existing.status !== 'failed') {
    return { localDate: day, reading: toReadingView(existing) };
  }

  const { row, start } = await deps.db.transaction(async (tx) => {
    await lockUser(tx, user.id);
    const again = await findDaily(tx, user.id, day);
    if (again) {
      if (again.status !== 'failed') return { row: again, start: false };
      return { row: await resetForRetry(tx, again, user, now), start: true };
    }
    const usage = await freeUsageToday(tx, user, now);
    const input = {
      ...drawTarot('daily_card', deps.rng ?? cryptoRng, deps.deck ?? 'majors'),
      local_date: day,
    };
    const [inserted] = await tx
      .insert(readings)
      .values({
        userId: user.id,
        kind: 'daily_card',
        source: 'free',
        status: 'pending',
        // Двоеточие запрещено в клиентском idempotency_key (контракт), так что POST /readings
        // не может занять ключ карты дня.
        idempotencyKey: `daily:${day}`,
        input,
        isFallback: overFreeCap(usage),
      })
      .returning();
    if (!inserted) throw new Error('insert daily reading returned nothing');
    await tx.insert(dailyCards).values({ userId: user.id, localDate: day, readingId: inserted.id });
    await recordEvent(tx, user.id, 'reading_created', { kind: 'daily_card', source: 'free' });
    return { row: inserted, start: true };
  });
  if (start) deps.runner.start(row.id);
  return { localDate: day, reading: toReadingView(row) };
}

/** Статусы, в которых reading ещё генерируется. */
export const ACTIVE_STATUSES = ['pending', 'generating'] as const;
