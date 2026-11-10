import { Navigate, Outlet, useLocation } from 'react-router';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { LoadingOrb } from '../components/LoadingOrb';
import { Screen } from '../components/Screen';
import { needsOnboarding, useSession } from './session';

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
    // Онбординг только что прошёл (ответ сервера обновил профиль): следующий шаг портрет (2.1, п. 6).
    // Портрет у пользователя один, и `fresh` лишь экономит GET: POST вернёт уже существующий.
    const state: PortraitLocationState = { fresh: true };
    return <Navigate to={PORTRAIT_PATH} replace state={state} />;
  }
  return <Outlet />;
}
