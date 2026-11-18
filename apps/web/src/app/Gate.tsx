import { useEffect } from 'react';
import { Navigate, Outlet, useLocation, useNavigate } from 'react-router';
import { Notice } from '../components/Blocks';
import { Button } from '../components/Button';
import { LoadingFill } from '../components/Loading';
import { Screen } from '../components/Screen';
import { useToast } from '../components/Toast';
import { track } from '../lib/analytics';
import { isMatrixStart, pairPath, startAction } from '../lib/compat';
import { MATRIX_CALC_PATH } from '../screens/paths';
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
 * Загрузчик приложения: `POST /auth`, затем развилка. Сначала листок, потом анкета: без даты
 * рождения открыта только главная (обложка, первый листок, карта дня) и экран подписи
 * календаря, с любого другого адреса ведём на листок. После подписи сразу портрет.
 */
export function Gate() {
  const session = useSession();
  const location = useLocation();
  const navigate = useNavigate();
  const toast = useToast();
  const ready = session.data !== undefined && !needsOnboarding(session.data);

  // Вход по ссылке: пара по `compat_<code>` (решил сервер в /auth) или `pair_<id>` из сообщения
  // бота. До подписи календаря ждём: пару по ссылке увидят сразу после неё.
  useEffect(() => {
    if (startHandled || !session.data) return;
    // Калькулятор матрицы открыт и до подписи: по ссылке из соцсетей ведём сразу туда.
    if (!ready) {
      if (isMatrixStart(getStartParam())) {
        startHandled = true;
        if (location.pathname !== MATRIX_CALC_PATH) void navigate(MATRIX_CALC_PATH);
      }
      return;
    }
    startHandled = true;
    if (location.pathname === ONBOARDING_PATH) return;
    const action = startAction(session.data.start, getStartParam());
    if (action?.pushDate) track('push_opened', { date: action.pushDate });
    if (action?.toast) toast.show(action.toast);
    if (action?.path && action.path !== location.pathname) void navigate(action.path);
  }, [ready, session.data, location.pathname, navigate, toast]);

  if (session.isPending) {
    return (
      <Screen top="none">
        <LoadingFill label="открываем календарь" />
      </Screen>
    );
  }

  if (session.isError) {
    return (
      <Screen top="none">
        <Notice
          alert
          title="Не получилось войти"
          label="что случилось"
          actions={
            <Button loading={session.isFetching} onClick={() => void session.refetch()}>
              Попробовать ещё раз
            </Button>
          }
        >
          <p>{session.error.message}</p>
        </Notice>
      </Screen>
    );
  }

  const onOnboarding = location.pathname === ONBOARDING_PATH;
  if (needsOnboarding(session.data)) {
    const open = location.pathname === '/' || location.pathname === MATRIX_CALC_PATH;
    if (!onOnboarding && !open) return <Navigate to="/" replace />;
  } else if (onOnboarding) {
    // Пришли по ссылке совместимости: сразу на пару (2.6), портрет подождёт на листке.
    const pairId = session.data.compat_pair_id;
    if (pairId) {
      startHandled = true;
      return <Navigate to={pairPath(pairId)} replace />;
    }
    // Календарь только что подписан (ответ сервера обновил профиль): следующий шаг портрет.
    // Портрет у пользователя один, и `fresh` лишь экономит GET: POST вернёт уже существующий.
    const state: PortraitLocationState = { fresh: true };
    return <Navigate to={PORTRAIT_PATH} replace state={state} />;
  }
  return <Outlet />;
}
