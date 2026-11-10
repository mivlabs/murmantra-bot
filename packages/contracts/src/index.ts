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
  /** 409: для хорара нужен город (`PATCH /me {city_id}`). */
  'city_required',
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
  /** Город профиля (только в `GET /me`); null, если не выбран. */
  city: z
    .object({
      id: z.number().int(),
      name_ru: z.string(),
      admin1_ru: z.string().nullable(),
      country: z.string(),
    })
    .nullable()
    .optional(),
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

// ---------- Города (срез 17) ----------

export const CITY_QUERY_MAX = 64;

/** `GET /cities?q=`: поиск по русскому названию и алиасам («питер»), топ-10 по населению. */
export const CitiesQuery = z.object({
  q: z.string().trim().min(1, 'Напиши хотя бы одну букву').max(CITY_QUERY_MAX),
});
export type CitiesQuery = z.infer<typeof CitiesQuery>;

/** Город справочника (GeoNames, CC BY 4.0). Координаты клиенту не отдаём: считает сервер. */
export const City = z.object({
  id: z.number().int(),
  name_ru: z.string(),
  name_en: z.string(),
  /** ISO 3166-1 alpha-2. */
  country: z.string(),
  /** Регион по-русски («Мурманская область»), чтобы различать тёзок; null, если неизвестен. */
  admin1_ru: z.string().nullable(),
  tz: z.string(),
  population: z.number().int().nonnegative(),
});
export type City = z.infer<typeof City>;

export const CitiesResponse = z.object({ items: z.array(City) });
export type CitiesResponse = z.infer<typeof CitiesResponse>;

/**
 * `GET /cities/nearest?lat&lon`: ближайший город справочника к точке из Telegram LocationManager.
 * Координаты нужны только для поиска, сервер их не хранит и не пишет в лог; клиент округляет
 * их до двух знаков (около километра).
 */
export const NearestCityQuery = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lon: z.coerce.number().min(-180).max(180),
});
export type NearestCityQuery = z.infer<typeof NearestCityQuery>;

/** Дальше этого расстояния город не предлагаем: пусть найдёт поиском. */
export const NEAREST_CITY_MAX_KM = 200;

export const NearestCityResponse = z.object({
  /** null: в радиусе `NEAREST_CITY_MAX_KM` городов справочника нет. */
  city: City.nullable(),
});
export type NearestCityResponse = z.infer<typeof NearestCityResponse>;

/** Город профиля для показа («Кировск, Мурманская область»), поле `Me.city`. */
export type CityBrief = NonNullable<Me['city']>;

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
  /** Нужны `question_id` и город в профиле (иначе 409 `city_required`). */
  'horary',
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

/** Срок хорара от движка (`core/horary` estimateTiming), всегда ориентировочный. */
export const HoraryTiming = z.object({
  unit: z.enum(['days', 'weeks', 'months']),
  low: z.number().int(),
  high: z.number().int(),
  /** «ориентировочно 3–4 недели». */
  text_ru: z.string(),
});
export type HoraryTiming = z.infer<typeof HoraryTiming>;

export const ReadingOutput = ReadingText.extend({
  /**
   * Вердикт считает код, не LLM. Да/нет: `yes | no | maybe`. Хорар: `yes | no | unclear`
   * (вердикт движка правил).
   */
  verdict: z.enum(['yes', 'no', 'maybe', 'unclear']).optional(),
  /** Хорар: подпись вердикта крупно («Скорее да», «Скорее нет», «Пока рано»). */
  verdict_label: z.string().optional(),
  /** Хорар: срок, если движок его дал (только при `yes`). */
  timing: HoraryTiming.optional(),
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

export const ReadingResponse = z.object({
  reading: Reading,
  /**
   * Только `POST /readings` хорара: тот же вопрос уже задан за последние сутки, вернули прошлый
   * ответ, кредит не списан («один вопрос, одна карта»).
   */
  duplicate: z.boolean().optional(),
});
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

/** Планета на колесе хорарной карты. Долготы эклиптические, градусы 0..360. */
export const ChartWheelPlanet = z.object({
  id: z.enum(['sun', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn']),
  lon: z.number(),
  sign: z.string(),
  degree_in_sign: z.number(),
  house: z.number().int().min(1).max(12),
  retrograde: z.boolean(),
});
export type ChartWheelPlanet = z.infer<typeof ChartWheelPlanet>;

/**
 * `chart` (хорар): данные для отрисовки колеса. `cusps[0]` = куспид 1 дома (= ASC).
 * Аспекты карты в пределах орбов Лилли; `significators` подсвечивают планеты вопроса.
 */
export const StreamChart = z.object({
  moment_utc: z.string(),
  city: z.object({ id: z.number().int(), name_ru: z.string() }),
  asc: z.number(),
  mc: z.number(),
  cusps: z.array(z.number()).length(12),
  planets: z.array(ChartWheelPlanet),
  aspects: z.array(
    z.object({
      a: z.string(),
      b: z.string(),
      kind: z.string(),
      orb: z.number(),
      applying: z.boolean(),
    }),
  ),
  significators: z.object({
    querent: z.string(),
    quesited: z.string(),
    quesited_house: z.number().int().min(1).max(12),
  }),
  verdict: z.enum(['yes', 'no', 'unclear']),
  radical: z.boolean(),
});
export type StreamChart = z.infer<typeof StreamChart>;

/**
 * События потока по порядку: `cards` (таро), `chart` (хорар) или `input` (остальное) с тем, что
 * посчитал сервер, затем `delta`*, затем `done` или `error`. Пинги приходят SSE-комментариями.
 * Хорар, на который ответ без генерации (карта не радикальна), сразу получает `done`;
 * за полярным кругом `error` с кодом `unsupported_latitude`.
 */
export type ReadingStreamEvent =
  | { event: 'cards' | 'input'; data: Record<string, unknown> }
  | { event: 'chart'; data: StreamChart }
  | { event: 'delta'; data: StreamDelta }
  | { event: 'done'; data: StreamDone }
  | { event: 'error'; data: StreamError };
