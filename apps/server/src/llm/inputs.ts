import type { NatalChartResponse } from '@ezokot/contracts';
import type { CompatMatrix, DrawnCard, Matrix, Portrait, SpreadId, YesNo } from '@ezokot/core';

/** Входные данные продуктов. Все расчёты (карты, числа, вердикты) уже сделаны кодом. */

export interface TarotInput {
  spread: 'daily_card' | 'tarot3' | 'tarot5';
  cards: readonly DrawnCard[];
  /** Свободный текст пользователя: уже прошёл классификатор, в промпт идёт как данные. */
  question?: string;
}

export interface YesNoInput {
  card: DrawnCard;
  /** Вердикт из `yesNoVerdict` (core). LLM его не меняет. */
  verdict: YesNo;
  question?: string;
}

export interface FollowupInput {
  spread: SpreadId;
  cards: readonly DrawnCard[];
  question?: string;
  /** Заголовок исходного ответа, чтобы не повторяться. */
  previousTitle?: string;
  followup: string;
}

export interface PortraitInput {
  portrait: Portrait;
}

export interface MatrixFullInput {
  matrix: Matrix;
}

/** Натальная карта целиком из `core/natal` (через `modules/natal`): позиции, дома, аспекты. */
export interface NatalFullInput {
  chart: NatalChartResponse;
}

export interface CompatInput {
  compat: CompatMatrix;
}

export interface HoraryTestimony {
  /** За исход, против или нейтрально: определяет движок хорара (кусок 16). */
  stance: 'for' | 'against' | 'neutral';
  /** Готовая формулировка свидетельства на русском. */
  text: string;
}

export interface HoraryInput {
  question: string;
  /** Сфера вопроса по дому, например «отношения, партнёр (7 дом)». */
  houseLabel: string;
  /** Вердикт движка. LLM его не меняет. */
  verdict: 'yes' | 'no' | 'unclear';
  /** Оценка срока от движка, если есть. */
  timing?: string;
  testimonies: readonly HoraryTestimony[];
  warnings: readonly string[];
}

export interface ProductInputs {
  daily_card: TarotInput;
  yesno: YesNoInput;
  tarot3: TarotInput;
  tarot5: TarotInput;
  followup: FollowupInput;
  matrix_portrait: PortraitInput;
  matrix_full: MatrixFullInput;
  compat_teaser: CompatInput;
  compat_full: CompatInput;
  horary: HoraryInput;
  natal_full: NatalFullInput;
}

/** Продукты с LLM: все `reading_kind`, кроме будущего `tarot7`. */
export type LlmKind = keyof ProductInputs;

export const LLM_KINDS = [
  'daily_card',
  'yesno',
  'tarot3',
  'tarot5',
  'followup',
  'matrix_portrait',
  'matrix_full',
  'compat_teaser',
  'compat_full',
  'horary',
  'natal_full',
] as const satisfies readonly LlmKind[];
