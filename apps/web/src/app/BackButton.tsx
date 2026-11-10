import { backButton } from '@telegram-apps/sdk-react';
import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { runBackHandler, useHasBackHandler } from './back';
import { isTelegram } from './telegram';

/**
 * Привязывает кнопку «Назад» Telegram к навигации. Видна, когда есть куда вернуться
 * (не первый экран истории) или открыта шторка. В браузере то же делает Escape для шторок.
 */
export function TelegramBackButton() {
  const location = useLocation();
  const navigate = useNavigate();
  const hasHandler = useHasBackHandler();
  // У первой записи истории BrowserRouter ключ 'default'.
  const visible = hasHandler || location.key !== 'default';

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
