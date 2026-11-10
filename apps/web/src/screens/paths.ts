/** Адреса экранов (те, на которые ссылаются из нескольких мест). */
export const DAILY_PATH = '/daily';
export const HISTORY_PATH = '/history';
export const READING_PATH = '/readings/:id';
export const ASK_PATH = '/ask';
export const YESNO_PATH = '/yesno';

/** Что экран расклада получает из навигации: только что создан (анимация) и текст вопроса. */
export interface ReadingNavState {
  fresh?: boolean;
  question?: string;
}

export const readingNavState = (s: ReadingNavState): ReadingNavState => s;

/** Безопасно достаёт `ReadingNavState` из `location.state` (там может лежать что угодно). */
export function parseReadingNavState(raw: unknown): ReadingNavState {
  if (typeof raw !== 'object' || raw === null) return {};
  const { fresh, question } = raw as Record<string, unknown>;
  return {
    ...(fresh === true ? { fresh: true } : {}),
    ...(typeof question === 'string' && question ? { question } : {}),
  };
}
