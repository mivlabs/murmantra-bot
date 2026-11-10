export type AstroErrorCode = 'invalid_input' | 'unsupported_latitude';

/** Ошибка астрорасчёта с машинным кодом (сервер мапит её в ответ API). */
export class AstroError extends Error {
  override readonly name = 'AstroError';
  constructor(
    readonly code: AstroErrorCode,
    message: string,
  ) {
    super(message);
  }
}
