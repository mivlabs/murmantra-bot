import { z } from 'zod';

export const ErrorCode = z.enum([
  'unauthorized',
  'not_onboarded',
  'payment_required',
  'limit_reached',
  'safety_refused',
  'not_found',
  'conflict',
  'validation_error',
  'internal',
  'unavailable',
]);
export type ErrorCode = z.infer<typeof ErrorCode>;

export const ApiError = z.object({
  error: z.object({ code: ErrorCode, message: z.string() }),
});
export type ApiError = z.infer<typeof ApiError>;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Дата в формате ГГГГ-ММ-ДД');

/** Бесплатные лимиты на сегодня (локальные сутки пользователя). */
export const FreeLimitsToday = z.object({
  /** Карту дня за сегодня ещё не открывала. */
  daily_card: z.boolean(),
  /** Бесплатный «да/нет» на сегодня ещё есть. */
  yesno_free: z.boolean(),
  /** Бесплатный портрет ещё не создан. */
  matrix_portrait: z.boolean(),
  /** Сколько бесплатных генераций осталось до предохранителя (сверх него шаблонный текст). */
  free_generations_left: z.number().int().nonnegative(),
});
export type FreeLimitsToday = z.infer<typeof FreeLimitsToday>;

/** Профиль. Балансы и лимиты отдаёт `GET /me` (в ответах `/auth`, онбординга и PATCH их нет). */
export const Me = z.object({
  id: z.number().int(),
  first_name: z.string(),
  username: z.string().nullable(),
  display_name: z.string().nullable(),
  birth_date: isoDate.nullable(),
  city_id: z.number().int().nullable(),
  tz: z.string(),
  ref_code: z.string(),
  push_enabled: z.boolean(),
  push_hour: z.number().int(),
  onboarded: z.boolean(),
  is_admin: z.boolean(),
  /** Баланс кредитов по видам (`credit_kind → количество`), только положительные. */
  balances: z.record(z.string(), z.number().int()).optional(),
  limits: FreeLimitsToday.optional(),
});
export type Me = z.infer<typeof Me>;

export const BIRTH_DATE_MIN = '1930-01-01';
export const DISPLAY_NAME_MAX = 40;

export const OnboardingRequest = z.object({
  display_name: z
    .string()
    .trim()
    .min(1, 'Напиши, как к тебе обращаться')
    .max(DISPLAY_NAME_MAX, `Имя не длиннее ${DISPLAY_NAME_MAX} символов`),
  birth_date: isoDate,
});
export type OnboardingRequest = z.infer<typeof OnboardingRequest>;

export const PatchMeRequest = z
  .object({
    city_id: z.number().int().positive(),
    push_enabled: z.boolean(),
    push_hour: z.number().int().min(6, 'Час от 6 до 12').max(12, 'Час от 6 до 12'),
    tz: z.string().min(1),
  })
  .partial()
  .strict();
export type PatchMeRequest = z.infer<typeof PatchMeRequest>;

// ---------- Вопросы и расклады (срез 09) ----------

export const QUESTION_MIN = 3;
export const QUESTION_MAX = 500;

/** Свободный текст вопроса или уточнения к раскладу. Лимит длины держим здесь, а не в коде роута. */
export const QuestionRequest = z
  .object({
    text: z
      .string()
      .trim()
      .min(QUESTION_MIN, 'Напиши вопрос чуть подробнее')
      .max(QUESTION_MAX, `Вопрос не длиннее ${QUESTION_MAX} символов`),
  })
  .strict();
export type QuestionRequest = z.infer<typeof QuestionRequest>;

export const QuestionTopic = z.enum(['love', 'work', 'money', 'friends', 'self', 'other']);
export type QuestionTopic = z.infer<typeof QuestionTopic>;

export const QuestionClassification = z.object({
  normalized_question: z.string(),
  topic: QuestionTopic,
  house: z.number().int().min(1).max(12),
  is_yes_no: z.boolean(),
});
export type QuestionClassification = z.infer<typeof QuestionClassification>;

/** Все виды reading из docs/data-model.md. */
export const ReadingKind = z.enum([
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
]);
export type ReadingKind = z.infer<typeof ReadingKind>;

/** Продукт, который можно выбрать для вопроса. Цена приходит только с сервера. */
export const QuestionOption = z.object({
  kind: ReadingKind,
  sku: z.string(),
  stars: z.number().int().nonnegative(),
  /** true: этот ответ сейчас бесплатный (бесплатный «да/нет» на сегодня). */
  free: z.boolean(),
  /** Уже есть купленный кредит этого вида. */
  has_credit: z.boolean(),
});
export type QuestionOption = z.infer<typeof QuestionOption>;

export const QuestionResponse = z.object({
  question_id: z.uuid(),
  classification: QuestionClassification,
  options: z.array(QuestionOption),
});
export type QuestionResponse = z.infer<typeof QuestionResponse>;

/** Текст ответа (формат LLM-разметки после парсинга). */
export const ReadingText = z.object({
  title: z.string(),
  paragraphs: z.array(z.string()),
  advice: z.string(),
  quote: z.string(),
});
export type ReadingText = z.infer<typeof ReadingText>;

/** 422 safety_refused: вопрос на запретную тему или кризис, гадать не будем. */
export const SafetyRefusedError = ApiError.extend({
  refusal: ReadingText,
  crisis: z.boolean(),
});
export type SafetyRefusedError = z.infer<typeof SafetyRefusedError>;

/**
 * 402 payment_required: кредита нет. Сервер сразу создаёт order и кладёт ссылку на инвойс;
 * `invoice_url: null`, если ссылку создать не удалось (тогда клиент зовёт `POST /orders`).
 */
export const PaymentRequiredError = ApiError.extend({
  sku: z.string(),
  invoice_url: z.string().nullable(),
});
export type PaymentRequiredError = z.infer<typeof PaymentRequiredError>;

/** Виды, которые создаются через `POST /readings` в MVP. Карта дня идёт через `GET /daily`. */
export const CreatableReadingKind = z.enum([
  'yesno',
  'tarot3',
  'tarot5',
  'followup',
  'matrix_portrait',
  'matrix_full',
]);
export type CreatableReadingKind = z.infer<typeof CreatableReadingKind>;

export const CreateReadingRequest = z
  .object({
    kind: CreatableReadingKind,
    question_id: z.uuid().optional(),
    parent_id: z.uuid().optional(),
    /** Ключ на одно намерение пользователя: повтор с ним не спишет второй кредит. */
    idempotency_key: z
      .string()
      .min(8, 'idempotency_key от 8 символов')
      .max(100, 'idempotency_key до 100 символов')
      .regex(/^[A-Za-z0-9_-]+$/, 'idempotency_key: латиница, цифры, _ и -'),
  })
  .strict();
export type CreateReadingRequest = z.infer<typeof CreateReadingRequest>;

export const ReadingStatus = z.enum(['pending', 'generating', 'done', 'failed']);
export type ReadingStatus = z.infer<typeof ReadingStatus>;

export const ReadingOutput = ReadingText.extend({
  /** Только для да/нет: вердикт считает код, не LLM. */
  verdict: z.enum(['yes', 'no', 'maybe']).optional(),
});
export type ReadingOutput = z.infer<typeof ReadingOutput>;

export const Reading = z.object({
  id: z.uuid(),
  kind: ReadingKind,
  status: ReadingStatus,
  source: z.string(),
  question_id: z.uuid().nullable(),
  parent_id: z.uuid().nullable(),
  /** Что посчитал сервер: карты, точки матрицы. Формат зависит от kind. */
  input: z.record(z.string(), z.unknown()),
  output: ReadingOutput.nullable(),
  is_fallback: z.boolean(),
  created_at: z.string(),
  completed_at: z.string().nullable(),
  /**
   * Вопрос в нормализованном виде (`normalized_question` классификации), без исходного текста.
   * Есть в `GET /readings` и `GET /readings/:id`; `null`, если вопроса нет. В остальных ответах
   * (создание, поток, карта дня) поля нет.
   */
  question: z.string().nullable().optional(),
});
export type Reading = z.infer<typeof Reading>;

export const ReadingResponse = z.object({ reading: Reading });
export type ReadingResponse = z.infer<typeof ReadingResponse>;

export const ReadingsQuery = z.object({
  kind: ReadingKind.optional(),
  /** Все виды, кроме этого: общая история без уточнений (`exclude_kind=followup`). */
  exclude_kind: ReadingKind.optional(),
  /** Только дети этого reading (уточнения к раскладу). */
  parent_id: z.uuid().optional(),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type ReadingsQuery = z.infer<typeof ReadingsQuery>;

export const ReadingsPage = z.object({
  items: z.array(Reading),
  next_cursor: z.string().nullable(),
});
export type ReadingsPage = z.infer<typeof ReadingsPage>;

export const DailyResponse = z.object({
  local_date: z.string(),
  reading: Reading,
});
export type DailyResponse = z.infer<typeof DailyResponse>;

/** SKU каталога (packages/core/src/catalog). Цены знает только сервер. */
export const SkuId = z.enum([
  'yesno_extra',
  'tarot3',
  'tarot_he_thinks',
  'followup5',
  'matrix_full',
  'compat_full',
  'horary1',
  'horary3',
]);
export type SkuId = z.infer<typeof SkuId>;

/** `POST /orders`: только SKU, сумму и кредиты сервер берёт из каталога. */
export const CreateOrderRequest = z.object({ sku: SkuId }).strict();
export type CreateOrderRequest = z.infer<typeof CreateOrderRequest>;

export const CreateOrderResponse = z.object({
  order_id: z.uuid(),
  /** Ссылка для `WebApp.openInvoice`. */
  invoice_url: z.string(),
});
export type CreateOrderResponse = z.infer<typeof CreateOrderResponse>;

// ---------- SSE `GET /readings/:id/stream` ----------

/** `delta`: очередной кусок текста. После переподключения сервер шлёт весь накопленный текст одной дельтой. */
export const StreamDelta = z.object({ text: z.string() });
export type StreamDelta = z.infer<typeof StreamDelta>;

/** `done`: готовый reading. */
export const StreamDone = z.object({ reading: Reading });
export type StreamDone = z.infer<typeof StreamDone>;

/** `error`: генерация упала (кредит уже вернулся). */
export const StreamError = z.object({ code: z.string(), message: z.string() });
export type StreamError = z.infer<typeof StreamError>;

/**
 * События потока по порядку: `cards` (таро) или `input` (остальное) с тем, что посчитал сервер,
 * затем `delta`*, затем `done` или `error`. Пинги приходят SSE-комментариями.
 */
export type ReadingStreamEvent =
  | { event: 'cards' | 'input'; data: Record<string, unknown> }
  | { event: 'delta'; data: StreamDelta }
  | { event: 'done'; data: StreamDone }
  | { event: 'error'; data: StreamError };
