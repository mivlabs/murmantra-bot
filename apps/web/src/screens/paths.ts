/** Адреса экранов (те, на которые ссылаются из нескольких мест). */
export const DAILY_PATH = '/daily';
export const HISTORY_PATH = '/history';
export const READING_PATH = '/readings/:id';
export const ASK_PATH = '/ask';
export const YESNO_PATH = '/yesno';
export const SETTINGS_PATH = '/settings';
/** Бесплатный калькулятор матрицы. Открыт и до подписи календаря: сюда приходят из TikTok. */
export const MATRIX_CALC_PATH = '/matrix';
/** Параметр запуска Mini App (`startapp=matrix`): ссылка сразу на калькулятор. */
export const MATRIX_START_PARAM = 'matrix';
/** Бесплатный калькулятор натальной карты (только после подписи календаря: нужен сервер). */
export const NATAL_CALC_PATH = '/natal';

/**
 * Что экран расклада получает из навигации: только что создан (анимация). Текст вопроса сюда
 * не кладём: `history.state` переживает перезапуск, а заголовок берётся с сервера
 * (`reading.question`). Экран сбрасывает `fresh` после первого показа.
 */
export interface ReadingNavState {
  fresh?: boolean;
  /** Хорар: этот вопрос уже задавали за сутки, показываем прошлый ответ с пояснением. */
  repeat?: boolean;
}

export const readingNavState = (s: ReadingNavState): ReadingNavState => s;

/** Безопасно достаёт `ReadingNavState` из `location.state` (там может лежать что угодно). */
export function parseReadingNavState(raw: unknown): ReadingNavState {
  if (typeof raw !== 'object' || raw === null) return {};
  const { fresh, repeat } = raw as Record<string, unknown>;
  return {
    ...(fresh === true ? { fresh: true } : {}),
    ...(repeat === true ? { repeat: true } : {}),
  };
}
