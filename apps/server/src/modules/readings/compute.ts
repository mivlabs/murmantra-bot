import {
  buildPortrait,
  calcCompat,
  calcMatrix,
  compatFromPoints,
  draw,
  getSpread,
  POINT_IDS,
  yesNoVerdict,
  type DeckKind,
  type DrawnCard,
  type Matrix,
  type Rng,
} from '@ezokot/core';
import { NatalChartResponse, type NatalRequest } from '@ezokot/contracts';
import { z } from 'zod';
import type { LlmKind, ProductInputs } from '../../llm/inputs';
import { horaryInputSchema, horaryProductInput } from './horary';

/**
 * Расчётная часть reading: что сохраняем в `readings.input`. Считает код (`packages/core`),
 * LLM получает уже готовые карты и точки. Текст вопроса в input не дублируем: он в `questions`.
 */

const drawnCard = z.object({ cardId: z.string().min(1), reversed: z.boolean() });

const tarotSpread = z.enum(['daily_card', 'yesno', 'tarot3', 'tarot5']);

export const tarotInputSchema = z.object({
  spread: tarotSpread,
  deck: z.enum(['majors', 'full']),
  cards: z.array(drawnCard).min(1),
  /** Только для yesno. */
  verdict: z.enum(['yes', 'no', 'maybe']).optional(),
  /** Только для карты дня. */
  local_date: z.string().optional(),
});
export type TarotStoredInput = z.infer<typeof tarotInputSchema>;

export const followupInputSchema = z.object({
  spread: z.enum(['tarot3', 'tarot5']),
  cards: z.array(drawnCard).min(1),
  parent_title: z.string().optional(),
});
export type FollowupStoredInput = z.infer<typeof followupInputSchema>;

export const matrixInputSchema = z.object({
  matrix: z.record(z.string(), z.number().int().min(1).max(22)),
});
export type MatrixStoredInput = { matrix: Matrix };

/**
 * Толкование натальной карты: карта целиком (её видит и экран, и промпт) и ключ данных рождения,
 * по которому та же карта второй раз не продаётся.
 */
export const natalInputSchema = z.object({
  natal_key: z.string().min(1),
  chart: NatalChartResponse,
});
export type NatalStoredInput = z.infer<typeof natalInputSchema>;

/** Ключ «та же карта»: дата, время (или его нет) и город. */
export function natalKey(req: NatalRequest): string {
  return `${req.birth_date}|${req.birth_time ?? '-'}|${req.city_id}`;
}

export function drawTarot(
  spread: 'daily_card' | 'yesno' | 'tarot3' | 'tarot5',
  rng: Rng,
  deck: DeckKind,
): TarotStoredInput {
  const n = getSpread(spread).positions.length;
  const cards = draw(n, rng, { deck, reversedChance: 0.3 });
  const out: TarotStoredInput = { spread, deck, cards };
  if (spread === 'yesno') {
    const c = cards[0] as DrawnCard;
    out.verdict = yesNoVerdict(c.cardId, c.reversed);
  }
  return out;
}

/** Матрица по дате рождения `YYYY-MM-DD`. Сохраняем только точки, саму дату в input не пишем. */
export function computeMatrix(birthDate: string): MatrixStoredInput {
  const [y, m, d] = birthDate.split('-').map(Number);
  return { matrix: calcMatrix({ y: y ?? 0, m: m ?? 0, d: d ?? 0 }) };
}

/**
 * Матрица пары по двум датам `YYYY-MM-DD` (docs/matrix-method.md, раздел 4). В input только
 * точки пары: ни одной из дат рождения там нет, и по сумме точек их не восстановить однозначно.
 */
export function computeCompatInput(birthA: string, birthB: string): MatrixStoredInput {
  const a = computeMatrix(birthA).matrix;
  const b = computeMatrix(birthB).matrix;
  return { matrix: calcCompat(a, b).points };
}

function parseMatrix(raw: unknown): Matrix {
  const { matrix } = matrixInputSchema.parse(raw);
  for (const id of POINT_IDS) {
    if (typeof matrix[id] !== 'number') throw new Error(`matrix input: нет точки ${id}`);
  }
  return matrix as unknown as Matrix;
}

/** Тексты, которые runner подтягивает из `questions` (в input их нет). */
export interface ReadingTexts {
  /** Вопрос этого reading (для followup это текст уточнения). */
  question?: string;
  /** Для followup: вопрос исходного расклада. */
  parentQuestion?: string;
  /** Нормализованный вопрос (`questions.normalized`): хорар получает его, а не исходный текст. */
  normalizedQuestion?: string;
}

/** Собирает вход промпта из сохранённого input. Бросает, если input битый. */
export function toProductInput(
  kind: LlmKind,
  raw: unknown,
  texts: ReadingTexts,
): ProductInputs[LlmKind] {
  switch (kind) {
    case 'daily_card':
    case 'tarot3':
    case 'tarot5': {
      const inp = tarotInputSchema.parse(raw);
      if (inp.spread === 'yesno') throw new Error(`input ${kind}: неверный расклад`);
      return {
        spread: inp.spread,
        cards: inp.cards,
        ...(texts.question ? { question: texts.question } : {}),
      };
    }
    case 'yesno': {
      const inp = tarotInputSchema.parse(raw);
      const card = inp.cards[0] as DrawnCard;
      return {
        card,
        verdict: inp.verdict ?? yesNoVerdict(card.cardId, card.reversed),
        ...(texts.question ? { question: texts.question } : {}),
      };
    }
    case 'followup': {
      const inp = followupInputSchema.parse(raw);
      return {
        spread: inp.spread,
        cards: inp.cards,
        followup: texts.question ?? '',
        ...(texts.parentQuestion ? { question: texts.parentQuestion } : {}),
        ...(inp.parent_title ? { previousTitle: inp.parent_title } : {}),
      };
    }
    case 'matrix_portrait':
      return { portrait: buildPortrait(parseMatrix(raw)) };
    case 'matrix_full':
      return { matrix: parseMatrix(raw) };
    case 'compat_teaser':
    case 'compat_full':
      return { compat: compatFromPoints(parseMatrix(raw)) };
    case 'horary': {
      const question = texts.normalizedQuestion ?? texts.question;
      if (!question) throw new Error('input horary: нет вопроса');
      return horaryProductInput(horaryInputSchema.parse(raw), question);
    }
    case 'natal_full':
      return { chart: natalInputSchema.parse(raw).chart };
    default:
      throw new Error(`reading kind ${kind} пока не поддерживается runner`);
  }
}
