import { PAIR_START_PREFIX, PUSH_START_PARAM, type StartOutcome } from '@ezokot/contracts';
import { DAILY_PATH } from '../screens/paths';

export const COMPAT_PATH = '/compat';
export const PAIR_PATH = '/compat/:pairId';
export const INVITE_PATH = '/invite';

export const pairPath = (pairId: string) => `${COMPAT_PATH}/${encodeURIComponent(pairId)}`;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Что сделать после входа: открыть экран пары и/или показать тост. */
export interface StartAction {
  path?: string;
  toast?: string;
  /** Открыли из утреннего пуша: дата `YYYYMMDD` из `push_<date>` (событие `push_opened`). */
  pushDate?: string;
}

const TOASTS: Partial<Record<StartOutcome['status'], string>> = {
  own: 'Это твоя ссылка. Отправь её подруге, и вы обе увидите разбор',
  used: 'По этой ссылке уже посчитали другую пару. Попроси прислать новую',
  not_found: 'Ссылка не открылась. Попроси прислать новую',
};

/**
 * Куда вести после входа по параметру запуска. `compat_<code>`: решает сервер (`start` из
 * `/auth`), `pair_<id>`: кнопка из сообщения бота, просто открываем пару (доступ проверит сервер),
 * `push_<yyyymmdd>`: утренний пуш, карта дня.
 */
export function startAction(
  start: StartOutcome | undefined,
  startParam: string | null,
): StartAction | null {
  if (start) {
    if (start.status === 'paired' && start.pair_id) return { path: pairPath(start.pair_id) };
    const toast = TOASTS[start.status];
    return toast ? { toast } : null;
  }
  // Кнопка утреннего пуша (2.10): `push_<yyyymmdd>` открывает карту дня.
  const push = startParam ? PUSH_START_PARAM.exec(startParam) : null;
  if (push) return { path: DAILY_PATH, pushDate: push[1]! };
  if (startParam?.startsWith(PAIR_START_PREFIX)) {
    const id = startParam.slice(PAIR_START_PREFIX.length);
    if (UUID.test(id)) return { path: pairPath(id) };
  }
  return null;
}

/** Заголовок пары: «ты и катя». Без имени (удалённый аккаунт, пустое) просто «вы двое». */
export function pairTitle(partnerName: string | null | undefined): string {
  const name = partnerName?.trim();
  return name ? `ты и ${name.toLowerCase()}` : 'вы двое';
}

/** Подпись пары в списке. */
export function pairSubtitle(p: { mode: 'link' | 'manual'; full_open: boolean }): string {
  if (p.full_open) return 'Полный разбор открыт';
  return p.mode === 'manual' ? 'Тизер готов, дата введена вручную' : 'Тизер готов, пара по ссылке';
}
