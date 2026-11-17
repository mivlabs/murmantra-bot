import type { Chart } from '../astro/chart';
import { SIGN_RULER, signOf, type PlanetId, type Sign } from '../astro/zodiac';

export interface Significators {
  /** Управитель знака ASC. */
  querent: PlanetId;
  /** Управитель знака на куспиде дома предмета вопроса. */
  quesited: PlanetId;
  /** Луна как ко-сигнификатор спрашивающей; null, если Луна сама один из сигнификаторов. */
  coQuerent: 'moon' | null;
  quesitedHouse: number;
  ascSign: Sign;
  quesitedCuspSign: Sign;
  /** Один и тот же управитель у спрашивающей и у предмета (в т. ч. вопрос 1 дома). */
  sameRuler: boolean;
  /**
   * Пара, между которой ищем совершение. При общем управителе это Луна и этот управитель;
   * если общий управитель сама Луна, пары нет.
   */
  pair: readonly [PlanetId, PlanetId] | null;
  pairReason: 'rulers' | 'moon_for_shared_ruler' | 'none';
}

export function findSignificators(chart: Chart, quesitedHouse: number): Significators {
  const ascSign = signOf(chart.asc);
  const quesitedCuspSign = signOf(chart.cusps[quesitedHouse - 1]!);
  const querent = SIGN_RULER[ascSign];
  const quesited = SIGN_RULER[quesitedCuspSign];
  const sameRuler = querent === quesited;
  const coQuerent = querent === 'moon' || quesited === 'moon' ? null : 'moon';

  let pair: Significators['pair'] = null;
  let pairReason: Significators['pairReason'] = 'none';
  if (!sameRuler) {
    pair = [querent, quesited];
    pairReason = 'rulers';
  } else if (querent !== 'moon') {
    pair = ['moon', querent];
    pairReason = 'moon_for_shared_ruler';
  }
  return {
    querent,
    quesited,
    coQuerent,
    quesitedHouse,
    ascSign,
    quesitedCuspSign,
    sameRuler,
    pair,
    pairReason,
  };
}
