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

/**
 * В каком роде писать о человеке в ответах: женский, мужской или без рода. Выбирает сам человек
 * при знакомстве или в настройках; пока не выбрал, тексты пишутся без рода.
 */
export const ADDRESS_FORMS = ['f', 'm', 'neutral'] as const;
export const AddressForm = z.enum(ADDRESS_FORMS, {
  error: 'Выбери, в каком роде писать: в женском, в мужском или без рода',
});
export type AddressForm = z.infer<typeof AddressForm>;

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
  address: AddressForm,
  onboarded: z.boolean(),
  is_admin: z.boolean(),
  /** Баланс кредитов по видам (`credit_kind → количество`), только положительные. */
  balances: z.record(z.string(), z.number().int()).optional(),
  limits: FreeLimitsToday.optional(),
  /**
   * Покупок ещё не было (только в `GET /me`): талон покупки по умолчанию предлагает стартовый
   * набор. Решает всё равно сервер: `tarot3_start` второй раз он не продаст.
   */
  first_purchase: z.boolean().optional(),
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
  address: AddressForm.optional(),
});
export type OnboardingRequest = z.infer<typeof OnboardingRequest>;

/** Утренний листок приходит не раньше 8:00 по местному времени: ночью и рано утром молчим. */
export const PUSH_HOUR_MIN = 8;
export const PUSH_HOUR_MAX = 12;

export const PatchMeRequest = z
  .object({
    city_id: z.number().int().positive(),
    push_enabled: z.boolean(),
    push_hour: z
      .number()
      .int()
      .min(PUSH_HOUR_MIN, `Час от ${PUSH_HOUR_MIN} до ${PUSH_HOUR_MAX}`)
      .max(PUSH_HOUR_MAX, `Час от ${PUSH_HOUR_MIN} до ${PUSH_HOUR_MAX}`),
    tz: z.string().min(1),
    address: AddressForm,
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

// ---------- Натальная карта (бесплатный калькулятор) ----------

/**
 * `POST /natal`: карта по дате, времени и городу рождения. Ничего не сохраняется: это
 * калькулятор. `birth_time: null` — время неизвестно, карта на полдень без домов.
 */
export const NatalRequest = z.object({
  birth_date: isoDate,
  birth_time: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Время в формате ЧЧ:ММ')
    .nullable(),
  city_id: z.number().int().positive(),
});
export type NatalRequest = z.infer<typeof NatalRequest>;

export const NatalPointView = z.object({
  id: z.enum([
    'sun',
    'moon',
    'mercury',
    'venus',
    'mars',
    'jupiter',
    'saturn',
    'uranus',
    'neptune',
    'pluto',
    'node',
  ]),
  lon: z.number(),
  sign: z.string(),
  degree_in_sign: z.number(),
  house: z.number().int().min(1).max(12).nullable(),
  retrograde: z.boolean(),
});
export type NatalPointView = z.infer<typeof NatalPointView>;

export const NatalChartResponse = z.object({
  moment_utc: z.string(),
  time_known: z.boolean(),
  city: z.object({ id: z.number().int(), name_ru: z.string(), tz: z.string() }),
  /** null без времени рождения. Порфирий выше 66° широты, где Плацид не строится. */
  house_system: z.enum(['placidus', 'porphyry']).nullable(),
  asc: z.number().nullable(),
  mc: z.number().nullable(),
  cusps: z.array(z.number()).length(12).nullable(),
  points: z.array(NatalPointView),
  aspects: z.array(
    z.object({
      a: z.string(),
      b: z.string(),
      kind: z.enum(['conjunction', 'sextile', 'square', 'trine', 'opposition']),
      orb: z.number(),
    }),
  ),
});
export type NatalChartResponse = z.infer<typeof NatalChartResponse>;

/**
 * `POST /cities/nearest {lat, lon}`: ближайший город справочника к точке из Telegram
 * LocationManager. Координаты в теле, не в URL (URL попадает в логи прокси и историю). Нужны только
 * для поиска, сервер их не хранит и не пишет в лог; клиент округляет их до двух знаков (около км).
 */
export const NearestCityRequest = z.object({
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
});
export type NearestCityRequest = z.infer<typeof NearestCityRequest>;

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
  'natal_full',
]);
export type ReadingKind = z.infer<typeof ReadingKind>;

/** Продукт, который можно выбрать для вопроса. Цена приходит только с сервера. */
export const QuestionOption = z.object({
  kind: ReadingKind,
  /** SKU для покупки; null у бесплатной ступени (одна карта «да/нет» не продаётся). */
  sku: z.string().nullable(),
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
  /**
   * Полный разбор пары, нужен `pair_id`. Купить может любая из пары, reading один на пару:
   * если он уже открыт, ответ 200 с ним же и без списания.
   */
  'compat_full',
  /**
   * Толкование натальной карты, нужен `natal` (дата, время, город). Карту считает сервер. Та же
   * карта второй раз не списывает: ответ 200 с уже открытым толкованием.
   */
  'natal_full',
]);
export type CreatableReadingKind = z.infer<typeof CreatableReadingKind>;

export const CreateReadingRequest = z
  .object({
    kind: CreatableReadingKind,
    question_id: z.uuid().optional(),
    parent_id: z.uuid().optional(),
    /** Только `compat_full`: пара из `/compat`. */
    pair_id: z.uuid().optional(),
    /** Только `natal_full`: данные рождения, как для `POST /natal`. */
    natal: NatalRequest.optional(),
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
  /** Хорар с вердиктом `unclear`: небо не ответило, расклад вернулся в запас. */
  refunded: z.boolean().optional(),
});
export type ReadingOutput = z.infer<typeof ReadingOutput>;

export const Reading = z.object({
  id: z.uuid(),
  kind: ReadingKind,
  status: ReadingStatus,
  source: z.string(),
  question_id: z.uuid().nullable(),
  parent_id: z.uuid().nullable(),
  /** Совместимость: пара, которой принадлежит reading (экран `/compat/:pair_id`). */
  pair_id: z.uuid().nullable().optional(),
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
   * Только `POST /readings` расклада на вопрос (три карты, пять карт, хорар): тот же вопрос тем же
   * способом уже задан за последние сутки, вернули прошлый ответ, кредит не списан.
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
  'tarot3',
  'tarot3_start',
  'tarot3_x5',
  'tarot_he_thinks',
  'followup5',
  'matrix_full',
  'compat_full',
  'horary1',
  'horary3',
  'natal_full',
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

// ---------- Совместимость и рефералка (срез 19) ----------

/** Ссылка на Mini App с параметром запуска: `https://t.me/<bot>/app?startapp=<param>`. */
export const COMPAT_START_PREFIX = 'compat_';
export const REF_START_PREFIX = 'ref_';
/** Открыть экран пары из сообщения бота: `pair_<pair_id>` (только навигация, без побочных эффектов). */
export const PAIR_START_PREFIX = 'pair_';
/** Утренний пуш (кусок 21): `push_<yyyymmdd>` (локальная дата получательницы), открывает карту дня. */
export const PUSH_START_PREFIX = 'push_';
export const PUSH_START_PARAM = /^push_(\d{8})$/;

/** `POST /compat/invites`: новая ссылка-приглашение (одна ссылка = одна пара). */
export const CompatInviteResponse = z.object({
  code: z.string(),
  /** `https://t.me/<bot>/app?startapp=compat_<code>`. */
  link: z.string(),
  /** Готовый текст для шеринга (без персданных, только имя из профиля автора). */
  share_text: z.string(),
  /**
   * id prepared-сообщения для `WebApp.shareMessage` (Bot API 8.0). null: бот не смог его
   * подготовить, клиент делится обычной ссылкой (`t.me/share/url`).
   */
  prepared_message_id: z.string().nullable(),
});
export type CompatInviteResponse = z.infer<typeof CompatInviteResponse>;

export const PARTNER_NAME_MAX = 40;

/** `POST /compat/manual`: дата второго человека вводится вручную («я и он»). */
export const CompatManualRequest = z
  .object({
    partner_name: z
      .string()
      .trim()
      .min(1, 'Напиши, как его или её зовут')
      .max(PARTNER_NAME_MAX, `Имя не длиннее ${PARTNER_NAME_MAX} символов`),
    partner_birth: isoDate,
  })
  .strict();
export type CompatManualRequest = z.infer<typeof CompatManualRequest>;

export const CompatManualResponse = z.object({ pair_id: z.uuid() });
export type CompatManualResponse = z.infer<typeof CompatManualResponse>;

/**
 * `GET /compat/:pair_id`: пара глазами участницы. Дат рождения в ответе нет ни у кого: только
 * имя второго человека (имя из профиля для пары по ссылке, введённое имя для ручной пары).
 */
export const CompatPair = z.object({
  pair_id: z.uuid(),
  /** owner: создала пару (пригласила или ввела дату), partner: пришла по ссылке. */
  role: z.enum(['owner', 'partner']),
  mode: z.enum(['link', 'manual']),
  partner_name: z.string().nullable(),
  teaser: Reading.nullable(),
  /** Полный разбор, если его уже открыла любая из пары. */
  full: Reading.nullable(),
  full_open: z.boolean(),
  /** Цена полного разбора (только с сервера) и есть ли у этой участницы кредит `compat`. */
  offer: z.object({ sku: z.string(), stars: z.number().int(), has_credit: z.boolean() }),
  created_at: z.string(),
});
export type CompatPair = z.infer<typeof CompatPair>;

/** `GET /compat`: пары участницы, новые сверху. */
export const CompatPairBrief = z.object({
  pair_id: z.uuid(),
  role: z.enum(['owner', 'partner']),
  mode: z.enum(['link', 'manual']),
  partner_name: z.string().nullable(),
  full_open: z.boolean(),
  created_at: z.string(),
});
export type CompatPairBrief = z.infer<typeof CompatPairBrief>;

export const CompatPairsResponse = z.object({ items: z.array(CompatPairBrief) });
export type CompatPairsResponse = z.infer<typeof CompatPairsResponse>;

/**
 * Что сервер сделал с параметром запуска (`start_param` из initData) в `POST /auth`.
 * - `paired`: пара по ссылке готова (или уже была у этой участницы), можно открыть тизер;
 * - `pending`: ссылка закреплена за ней, пара появится после онбординга;
 * - `own`: это её собственная ссылка, ничего не изменилось;
 * - `used`: ссылку уже открыл другой человек;
 * - `not_found`: такой ссылки нет.
 */
export const StartOutcome = z.object({
  kind: z.literal('compat'),
  status: z.enum(['paired', 'pending', 'own', 'used', 'not_found']),
  pair_id: z.uuid().nullable(),
});
export type StartOutcome = z.infer<typeof StartOutcome>;

export const AuthResponse = Me.extend({
  start: StartOutcome.optional(),
  /**
   * Имя подруги, по чьей ссылке она пришла, пока онбординг не пройден: после первого листка
   * показываем «{Имя} дарит тебе расклад на три карты». null: пришла сама или подарок уже выдан.
   */
  gift_from: z.string().nullable().optional(),
});
export type AuthResponse = z.infer<typeof AuthResponse>;

/** Ответ онбординга: если она пришла по ссылке совместимости, `compat_pair_id` новой пары. */
export const OnboardingResponse = Me.extend({
  compat_pair_id: z.uuid().nullable().optional(),
  /** true: этим онбордингом в запас лёг подарок к первому листку (расклад на три карты). */
  welcome_gift: z.boolean().optional(),
});
export type OnboardingResponse = z.infer<typeof OnboardingResponse>;

/** `GET /referrals`: реферальная ссылка и счётчики. */
export const ReferralsResponse = z.object({
  link: z.string(),
  share_text: z.string(),
  /** Пришли по ссылке (новые пользователи). */
  invited: z.number().int().nonnegative(),
  /** Из них завершили онбординг и получили подарок. */
  rewarded: z.number().int().nonnegative(),
  /** Сколько наград пригласившей осталось в текущем окне 30 дней. */
  rewards_left: z.number().int().nonnegative(),
});
export type ReferralsResponse = z.infer<typeof ReferralsResponse>;

/** `POST /referrals/share`: prepared-сообщение со ссылкой для `shareMessage` (или null). */
export const ReferralShareResponse = z.object({ prepared_message_id: z.string().nullable() });
export type ReferralShareResponse = z.infer<typeof ReferralShareResponse>;

// ---------- Шеринг (срез 20) ----------

/**
 * `POST /share/:reading_id`: картинка 1080×1920 для сторис (рендер при первом вызове, дальше из
 * кэша) и всё, что нужно для `shareToStory` и `shareMessage`. Доступно владелице reading и
 * участницам пары; чужой reading отвечает 404, ещё не готовый 409.
 */
export const ShareResponse = z.object({
  /** Публичная ссылка на PNG (`/share/<key>.png`, кэш на год). */
  image_url: z.string(),
  /** Подпись к сторис, до 200 символов («карта дня · Звезда»). */
  text: z.string(),
  /** Виджет-ссылка в сторис (Telegram показывает её только у Premium): реферальная ссылка. */
  widget_link: z.object({ url: z.string(), name: z.string() }),
  /** id prepared-сообщения с картинкой для `shareMessage`; null: бот не настроен или отказал. */
  prepared_message_id: z.string().nullable(),
});
export type ShareResponse = z.infer<typeof ShareResponse>;

// ---------- Аналитика (срез 22) ----------

/** Короткий код (вид, результат действия): буквы, цифры, `_`. Свободный текст сюда не пролезет. */
const EventCode = z.string().regex(/^[a-z][a-z0-9_]{0,39}$/);

/**
 * Клиентские события из docs/business-processes.md 4 и схема props каждого. Только виды, SKU и
 * коды: никаких текстов вопросов, имён и дат рождения (CLAUDE.md, правило 4). Неизвестные ключи
 * в props событие отклоняют. `onboarding_completed` и `app_opened` пишет сервер, клиенту нельзя.
 */
export const CLIENT_EVENT_PROPS = {
  onboarding_started: z.strictObject({}),
  free_result_viewed: z.strictObject({ kind: ReadingKind }),
  paywall_shown: z.strictObject({ sku: SkuId }),
  invoice_opened: z.strictObject({ sku: SkuId }),
  paywall_cancelled: z.strictObject({ sku: SkuId }),
  compat_invite_shared: z.strictObject({}),
  /** Отправила подруге подарок (свою ссылку). */
  gift_sent: z.strictObject({}),
  /** Открыла пилюлю «N в запасе». */
  stock_opened: z.strictObject({}),
  /** Лесенка «Как ответить»: какие ступени показали и какую выбрали. */
  ladder_shown: z.strictObject({ options: z.array(ReadingKind).min(1).max(6) }),
  ladder_selected: z.strictObject({ tier: ReadingKind }),
  /** На талоне покупки показали стартовый набор. */
  starter_shown: z.strictObject({}),
  /** Тот же вопрос за сутки: показали прошлый ответ вместо покупки. */
  dup_question_shown: z.strictObject({ kind: ReadingKind }),
  share_story: z.strictObject({ kind: ReadingKind, result: EventCode }),
  share_message: z.strictObject({ kind: ReadingKind, result: EventCode }),
  /** Дата пуша из `push_<yyyymmdd>` (не дата рождения). */
  push_opened: z.strictObject({ date: z.string().regex(/^\d{8}$/) }),
  /** Бесплатный калькулятор матрицы посчитал дату; `own`: свою (дату не шлём). */
  matrix_calc_viewed: z.strictObject({ own: z.boolean() }),
  /** Бесплатный калькулятор натала построил карту; `time_known`: со временем рождения. */
  natal_calc_viewed: z.strictObject({ time_known: z.boolean() }),
} as const;

export type ClientEventName = keyof typeof CLIENT_EVENT_PROPS;
export const CLIENT_EVENT_NAMES = Object.keys(CLIENT_EVENT_PROPS) as ClientEventName[];
export type ClientEventProps = {
  [K in ClientEventName]: z.input<(typeof CLIENT_EVENT_PROPS)[K]>;
};

/** Не больше событий за один `POST /events`. */
export const EVENTS_BATCH_MAX = 20;

/**
 * `POST /events`: батч клиентских событий. Имя и props проверяются по одному: событие с чужим
 * именем или неверными props отбрасывается (`rejected`), остальные пишутся.
 */
export const EventsRequest = z.object({
  events: z
    .array(
      z.object({
        name: z.string().max(64),
        props: z.record(z.string(), z.unknown()).default({}),
        /** Время на клиенте (ISO). Сервер пишет свой ts, это поле справочное. */
        ts: z.string().max(40).optional(),
      }),
    )
    .min(1)
    .max(EVENTS_BATCH_MAX),
});
export type EventsRequest = z.infer<typeof EventsRequest>;

export const EventsResponse = z.object({
  accepted: z.number().int().nonnegative(),
  rejected: z.number().int().nonnegative(),
});
export type EventsResponse = z.infer<typeof EventsResponse>;

// ---------- Листок дня (редизайн «Отрывной календарь») ----------

export const MoonPhaseId = z.enum([
  'new',
  'waxing_crescent',
  'first_quarter',
  'waxing_gibbous',
  'full',
  'waning_gibbous',
  'last_quarter',
  'waning_crescent',
]);
export type MoonPhaseId = z.infer<typeof MoonPhaseId>;

/**
 * Астрономия и календарь одного дня (`packages/core/src/almanac`): считает код, клиент только
 * показывает. Небо на полдень UTC этой даты.
 */
export const Almanac = z.object({
  date: isoDate,
  year: z.number().int(),
  /** 1..12. */
  month: z.number().int().min(1).max(12),
  day: z.number().int().min(1).max(31),
  /** 0 = воскресенье … 6 = суббота. */
  weekday: z.number().int().min(0).max(6),
  month_ru: z.string(),
  weekday_ru: z.string(),
  day_of_year: z.number().int(),
  days_in_year: z.number().int(),
  days_to_new_year: z.number().int(),
  moon: z.object({
    phase: MoonPhaseId,
    /** Элонгация Луны от Солнца, [0, 360): 0 новолуние, 180 полнолуние. */
    elongation: z.number(),
    /** Освещённая доля диска, 0..1. */
    illumination: z.number(),
    /** «Луна растёт». */
    label_ru: z.string(),
    /** «первая четверть». */
    detail_ru: z.string(),
    next: z.object({
      kind: z.enum(['full', 'new']),
      days: z.number().int().nonnegative(),
      /** «до полнолуния 7 дней». */
      text_ru: z.string(),
    }),
  }),
  sun: z.object({ sign: z.string(), text_ru: z.string() }),
  /** Народная примета про кошку на этот день. */
  omen: z.string(),
  /** Событие неба в этот день (новолуние, полнолуние); null в обычный день. */
  event: z
    .object({
      kind: z.enum(['new_moon', 'full_moon']),
      /** Знак, в котором Луна в момент события. */
      sign: z.string(),
      title_ru: z.string(),
      text_ru: z.string(),
    })
    .nullable(),
  /** Красный день календаря: воскресенье или событие неба. Число печатается киноварью. */
  red: z.boolean(),
});
export type Almanac = z.infer<typeof Almanac>;

/** Строка «Вопросы дня» на листке: вопрос в нормализованном виде и короткий итог. */
export const LeafQuestion = z.object({
  reading_id: z.uuid(),
  kind: ReadingKind,
  /** null: вопрос был задуман про себя (да/нет без текста). */
  question: z.string().nullable(),
  /** «да», «скорее нет», «три карты». */
  answer: z.string(),
});
export type LeafQuestion = z.infer<typeof LeafQuestion>;

export const Leaf = z.object({
  date: isoDate,
  almanac: Almanac,
  /** Карта дня этого листка; null, если её не открывали. */
  daily: Reading.nullable(),
  questions: z.array(LeafQuestion),
});
export type Leaf = z.infer<typeof Leaf>;

/**
 * `GET /leaf`: сегодняшний листок и вчерашний (его отрывают утром). `yesterday: null`, если вчера
 * её ещё не было в приложении (первый день).
 */
export const LeafResponse = z.object({
  today: Leaf,
  yesterday: Leaf.nullable(),
  /** Сколько листков оторвано подряд, считая сегодняшний (или вчерашний, если сегодня ещё висит). */
  streak: z.number().int().nonnegative(),
});
export type LeafResponse = z.infer<typeof LeafResponse>;

export const LEAVES_LIMIT_MAX = 31;

/** `GET /leaves?before=&limit=`: прошлые листки, новые сверху (только дни, где что-то было). */
export const LeavesQuery = z.object({
  before: isoDate.optional(),
  limit: z.coerce.number().int().min(1).max(LEAVES_LIMIT_MAX).default(14),
});
export type LeavesQuery = z.infer<typeof LeavesQuery>;

export const LeavesResponse = z.object({
  items: z.array(Leaf),
  /** Дата для следующего `before`; null, если листков больше нет. */
  next_before: isoDate.nullable(),
});
export type LeavesResponse = z.infer<typeof LeavesResponse>;
