import { useEffect } from 'react';
import { Navigate, Outlet, useLocation, useNavigate } from 'react-router';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { LoadingOrb } from '../components/LoadingOrb';
import { Screen } from '../components/Screen';
import { useToast } from '../components/Toast';
import { track } from '../lib/analytics';
import { pairPath, startAction } from '../lib/compat';
import { getStartParam } from './launch';
import { needsOnboarding, useSession } from './session';

/** Параметр запуска разбираем один раз за запуск (перезапуск экрана не уводит снова на пару). */
let startHandled = false;

export const ONBOARDING_PATH = '/onboarding';
export const PORTRAIT_PATH = '/portrait';

export interface PortraitLocationState {
  /** Пришли сразу после онбординга: портрета нет, создаём без лишнего запроса. */
  fresh?: boolean;
}

/**
 * Загрузчик приложения: `POST /auth`, затем развилка. Без даты рождения на любой адрес ведёт
 * онбординг, после онбординга с него сразу уводит на портрет.
 */
export function Gate() {
  const session = useSession();
  const location = useLocation();
  const navigate = useNavigate();
  const toast = useToast();
  const ready = session.data !== undefined && !needsOnboarding(session.data);

  // Вход по ссылке: пара по `compat_<code>` (решил сервер в /auth) или `pair_<id>` из сообщения
  // бота. До онбординга ждём: пару по ссылке приглашённая увидит сразу после него.
  useEffect(() => {
    if (!ready || startHandled || !session.data) return;
    startHandled = true;
    if (location.pathname === ONBOARDING_PATH) return;
    const action = startAction(session.data.start, getStartParam());
    if (action?.pushDate) track('push_opened', { date: action.pushDate });
    if (action?.toast) toast.show(action.toast);
    if (action?.path && action.path !== location.pathname) void navigate(action.path);
  }, [ready, session.data, location.pathname, navigate, toast]);

  if (session.isPending) {
    return (
      <Screen>
        <div className="flex flex-1 items-center justify-center">
          <LoadingOrb label="открываем" />
        </div>
      </Screen>
    );
  }

  if (session.isError) {
    return (
      <Screen veil="dim">
        <div className="flex flex-1 flex-col justify-center gap-3.5">
          <h1 className="title-on-art text-[38px]">не получилось войти</h1>
          <Card label="что случилось">
            <p className="m-0">{session.error.message}</p>
          </Card>
          <Button loading={session.isFetching} onClick={() => void session.refetch()}>
            Попробовать ещё раз
          </Button>
        </div>
      </Screen>
    );
  }

  const onOnboarding = location.pathname === ONBOARDING_PATH;
  if (needsOnboarding(session.data)) {
    if (!onOnboarding) return <Navigate to={ONBOARDING_PATH} replace />;
  } else if (onOnboarding) {
    // Пришла по ссылке совместимости: сразу на тизер пары (2.6), портрет подождёт на главной.
    const pairId = session.data.compat_pair_id;
    if (pairId) {
      startHandled = true;
      return <Navigate to={pairPath(pairId)} replace />;
    }
    // Онбординг только что прошёл (ответ сервера обновил профиль): следующий шаг портрет (2.1, п. 6).
    // Портрет у пользователя один, и `fresh` лишь экономит GET: POST вернёт уже существующий.
    const state: PortraitLocationState = { fresh: true };
    return <Navigate to={PORTRAIT_PATH} replace state={state} />;
  }
  return <Outlet />;
}
