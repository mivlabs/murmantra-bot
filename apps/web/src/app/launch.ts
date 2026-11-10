import { retrieveLaunchParams } from '@telegram-apps/sdk-react';
import { isTelegram } from './telegram';

/**
 * `start_param` из ссылки `t.me/<bot>/app?startapp=…` (ref_<code>, compat_<code>, push_<date>).
 * Сервер сам сохраняет его при первом входе (`POST /auth`), клиенту он нужен для маршрута после
 * онбординга: совместимость (кусок 19), реферальный экран (кусок 21).
 */
const STORAGE_KEY = 'mm.start_param';
// Как на сервере: латиница, цифры, _ и -, до 64 символов (лимит Telegram).
const VALID = /^[A-Za-z0-9_-]{1,64}$/;

let cached: string | null | undefined;

export function normalizeStartParam(raw: unknown): string | null {
  return typeof raw === 'string' && VALID.test(raw) ? raw : null;
}

/** Из Telegram SDK, вне Telegram из адреса (`?startapp=` или `?tgWebAppStartParam=`) для dev. */
export function readStartParam(search: string = window.location.search): string | null {
  if (isTelegram()) {
    try {
      return normalizeStartParam(retrieveLaunchParams().tgWebAppStartParam);
    } catch {
      return null;
    }
  }
  const q = new URLSearchParams(search);
  return normalizeStartParam(q.get('startapp') ?? q.get('tgWebAppStartParam'));
}

/**
 * Запоминает `start_param` на время сессии: после перезагрузки страницы Telegram его не теряет,
 * но в dev адрес меняется при навигации. Вызывается один раз при загрузке.
 */
export function captureStartParam(): string | null {
  const fresh = readStartParam();
  try {
    if (fresh) sessionStorage.setItem(STORAGE_KEY, fresh);
    cached = fresh ?? sessionStorage.getItem(STORAGE_KEY);
  } catch {
    cached = fresh;
  }
  return cached;
}

/** `start_param` этого запуска или null. */
export function getStartParam(): string | null {
  return cached === undefined ? captureStartParam() : cached;
}
