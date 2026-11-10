/**
 * Каталог продуктов MVP (docs/business-processes.md раздел 1). Единый источник цен, видов кредитов
 * и бесплатных лимитов для сервера. Позиции v2 (tarot7_relations, week_unlimited) сюда не входят.
 */

export const CREDIT_KINDS = [
  'yesno',
  'tarot3',
  'tarot5',
  'followup',
  'matrix_full',
  'compat',
  'horary',
] as const;
export type CreditKind = (typeof CREDIT_KINDS)[number];

export const SKU_IDS = [
  'yesno_extra',
  'tarot3',
  'tarot_he_thinks',
  'followup5',
  'matrix_full',
  'compat_full',
  'horary1',
  'horary3',
] as const;
export type SkuId = (typeof SKU_IDS)[number];

export interface Sku {
  id: SkuId;
  /** Заголовок инвойса Telegram: до 32 символов. */
  title_ru: string;
  /** Описание инвойса Telegram: до 255 символов. */
  description_ru: string;
  /** Цена в Telegram Stars. */
  stars: number;
  creditKind: CreditKind;
  /** Сколько кредитов кладёт покупка. */
  credits: number;
}

export const CATALOG: Readonly<Record<SkuId, Sku>> = {
  yesno_extra: {
    id: 'yesno_extra',
    title_ru: 'Ещё один «да или нет»',
    description_ru: 'Ещё один ответ «да или нет» сверх бесплатного на сегодня.',
    stars: 15,
    creditKind: 'yesno',
    credits: 1,
  },
  tarot3: {
    id: 'tarot3',
    title_ru: 'Расклад «Три карты»',
    description_ru: 'Расклад на три карты: прошлое, настоящее и куда всё идёт.',
    stars: 25,
    creditKind: 'tarot3',
    credits: 1,
  },
  tarot_he_thinks: {
    id: 'tarot_he_thinks',
    title_ru: 'Расклад «Что он думает»',
    description_ru: 'Расклад на пять карт о том, что он думает и чувствует.',
    stars: 50,
    creditKind: 'tarot5',
    credits: 1,
  },
  followup5: {
    id: 'followup5',
    title_ru: '5 уточняющих вопросов',
    description_ru: 'Пять уточняющих вопросов к своему раскладу.',
    stars: 20,
    creditKind: 'followup',
    credits: 5,
  },
  matrix_full: {
    id: 'matrix_full',
    title_ru: 'Полная матрица судьбы',
    description_ru: 'Полный разбор матрицы судьбы по дате рождения.',
    stars: 99,
    creditKind: 'matrix_full',
    credits: 1,
  },
  compat_full: {
    id: 'compat_full',
    title_ru: 'Совместимость: полный разбор',
    description_ru: 'Полный разбор совместимости пары по матрице судьбы.',
    stars: 75,
    creditKind: 'compat',
    credits: 1,
  },
  horary1: {
    id: 'horary1',
    title_ru: 'Хорарный вопрос',
    description_ru: 'Один вопрос звёздам: хорарная карта на момент вопроса и ответ.',
    stars: 75,
    creditKind: 'horary',
    credits: 1,
  },
  horary3: {
    id: 'horary3',
    title_ru: '3 хорарных вопроса',
    description_ru: 'Три вопроса звёздам: хорарная карта и ответ на каждый.',
    stars: 179,
    creditKind: 'horary',
    credits: 3,
  },
};

export function getSku(id: SkuId): Sku {
  return CATALOG[id];
}

export function isSkuId(id: string): id is SkuId {
  return (SKU_IDS as readonly string[]).includes(id);
}

/** SKU, которые сейчас можно купить: заказ на остальные не создаётся и pre_checkout их не пропускает. */
export const SKUS_ON_SALE: readonly SkuId[] = [
  'yesno_extra',
  'tarot3',
  'tarot_he_thinks',
  'followup5',
  'matrix_full',
  'compat_full',
  'horary1',
  'horary3',
];

export function isOnSale(id: string): id is SkuId {
  return (SKUS_ON_SALE as readonly string[]).includes(id);
}

/** Все `reading_kind` из docs/data-model.md. */
export const READING_KINDS = [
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
] as const;
export type ReadingKind = (typeof READING_KINDS)[number];

/**
 * Какой кредит списывает платный reading. null: продукт только бесплатный
 * (карта дня, портрет, тизер совместимости) или ещё не продаётся (tarot7, v2).
 * У `yesno` есть и бесплатный лимит, и кредит.
 */
export const READING_CREDIT_KIND: Readonly<Record<ReadingKind, CreditKind | null>> = {
  daily_card: null,
  yesno: 'yesno',
  tarot3: 'tarot3',
  tarot5: 'tarot5',
  tarot7: null,
  followup: 'followup',
  matrix_portrait: null,
  matrix_full: 'matrix_full',
  compat_teaser: null,
  compat_full: 'compat',
  horary: 'horary',
};

/** SKU, который предлагаем купить, когда кредита нет (для пакетов берём самый дешёвый). */
export const DEFAULT_SKU_FOR_CREDIT: Readonly<Record<CreditKind, SkuId>> = {
  yesno: 'yesno_extra',
  tarot3: 'tarot3',
  tarot5: 'tarot_he_thinks',
  followup: 'followup5',
  matrix_full: 'matrix_full',
  compat: 'compat_full',
  horary: 'horary1',
};

export interface FreeLimits {
  /** Карта дня: штук в локальные сутки. */
  dailyCardPerDay: number;
  /** Бесплатный «да/нет»: штук в локальные сутки, дальше кредит `yesno`. */
  yesnoPerDay: number;
  /** Портрет по матрице: штук навсегда. */
  matrixPortraitTotal: number;
  /** Предохранитель: бесплатных генераций на пользователя в локальные сутки, сверх них шаблонный текст без LLM. */
  freeGenerationsPerDay: number;
  /** Уточняющих вопросов на один расклад. */
  followupsPerParent: number;
}

export const FREE_LIMITS: Readonly<FreeLimits> = {
  dailyCardPerDay: 1,
  yesnoPerDay: 1,
  matrixPortraitTotal: 1,
  freeGenerationsPerDay: 5,
  followupsPerParent: 5,
};

/**
 * Реферальная награда (docs/business-processes.md 2.7): обеим по кредиту `tarot3` после
 * онбординга приглашённой. Пригласившая получает не больше `inviterLimit` наград за
 * `windowDays` дней, приглашённая получает свой подарок всегда.
 */
export const REFERRAL_REWARD = {
  creditKind: 'tarot3',
  amount: 1,
  inviterLimit: 20,
  windowDays: 30,
} as const satisfies {
  creditKind: CreditKind;
  amount: number;
  inviterLimit: number;
  windowDays: number;
};

/** Расклады, к которым можно задавать уточнения. */
export const FOLLOWUP_PARENT_KINDS: readonly ReadingKind[] = ['tarot3', 'tarot5'];
