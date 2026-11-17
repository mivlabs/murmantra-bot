import { AstroError } from '../astro/errors';
import type { Chart } from '../astro/chart';
import { findConsiderations, type Consideration } from './considerations';
import { findSignificators, type Significators } from './significators';
import { collectTestimonies, type Testimony } from './testimonies';
import { estimateTiming, type Timing } from './timing';
import {
  decideVerdict,
  type HoraryConfidence,
  type HoraryVerdict,
  type VerdictReason,
} from './verdict';

export * from './considerations';
export * from './motion';
export * from './ru';
export * from './significators';
export * from './testimonies';
export * from './timing';
export * from './verdict';

export interface JudgeInput {
  chart: Chart;
  /** Дом предмета вопроса 1..12 (из классификации вопроса). */
  quesitedHouse: number;
}

export interface HoraryJudgement {
  significators: Significators;
  testimonies: Testimony[];
  considerations: Consideration[];
  /** false, если есть блокирующее предупреждение (ранний или поздний ASC). */
  radical: boolean;
  verdict: HoraryVerdict;
  confidence: HoraryConfidence;
  reason: VerdictReason;
  /** Только при `yes`. */
  timing?: Timing;
}

/** Хорарное суждение по готовой карте. Детерминированно, без LLM. */
export function judge({ chart, quesitedHouse }: JudgeInput): HoraryJudgement {
  if (!Number.isInteger(quesitedHouse) || quesitedHouse < 1 || quesitedHouse > 12) {
    throw new AstroError('invalid_input', 'quesitedHouse must be an integer 1..12');
  }
  const significators = findSignificators(chart, quesitedHouse);
  const considerations = findConsiderations(chart);
  const { testimonies, facts } = collectTestimonies(chart, significators);
  const { verdict, confidence, reason, decisive } = decideVerdict(facts, considerations);
  const result: HoraryJudgement = {
    significators,
    testimonies,
    considerations,
    radical: !considerations.some((c) => c.blocking),
    verdict,
    confidence,
    reason,
  };
  if (verdict === 'yes' && decisive) {
    const [a, b] = decisive.between;
    const fast = Math.abs(chart.planets[a].speed) >= Math.abs(chart.planets[b].speed) ? a : b;
    result.timing = estimateTiming(
      decisive.degrees,
      chart.planets[fast].house,
      chart.planets[fast].sign,
    );
  }
  return result;
}

/**
 * Поля для `HoraryInput` LLM-слоя (apps/server/src/llm/inputs.ts) без `question` и `houseLabel`
 * (их добавляет сервер: текст вопроса и `houseLabelRu(house, quesited_label)`).
 */
export interface HoraryLlmFacts {
  verdict: HoraryVerdict;
  timing?: string;
  testimonies: Array<{ stance: 'for' | 'against' | 'neutral'; text: string }>;
  warnings: string[];
}

const STANCE = { positive: 'for', negative: 'against', neutral: 'neutral' } as const;

export function horaryLlmFacts(j: HoraryJudgement): HoraryLlmFacts {
  const out: HoraryLlmFacts = {
    verdict: j.verdict,
    testimonies: j.testimonies.map((t) => ({ stance: STANCE[t.kind], text: t.text_ru_short })),
    warnings: j.considerations.map((c) => c.text_ru),
  };
  if (j.timing) out.timing = j.timing.text_ru;
  return out;
}
