import { COMPAT_START_PREFIX, PAIR_START_PREFIX, REF_START_PREFIX } from '@ezokot/contracts';

/**
 * Ссылки на Mini App с параметром запуска (`startapp`). База из `MINI_APP_LINK`,
 * по умолчанию `https://t.me/ezokot_bot/app` (docs/business-processes.md 2.6–2.7).
 */
export const DEFAULT_MINI_APP_LINK = 'https://t.me/ezokot_bot/app';

export function startAppLink(base: string, param: string): string {
  const url = new URL(base);
  url.searchParams.set('startapp', param);
  return url.toString();
}

export const compatLink = (base: string, code: string) =>
  startAppLink(base, `${COMPAT_START_PREFIX}${code}`);
export const refLink = (base: string, refCode: string) =>
  startAppLink(base, `${REF_START_PREFIX}${refCode}`);
export const pairStartParam = (pairId: string) => `${PAIR_START_PREFIX}${pairId}`;
