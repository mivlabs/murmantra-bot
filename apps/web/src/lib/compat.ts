import { PAIR_START_PREFIX, PUSH_START_PARAM, type StartOutcome } from '@ezokot/contracts';
import { MATRIX_CALC_PATH, MATRIX_START_PARAM } from '../screens/paths';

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
  own: 'Это твоя ссылка. Отправь её второму человеку, и разбор появится у вас обоих.',
  used: 'По этой ссылке уже посчитали другую пару. Попроси прислать новую.',
  not_found: 'Ссылка не открылась. Попроси прислать новую.',
};

/**
 * Куда вести после входа по параметру запуска. `compat_<code>`: решает сервер (`start` из
 * `/auth`), `pair_<id>`: кнопка из сообщения бота, просто открываем пару (доступ проверит сервер),
 * `push_<yyyymmdd>`: утренний пуш, листок дня. `matrix` или `src_<метка>_matrix`: калькулятор
 * матрицы (ссылка из соцсетей; с `src_` источник ещё и попадает в статистику).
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
  // Кнопка утреннего пуша (2.10): `push_<yyyymmdd>` открывает листок, его отрывают на главной.
  const push = startParam ? PUSH_START_PARAM.exec(startParam) : null;
  if (push) return { path: '/', pushDate: push[1]! };
  if (isMatrixStart(startParam)) return { path: MATRIX_CALC_PATH };
  if (startParam?.startsWith(PAIR_START_PREFIX)) {
    const id = startParam.slice(PAIR_START_PREFIX.length);
    if (UUID.test(id)) return { path: pairPath(id) };
  }
  return null;
}

/** Заголовок пары: «Ты и Катя». Без имени (удалённый аккаунт, пустое) просто «Вы двое». */
export function pairTitle(partnerName: string | null | undefined): string {
  const name = partnerName?.trim();
  return name ? `Ты и ${name}` : 'Вы двое';
}

/** Подпись пары в списке. */
export function pairSubtitle(p: { mode: 'link' | 'manual'; full_open: boolean }): string {
  if (p.full_open) return 'разбор открыт';
  return p.mode === 'manual' ? 'по дате' : 'по ссылке';
}

/** Ссылка ведёт на калькулятор матрицы: `matrix` или `src_tiktok_matrix` (источник в статистике). */
export function isMatrixStart(startParam: string | null | undefined): boolean {
  if (!startParam) return false;
  return (
    startParam === MATRIX_START_PARAM ||
    (startParam.startsWith('src_') && startParam.endsWith(`_${MATRIX_START_PARAM}`))
  );
}
