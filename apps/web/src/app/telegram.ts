import {
  backButton,
  hapticFeedback,
  init,
  isTMA,
  miniApp,
  retrieveRawInitData,
  swipeBehavior,
  viewport,
} from '@telegram-apps/sdk-react';
import { CHROME, type Veil } from '../styles/theme';

let inTelegram = false;
let currentVeil: Veil | null = null;

/** true, если приложение открыто внутри Telegram и SDK инициализирован. */
export function isTelegram(): boolean {
  return inTelegram;
}

/**
 * Инициализация TG SDK. Вне Telegram (dev в браузере) ничего не делает и возвращает false:
 * тогда сервер авторизует через DEV_AUTH_USER_ID.
 */
export function initTelegram(): boolean {
  if (!isTMA()) return false;
  try {
    init();
  } catch {
    return false;
  }
  inTelegram = true;

  backButton.mount.ifAvailable();
  swipeBehavior.mount.ifAvailable();
  // Вертикальный свайп сворачивает приложение: мешает шторкам и прокрутке.
  swipeBehavior.disableVertical.ifAvailable();
  miniApp.mountSync.ifAvailable();
  applyChrome('dim');

  // expand не требует смонтированного viewport: не ждём ответа клиента на запросы safe area.
  viewport.expand.ifAvailable();
  const [mounting, promise] = viewport.mount.ifAvailable();
  if (mounting) {
    promise
      // --tg-viewport-*: высота и safe area insets, их читает Screen (tokens.css).
      .then(() => viewport.bindCssVars.ifAvailable())
      .catch(() => undefined);
  }
  miniApp.ready.ifAvailable();
  return true;
}

/**
 * Красит шапку, фон и нижнюю панель Telegram в цвет нашего фона. Приложение всегда в своей теме:
 * тему Telegram (светлую или тёмную) не читаем и не применяем.
 */
export function applyChrome(veil: Veil): void {
  if (!inTelegram || currentVeil === veil) return;
  currentVeil = veil;
  const c = CHROME[veil];
  miniApp.setHeaderColor.ifAvailable(c.header as `#${string}`);
  miniApp.setBackgroundColor.ifAvailable(c.background as `#${string}`);
  miniApp.setBottomBarColor.ifAvailable(c.bottomBar as `#${string}`);
}

/** Сырой initData для заголовка `Authorization: tma …`. Вне Telegram undefined. */
export function initDataRaw(): string | undefined {
  if (!inTelegram) return undefined;
  try {
    return retrieveRawInitData();
  } catch {
    return undefined;
  }
}

/** Тактильная отдача. Вне Telegram и на старых клиентах молча ничего не делает. */
export const haptic = {
  /** Лёгкий тап: нажатие кнопки. */
  tap: () => void hapticFeedback.impactOccurred.ifAvailable('light'),
  /** Весомый момент: вытянули карту, открыли результат. */
  heavy: () => void hapticFeedback.impactOccurred.ifAvailable('medium'),
  select: () => void hapticFeedback.selectionChanged.ifAvailable(),
  success: () => void hapticFeedback.notificationOccurred.ifAvailable('success'),
  warning: () => void hapticFeedback.notificationOccurred.ifAvailable('warning'),
  error: () => void hapticFeedback.notificationOccurred.ifAvailable('error'),
};
