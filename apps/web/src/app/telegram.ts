import {
  backButton,
  downloadFile,
  hapticFeedback,
  init,
  invoice,
  isTMA,
  locationManager,
  miniApp,
  openLink,
  retrieveRawInitData,
  shareMessage,
  shareStory,
  shareURL,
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

/** Итог окна оплаты. `unsupported`: открыть инвойс негде (вне Telegram или старый клиент). */
export type InvoiceResult = 'paid' | 'cancelled' | 'failed' | 'pending' | 'unsupported';

/** Статус от Telegram (там может прийти и незнакомая строка) → наш набор. */
export function toInvoiceResult(status: unknown): InvoiceResult {
  return status === 'paid' || status === 'cancelled' || status === 'pending' ? status : 'failed';
}

type InvoiceMock = (url: string) => unknown;

/**
 * Открывает нативное окно оплаты Telegram Stars по ссылке из `createInvoiceLink`.
 * Только в dev-сборке: если в `window.__EZOKOT_INVOICE__` положена функция, зовём её вместо
 * Telegram (моки Playwright). В продовой сборке ветка вырезается.
 */
export async function openInvoiceUrl(url: string): Promise<InvoiceResult> {
  if (import.meta.env.DEV) {
    const mock = (window as { __EZOKOT_INVOICE__?: InvoiceMock }).__EZOKOT_INVOICE__;
    if (typeof mock === 'function') return toInvoiceResult(await mock(url));
  }
  if (!inTelegram || !invoice.open.isAvailable()) return 'unsupported';
  try {
    return toInvoiceResult(await invoice.open(url, 'url'));
  } catch {
    return 'failed';
  }
}

/** Итог запроса геопозиции. `denied`: отказала или доступ выключен в настройках бота. */
export type LocationResult =
  | { status: 'ok'; lat: number; lon: number }
  | { status: 'denied' }
  | { status: 'unsupported' }
  | { status: 'failed' };

type LocationMock = () => unknown;

const isFiniteNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/**
 * Геопозиция через Telegram LocationManager (Mini Apps 8.0+). Нужна только чтобы найти ближайший
 * город: координаты сразу уходят в `POST /cities/nearest` и нигде не хранятся.
 * В dev-сборке можно подменить `window.__EZOKOT_LOCATION__` (моки Playwright).
 */
export async function requestLocation(): Promise<LocationResult> {
  let raw: unknown;
  if (import.meta.env.DEV) {
    const mock = (window as { __EZOKOT_LOCATION__?: LocationMock }).__EZOKOT_LOCATION__;
    if (typeof mock === 'function') raw = await mock();
  }
  if (raw === undefined) {
    if (!inTelegram || !locationManager.mount.isAvailable()) return { status: 'unsupported' };
    try {
      if (!locationManager.isMounted()) await locationManager.mount();
      if (!locationManager.isAvailable()) return { status: 'unsupported' };
      raw = await locationManager.requestLocation();
    } catch {
      // Отказ приходит как «недоступно»: отличаем по флагам доступа.
      const denied = locationManager.isAccessRequested() && !locationManager.isAccessGranted();
      return { status: denied ? 'denied' : 'failed' };
    }
  }
  if (raw === null) return { status: 'denied' };
  if (typeof raw === 'object') {
    const { latitude, longitude } = raw as { latitude?: unknown; longitude?: unknown };
    if (isFiniteNum(latitude) && isFiniteNum(longitude)) {
      return { status: 'ok', lat: latitude, lon: longitude };
    }
  }
  return { status: 'denied' };
}

/** Настройки доступа к геопозиции для бота (после отказа). Только по тапу пользовательницы. */
export function openLocationSettings(): boolean {
  if (!inTelegram || !locationManager.openSettings.isAvailable()) return false;
  locationManager.openSettings();
  return true;
}

/** Итог «Поделиться». `copied`: вне Telegram ссылку скопировали в буфер. */
export type ShareResult = 'shared' | 'opened' | 'cancelled' | 'copied' | 'unsupported';

export interface ShareInput {
  /** id prepared-сообщения от сервера (`savePreparedInlineMessage`), если бот его подготовил. */
  preparedId: string | null;
  link: string;
  text: string;
}

type ShareMock = (input: ShareInput) => unknown;

/**
 * Поделиться ссылкой-приглашением. Сначала `shareMessage` (Mini Apps 8.0): карточка от бота с
 * кнопкой, пересылается в любой чат одним выбором. Если сообщения нет или клиент старый, обычный
 * диалог Telegram «Поделиться» (`shareURL` → `t.me/share/url`). `switchInlineQuery` не берём:
 * он требует inline-режим бота и обработчик inline-запросов, а выбор результата лишний шаг.
 * В dev-сборке можно подменить `window.__EZOKOT_SHARE__` (моки Playwright).
 */
export async function shareInvite(input: ShareInput): Promise<ShareResult> {
  if (import.meta.env.DEV) {
    const mock = (window as { __EZOKOT_SHARE__?: ShareMock }).__EZOKOT_SHARE__;
    if (typeof mock === 'function') {
      const r = await mock(input);
      return r === 'cancelled' ? 'cancelled' : 'shared';
    }
  }
  if (inTelegram) {
    if (input.preparedId && shareMessage.isAvailable()) {
      try {
        await shareMessage(input.preparedId);
        return 'shared';
      } catch {
        // SDK не отличает закрытие диалога от сбоя: считаем отменой, ссылка останется на экране.
        return 'cancelled';
      }
    }
    if (shareURL.isAvailable()) {
      shareURL(input.link, input.text);
      return 'opened';
    }
  }
  try {
    await navigator.clipboard.writeText(`${input.text}
${input.link}`);
    return 'copied';
  } catch {
    return 'unsupported';
  }
}

/** Итог «В сторис». `fallback`: редактора сторис нет, картинку открыли, чтобы сохранить. */
export type StoryResult = 'opened' | 'fallback' | 'unsupported';

export interface StoryInput {
  imageUrl: string;
  /** Подпись к сторис (до 200 символов без Premium). */
  text: string;
  /** Виджет-ссылка: Telegram добавит её только у Premium, у остальных молча пропустит. */
  widgetLink: { url: string; name: string };
}

type StoryMock = (input: StoryInput) => unknown;

/** Открыть картинку там, где её можно сохранить: браузер Telegram или новая вкладка. */
function openImage(url: string): boolean {
  if (inTelegram && openLink.isAvailable()) {
    openLink(url, { tryInstantView: false });
    return true;
  }
  return window.open(url, '_blank', 'noopener') !== null;
}

/**
 * Редактор сторис Telegram (`shareStory`, Mini Apps 7.8+) с картинкой и виджет-ссылкой.
 * На старом клиенте и вне Telegram открываем картинку, чтобы её сохранили и выложили вручную.
 * В dev-сборке можно подменить `window.__EZOKOT_STORY__` (моки Playwright).
 */
export async function shareToStory(input: StoryInput): Promise<StoryResult> {
  if (import.meta.env.DEV) {
    const mock = (window as { __EZOKOT_STORY__?: StoryMock }).__EZOKOT_STORY__;
    if (typeof mock === 'function') {
      await mock(input);
      return 'opened';
    }
  }
  if (inTelegram && shareStory.isAvailable()) {
    try {
      shareStory(input.imageUrl, {
        text: input.text.slice(0, 200),
        widgetLink: { url: input.widgetLink.url, name: input.widgetLink.name.slice(0, 48) },
      });
      return 'opened';
    } catch {
      // ниже фоллбэк
    }
  }
  return openImage(input.imageUrl) ? 'fallback' : 'unsupported';
}

/** Итог «Сохранить картинку». `opened`: открыли картинку (сохранить долгим тапом). */
export type DownloadResult = 'requested' | 'denied' | 'opened' | 'unsupported';

type DownloadMock = (url: string, fileName: string) => unknown;

/**
 * Нативное окно загрузки Telegram (`downloadFile`, Mini Apps 8.0+). На старых клиентах и вне
 * Telegram открываем картинку. В dev-сборке можно подменить `window.__EZOKOT_DOWNLOAD__`.
 */
export async function saveImage(url: string, fileName: string): Promise<DownloadResult> {
  if (import.meta.env.DEV) {
    const mock = (window as { __EZOKOT_DOWNLOAD__?: DownloadMock }).__EZOKOT_DOWNLOAD__;
    if (typeof mock === 'function') {
      await mock(url, fileName);
      return 'requested';
    }
  }
  if (inTelegram && downloadFile.isAvailable()) {
    try {
      await downloadFile(url, fileName);
      return 'requested';
    } catch {
      // AccessDeniedError: отказалась в диалоге
      return 'denied';
    }
  }
  return openImage(url) ? 'opened' : 'unsupported';
}
