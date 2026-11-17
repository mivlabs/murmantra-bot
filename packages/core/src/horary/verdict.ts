import type { AspectKind } from '../astro/aspects';
import type { Consideration } from './considerations';
import type { HoraryFacts, PerfectionFact } from './testimonies';

export type HoraryVerdict = 'yes' | 'no' | 'unclear';
export type HoraryConfidence = 'low' | 'medium' | 'high';

export type VerdictReason =
  'not_radical' | 'perfection' | 'moon_perfection' | 'translation_or_collection' | 'no_perfection';

export interface VerdictResult {
  verdict: HoraryVerdict;
  confidence: HoraryConfidence;
  reason: VerdictReason;
  /** Совершение, на котором основан `yes` (для срока). */
  decisive: PerfectionFact | null;
}

/** Базовая сила совершения по типу аспекта. */
const ASPECT_STRENGTH: Readonly<Record<AspectKind, number>> = {
  conjunction: 3,
  trine: 3,
  sextile: 2,
  square: 1,
  opposition: 0,
};

/**
 * Вердикт:
 * - нерадикальная карта (блокирующее предупреждение) → `unclear`;
 * - совершение без запрещения (управителей или Луны с управителем предмета) → `yes`;
 * - иначе передача или собирание света → `unclear`;
 * - иначе → `no`.
 */
export function decideVerdict(
  facts: HoraryFacts,
  considerations: readonly Consideration[],
): VerdictResult {
  if (considerations.some((c) => c.blocking)) {
    return { verdict: 'unclear', confidence: 'low', reason: 'not_radical', decisive: null };
  }
  const main = facts.perfection && !facts.perfection.prohibitedBy ? facts.perfection : null;
  const moon =
    facts.moonPerfection && !facts.moonPerfection.prohibitedBy ? facts.moonPerfection : null;
  const decisive = main ?? moon;
  if (decisive) {
    let score = ASPECT_STRENGTH[decisive.kind];
    if (decisive.via === 'moon') score -= 1;
    if (facts.mutualReception || facts.quesitedReceivesQuerent) score += 1;
    if (considerations.some((c) => c.id === 'void_moon')) score -= 1;
    return {
      verdict: 'yes',
      confidence: score >= 3 ? 'high' : score >= 2 ? 'medium' : 'low',
      reason: main ? 'perfection' : 'moon_perfection',
      decisive,
    };
  }
  if (facts.translation || facts.collection) {
    return {
      verdict: 'unclear',
      confidence: 'low',
      reason: 'translation_or_collection',
      decisive: null,
    };
  }
  const voidMoon = considerations.some((c) => c.id === 'void_moon');
  return {
    verdict: 'no',
    confidence: voidMoon ? 'high' : 'medium',
    reason: 'no_perfection',
    decisive: null,
  };
}
