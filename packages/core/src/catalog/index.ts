/**
 * Каталог продуктов (docs/business-processes.md раздел 1, реконцепт «Личный альманах»). Единый
 * источник цен, видов кредитов и бесплатных лимитов для сервера. Платного «да/нет» нет: после
 * бесплатного ответа продаём глубину (три карты, звёзды), а не повтор.
 */

export const CREDIT_KINDS = [
  'tarot3',
  'tarot5',
  'followup',
  'matrix_full',
  'compat',
  'horary',
  'natal',
] as const;
export type CreditKind = (typeof CREDIT_KINDS)[number];

export const SKU_IDS = [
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
  /** Только первая покупка в жизни аккаунта (стартовый набор). */
  firstPurchaseOnly?: boolean;
}

export const CATALOG: Readonly<Record<SkuId, Sku>> = {
  tarot3: {
    id: 'tarot3',
    title_ru: 'Расклад «Три карты»',
    description_ru: 'Расклад на три карты: прошлое, настоящее и куда всё идёт.',
    stars: 25,
    creditKind: 'tarot3',
    credits: 1,
  },
  tarot3_start: {
    id: 'tarot3_start',
    title_ru: 'Стартовый набор: 3 расклада',
    description_ru: 'Три расклада «Три карты» в запас. Набор для первой покупки.',
    stars: 50,
    creditKind: 'tarot3',
    credits: 3,
    firstPurchaseOnly: true,
  },
  tarot3_x5: {
    id: 'tarot3_x5',
    title_ru: '5 раскладов «Три карты»',
    description_ru: 'Пять раскладов «Три карты» в запас: по одному на вопрос, без срока.',
    stars: 99,
    creditKind: 'tarot3',
    credits: 5,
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
    title_ru: 'Вопрос звёздам',
    description_ru: 'Один вопрос звёздам: карта неба на минуту вопроса. Да, нет и когда.',
    stars: 75,
    creditKind: 'horary',
    credits: 1,
  },
  horary3: {
    id: 'horary3',
    title_ru: '3 вопроса звёздам',
    description_ru: 'Три вопроса звёздам в запас: карта неба и ответ на каждый.',
    stars: 179,
    creditKind: 'horary',
    credits: 3,
  },
  natal_full: {
    id: 'natal_full',
    title_ru: 'Толкование натальной карты',
    description_ru:
      'Толкование натальной карты по дате, времени и городу рождения: Солнце, Луна, Асцендент, планеты в домах и главные аспекты.',
    stars: 499,
    creditKind: 'natal',
    credits: 1,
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
  'natal_full',
] as const;
export type ReadingKind = (typeof READING_KINDS)[number];

/**
 * Какой кредит списывает платный reading. null: продукт только бесплатный
 * (карта дня, да/нет, портрет, тизер совместимости) или ещё не продаётся (tarot7, v2).
 */
export const READING_CREDIT_KIND: Readonly<Record<ReadingKind, CreditKind | null>> = {
  daily_card: null,
  yesno: null,
  tarot3: 'tarot3',
  tarot5: 'tarot5',
  tarot7: null,
  followup: 'followup',
  matrix_portrait: null,
  matrix_full: 'matrix_full',
  compat_teaser: null,
  compat_full: 'compat',
  horary: 'horary',
  natal_full: 'natal',
};

/** SKU, который предлагаем купить, когда кредита нет (для пакетов берём самый дешёвый). */
export const DEFAULT_SKU_FOR_CREDIT: Readonly<Record<CreditKind, SkuId>> = {
  tarot3: 'tarot3',
  tarot5: 'tarot_he_thinks',
  followup: 'followup5',
  matrix_full: 'matrix_full',
  compat: 'compat_full',
  horary: 'horary1',
  natal: 'natal_full',
};

export interface FreeLimits {
  /** Карта дня: штук в локальные сутки. */
  dailyCardPerDay: number;
  /** Бесплатный «да/нет»: штук в локальные сутки. Платного повтора нет. */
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

/**
 * Подарок к первому листку: один расклад «Три карты» в запас после первого онбординга
 * (`reason = welcome`, один раз на аккаунт, без срока годности).
 */
export const WELCOME_GIFT = { creditKind: 'tarot3', amount: 1 } as const satisfies {
  creditKind: CreditKind;
  amount: number;
};

/** Что считается «запасом» на главной: расклады на вопрос. Пилюля показывает их сумму. */
export const STOCK_KINDS: readonly CreditKind[] = ['tarot3', 'tarot5', 'horary'];

/** Сумма запаса по балансам (`credit_kind → количество`). */
export function stockTotal(balances: Readonly<Record<string, number>> | undefined): number {
  if (!balances) return 0;
  return STOCK_KINDS.reduce((sum, k) => sum + Math.max(0, balances[k] ?? 0), 0);
}

export interface PackOffer {
  /** Варианты на талоне покупки, от малого к большому. */
  skus: SkuId[];
  /** Какой выбран по умолчанию. */
  preferred: SkuId;
}

/**
 * Что предложить на талоне покупки, когда кредита нет. Первая покупка: по умолчанию стартовый
 * набор (он равен минимальному пакету Stars). Повторные: по умолчанию пакет.
 */
export function packsFor(creditKind: CreditKind, opts: { firstPurchase: boolean }): PackOffer {
  switch (creditKind) {
    case 'tarot3':
      return opts.firstPurchase
        ? { skus: ['tarot3', 'tarot3_start', 'tarot3_x5'], preferred: 'tarot3_start' }
        : { skus: ['tarot3', 'tarot3_x5'], preferred: 'tarot3_x5' };
    case 'horary':
      return { skus: ['horary1', 'horary3'], preferred: 'horary3' };
    default: {
      const sku = DEFAULT_SKU_FOR_CREDIT[creditKind];
      return { skus: [sku], preferred: sku };
    }
  }
}

/** Расклады, к которым можно задавать уточнения. */
export const FOLLOWUP_PARENT_KINDS: readonly ReadingKind[] = ['tarot3', 'tarot5'];
