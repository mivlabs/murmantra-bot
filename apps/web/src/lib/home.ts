import type { Me } from '@ezokot/contracts';

/**
 * Подписи плиток главной по `GET /me` (лимиты на сегодня и балансы считает сервер).
 * Пока `/me` не пришёл, `limits` нет: показываем нейтральное состояние без цены и «бесплатно».
 */

export type DailyTile = { state: 'unknown' } | { state: 'free' } | { state: 'opened' };

export function dailyTile(me: Pick<Me, 'limits'> | undefined): DailyTile {
  if (!me?.limits) return { state: 'unknown' };
  return me.limits.daily_card ? { state: 'free' } : { state: 'opened' };
}

export type YesNoTile =
  | { state: 'unknown' }
  | { state: 'free' }
  | { state: 'credit'; count: number }
  | { state: 'paid'; stars: number };

/** Да/нет: бесплатный на сегодня, купленный кредит или цена следующего. */
export function yesNoTile(
  me: Pick<Me, 'limits' | 'balances'> | undefined,
  stars: number,
): YesNoTile {
  if (!me?.limits) return { state: 'unknown' };
  if (me.limits.yesno_free) return { state: 'free' };
  const credits = me.balances?.yesno ?? 0;
  if (credits > 0) return { state: 'credit', count: credits };
  return { state: 'paid', stars };
}
