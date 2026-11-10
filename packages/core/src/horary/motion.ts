import { ASPECTS, daysToSignChange, type AspectKind } from '../astro/aspects';
import { lonDelta } from '../astro/planets';
import { norm360 } from '../astro/zodiac';

export interface Moving {
  lon: number;
  speed: number;
}

export interface Perfection {
  kind: AspectKind;
  angle: number;
  /** Сутки до точного аспекта при текущих скоростях. */
  days: number;
  /** Градусы относительного движения до точного аспекта (основа для оценки срока). */
  degrees: number;
}

const EXACT_EPS = 1e-9;

/** Окно по умолчанию: пока ни одна из двух планет не сменила знак. */
export function signWindow(a: Moving, b: Moving): number {
  return Math.min(daysToSignChange(a), daysToSignChange(b));
}

/**
 * Ближайшее совершение мажорного аспекта (включая соединение) между двумя планетами при линейном
 * движении с текущими скоростями, строго раньше `untilDays`. Орбы не ограничивают: важно, что
 * аспект станет точным до смены знака. Возле стоянок линейная модель неточна (docs/horary-rules.md).
 */
export function nextPerfection(
  a: Moving,
  b: Moving,
  untilDays: number = signWindow(a, b),
): Perfection | null {
  const rate = b.speed - a.speed;
  const d0 = norm360(b.lon - a.lon);
  let best: Perfection | null = null;
  for (const { kind, angle } of ASPECTS) {
    const targets = angle === 0 || angle === 180 ? [angle] : [angle, 360 - angle];
    for (const target of targets) {
      let days: number;
      if (Math.abs(lonDelta(d0, target)) < EXACT_EPS) days = 0;
      else if (rate > 0) days = norm360(target - d0) / rate;
      else if (rate < 0) days = norm360(d0 - target) / -rate;
      else continue;
      if (days >= untilDays) continue;
      if (!best || days < best.days) best = { kind, angle, days, degrees: Math.abs(rate) * days };
    }
  }
  return best;
}
