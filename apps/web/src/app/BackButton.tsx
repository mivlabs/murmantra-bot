import { backButton } from '@telegram-apps/sdk-react';
import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { runBackHandler, useHasBackHandler } from './back';
import { isTelegram } from './telegram';

/**
 * Привязывает кнопку «Назад» Telegram к навигации. Видна, когда есть куда вернуться
 * (не первый экран истории) или открыта шторка. В браузере то же делает Escape для шторок.
 */
function historyIndex(): number {
  const state: unknown = window.history.state;
  if (
    typeof state === 'object' &&
    state !== null &&
    'idx' in state &&
    typeof state.idx === 'number'
  ) {
    return state.idx;
  }
  return 0;
}

export function TelegramBackButton() {
  // Подписка на смену адреса: видимость кнопки пересчитывается на каждой навигации.
  useLocation();
  const navigate = useNavigate();
  const hasHandler = useHasBackHandler();
  // react-router хранит номер записи в history.state.idx: 0 у первой. Ключ 'default' не годится:
  // после navigate(replace) с первого экрана (онбординг → портрет) ключ меняется, а назад некуда.
  const visible = hasHandler || historyIndex() > 0;

  useEffect(() => {
    if (!isTelegram()) return;
    if (visible) backButton.show.ifAvailable();
    else backButton.hide.ifAvailable();
  }, [visible]);

  useEffect(() => {
    const goBack = () => {
      if (!runBackHandler()) void navigate(-1);
    };
    if (isTelegram()) {
      const [called, off] = backButton.onClick.ifAvailable(goBack);
      return called ? off : undefined;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') runBackHandler();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navigate]);

  return null;
}
