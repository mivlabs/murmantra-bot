import type { Logger } from '../../logger';

/**
 * Сообщение пользовательнице от бота (покупка совместимости второй участницей, реферальная
 * награда). Bot API за интерфейсом: в проде `bot.api.sendMessage`, в тестах фейк.
 * Отправка best-effort: ошибка (бот заблокирован, чат не начат) не роняет вызывающий код.
 */
export interface UserMessenger {
  /** `button.startParam` открывает Mini App с этим параметром запуска (`pair_<id>`). */
  send(
    userId: number,
    text: string,
    button?: { text: string; startParam?: string },
  ): Promise<boolean>;
}

/** Бот не настроен: только запись в лог (без текста, только id и длина). */
export function logOnlyMessenger(logger: Logger): UserMessenger {
  return {
    async send(userId, text) {
      logger.info({ userId, len: text.length }, 'user message skipped: bot not configured');
      return false;
    },
  };
}

/** Отправка нескольких сообщений после коммита: ошибки уже внутри send, тут не ждём их порядка. */
export async function sendAll(
  messenger: UserMessenger | undefined,
  messages: readonly {
    userId: number;
    text: string;
    button?: { text: string; startParam?: string };
  }[],
): Promise<void> {
  if (!messenger) return;
  await Promise.all(messages.map((m) => messenger.send(m.userId, m.text, m.button)));
}

/**
 * Готовое сообщение для `WebApp.shareMessage` (Bot API 8.0, `savePreparedInlineMessage`):
 * карточка с текстом и кнопкой-ссылкой, которую пользовательница пересылает в любой чат.
 * Возвращает id prepared-сообщения или null (бот не настроен, Telegram отказал): тогда клиент
 * откроет обычный диалог «Поделиться» (`t.me/share/url`).
 */
export interface ShareApi {
  prepare(
    userId: number,
    msg: {
      id: string;
      title: string;
      text: string;
      buttonText: string;
      url: string;
      /** Картинка крупным превью над текстом (карточка сторис, PNG по публичной ссылке). */
      previewUrl?: string;
    },
  ): Promise<string | null>;
}
