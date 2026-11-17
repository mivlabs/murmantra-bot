/**
 * Вопрос, набранный на листке, по дороге на экран «Как ответить». Держим в памяти, а не в
 * `history.state`: текст вопроса не должен переживать перезапуск приложения.
 */
let draft: string | null = null;

export function setAskDraft(text: string): void {
  draft = text;
}

/** Забирает черновик: второй вызов вернёт null. */
export function takeAskDraft(): string | null {
  const d = draft;
  draft = null;
  return d;
}
