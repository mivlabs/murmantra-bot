import { GrammyError, InlineKeyboard, type Api } from 'grammy';
import type { Logger } from '../logger';
import type { PushApi, PushResult } from '../modules/push/push';

/** Ответ Bot API → результат пуша: 403 бот заблокирован, 429 подождать `retry_after`. */
export function classifySendError(err: unknown): PushResult {
  if (err instanceof GrammyError) {
    if (err.error_code === 403) return { ok: false, reason: 'blocked' };
    if (err.error_code === 429) {
      return { ok: false, reason: 'rate_limited', retryAfterSec: err.parameters.retry_after ?? 1 };
    }
  }
  return { ok: false, reason: 'error' };
}

/**
 * Пуш через `sendMessage` с кнопкой web_app (`webAppUrl` ставит `tgWebAppStartParam`).
 * `url` вернул null (PUBLIC_URL не https): пуш уходит без кнопки.
 */
export function telegramPushApi(
  api: Pick<Api, 'sendMessage'>,
  url: (startParam: string) => string | null,
  logger: Logger,
): PushApi {
  return {
    async send(userId, text, button) {
      try {
        const appUrl = url(button.startParam);
        await api.sendMessage(
          userId,
          text,
          appUrl ? { reply_markup: new InlineKeyboard().webApp(button.text, appUrl) } : {},
        );
        return { ok: true };
      } catch (err) {
        const res = classifySendError(err);
        if (!res.ok && res.reason === 'error') {
          logger.warn(
            {
              userId,
              err:
                err instanceof GrammyError
                  ? err.error_code
                  : err instanceof Error
                    ? err.name
                    : 'unknown',
            },
            'push not delivered',
          );
        }
        return res;
      }
    },
  };
}
