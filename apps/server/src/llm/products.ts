import type { AddressForm } from '@ezokot/contracts';
import type { Config } from '../config';
import { LLM_KINDS, type LlmKind, type ProductInputs } from './inputs';
import { PROMPTS } from './prompts';
import type { Effort, LlmRequest } from './types';

export const HAIKU = 'claude-haiku-5-5';
export const SONNET = 'claude-sonnet-5-5';

export interface ProductConfig {
  model: string;
  effort: Effort;
  /** Потолок выхода. Включает токены размышления модели, поэтому с запасом к длине текста. */
  maxTokens: number;
}

/**
 * Модель по умолчанию, effort и max_tokens на продукт (docs/business-processes.md раздел 3).
 * Haiku для бесплатного и дешёвых раскладов, Sonnet для полной матрицы, совместимости, хорара и натальной карты.
 * Effort подобран по принципу «минимум, при котором текст держит качество»: перепроверяется через llm:try.
 */
export const PRODUCT_DEFAULTS: Readonly<Record<LlmKind, ProductConfig>> = {
  daily_card: { model: HAIKU, effort: 'low', maxTokens: 2500 },
  yesno: { model: HAIKU, effort: 'low', maxTokens: 2000 },
  tarot3: { model: HAIKU, effort: 'medium', maxTokens: 4000 },
  tarot5: { model: HAIKU, effort: 'medium', maxTokens: 5000 },
  followup: { model: HAIKU, effort: 'low', maxTokens: 2500 },
  matrix_portrait: { model: HAIKU, effort: 'low', maxTokens: 4000 },
  matrix_full: { model: SONNET, effort: 'medium', maxTokens: 9000 },
  compat_teaser: { model: HAIKU, effort: 'low', maxTokens: 2500 },
  compat_full: { model: SONNET, effort: 'medium', maxTokens: 9000 },
  horary: { model: SONNET, effort: 'medium', maxTokens: 6000 },
  natal_full: { model: SONNET, effort: 'medium', maxTokens: 12000 },
};

export const CLASSIFIER_DEFAULTS: ProductConfig = { model: HAIKU, effort: 'low', maxTokens: 1500 };

/** Переопределения модели из env `LLM_MODEL_<KIND>`; ключ `classifier` для классификатора вопросов. */
export type ModelOverrides = Partial<Record<LlmKind | 'classifier', string>>;

export function modelOverridesFromConfig(config: Config): ModelOverrides {
  const overrides: ModelOverrides = {};
  for (const kind of [...LLM_KINDS, 'classifier'] as const) {
    const key = `LLM_MODEL_${kind.toUpperCase()}` as `LLM_MODEL_${Uppercase<typeof kind>}`;
    const value = config[key];
    if (value) overrides[kind] = value;
  }
  return overrides;
}

export function getProductConfig(kind: LlmKind, overrides: ModelOverrides = {}): ProductConfig {
  const base = PRODUCT_DEFAULTS[kind];
  return { ...base, model: overrides[kind] ?? base.model };
}

export function getClassifierConfig(overrides: ModelOverrides = {}): ProductConfig {
  return { ...CLASSIFIER_DEFAULTS, model: overrides.classifier ?? CLASSIFIER_DEFAULTS.model };
}

/** Строка идёт всегда: без неё модель по умолчанию сползает в мужской род. */
const ADDRESS_LINE: Readonly<Record<AddressForm, string>> = {
  f: 'Обращение к собеседнику: женский род.',
  m: 'Обращение к собеседнику: мужской род.',
  neutral:
    'Обращение к собеседнику: без рода. Пол неизвестен: ни одного слова о собеседнике в мужском или женском роде.',
};
/** Тексты пары читают двое: в них род одного читателя не подставляем. */
const SHARED_KINDS: ReadonlySet<LlmKind> = new Set(['compat_teaser', 'compat_full']);

/**
 * Собирает запрос к LLM для продукта: конфиг + стабильный системный блок + данные запроса.
 * `address` это выбор человека, в каком роде о нём писать; без выбора тексты пишутся без рода.
 */
export function buildReadingRequest<K extends LlmKind>(
  kind: K,
  input: ProductInputs[K],
  overrides: ModelOverrides = {},
  address: AddressForm = 'neutral',
): LlmRequest {
  const line = ADDRESS_LINE[SHARED_KINDS.has(kind) ? 'neutral' : address];
  const cfg = getProductConfig(kind, overrides);
  const prompt = PROMPTS[kind];
  return {
    model: cfg.model,
    effort: cfg.effort,
    maxTokens: cfg.maxTokens,
    system: prompt.system,
    user: `${line}\n${prompt.buildUser(input)}`,
  };
}
