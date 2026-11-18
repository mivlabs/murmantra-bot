import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { domAnimation, LazyMotion } from 'framer-motion';
import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { ApiRequestError } from '../api/client';
import { LoadingFill } from '../components/Loading';
import { Screen } from '../components/Screen';
import { ToastProvider } from '../components/Toast';
import { COMPAT_PATH, INVITE_PATH, PAIR_PATH } from '../lib/compat';
import { Home } from '../screens/Home';
import { NotFound } from '../screens/NotFound';
import {
  ASK_PATH,
  DAILY_PATH,
  HISTORY_PATH,
  MATRIX_CALC_PATH,
  NATAL_CALC_PATH,
  READING_PATH,
  SETTINGS_PATH,
  YESNO_PATH,
} from '../screens/paths';
import { TelegramBackButton } from './BackButton';
import { Gate, ONBOARDING_PATH, PORTRAIT_PATH } from './Gate';

// Главная в основном чанке, остальные экраны грузятся при переходе: первый экран быстрее.
const Onboarding = lazy(() =>
  import('../screens/Onboarding').then((m) => ({ default: m.Onboarding })),
);
const Portrait = lazy(() =>
  import('../screens/portrait/Portrait').then((m) => ({ default: m.Portrait })),
);
const Daily = lazy(() => import('../screens/daily/Daily').then((m) => ({ default: m.Daily })));
const Ask = lazy(() => import('../screens/ask/Ask').then((m) => ({ default: m.Ask })));
const History = lazy(() =>
  import('../screens/history/History').then((m) => ({ default: m.History })),
);
const Settings = lazy(() =>
  import('../screens/settings/Settings').then((m) => ({ default: m.Settings })),
);
const ReadingScreen = lazy(() =>
  import('../screens/reading/ReadingScreen').then((m) => ({ default: m.ReadingScreen })),
);

const Compat = lazy(() => import('../screens/compat/Compat').then((m) => ({ default: m.Compat })));
const Pair = lazy(() => import('../screens/compat/Pair').then((m) => ({ default: m.Pair })));
const MatrixCalc = lazy(() =>
  import('../screens/matrix/MatrixCalc').then((m) => ({ default: m.MatrixCalc })),
);
const NatalCalc = lazy(() =>
  import('../screens/natal/NatalCalc').then((m) => ({ default: m.NatalCalc })),
);
const Invite = lazy(() => import('../screens/invite/Invite').then((m) => ({ default: m.Invite })));

// /dev/kit только в dev: в продовой сборке импорт вырезается вместе с веткой.
const DevKit = import.meta.env.DEV ? lazy(() => import('../screens/DevKit')) : null;

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      // Ошибки API с кодом (4xx) не повторяем: повтор их не исправит.
      retry: (count, err) =>
        count < 2 && !(err instanceof ApiRequestError && err.status >= 400 && err.status < 500),
    },
  },
});

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <LazyMotion features={domAnimation} strict>
        <ToastProvider>
          <BrowserRouter>
            <TelegramBackButton />
            <Suspense fallback={<RouteFallback />}>
              <Routes>
                {DevKit && <Route path="/dev/kit" element={<DevKit />} />}
                <Route element={<Gate />}>
                  <Route path="/" element={<Home />} />
                  <Route path={ONBOARDING_PATH} element={<Onboarding />} />
                  <Route path={PORTRAIT_PATH} element={<Portrait />} />
                  <Route path={DAILY_PATH} element={<Daily />} />
                  {/* Отдельного экрана «да или нет» больше нет: это первая ступень «Как ответить». */}
                  <Route path={YESNO_PATH} element={<Navigate to={ASK_PATH} replace />} />
                  <Route path={ASK_PATH} element={<Ask />} />
                  <Route path={HISTORY_PATH} element={<History />} />
                  <Route path={READING_PATH} element={<ReadingScreen />} />
                  <Route path={SETTINGS_PATH} element={<Settings />} />
                  <Route path={COMPAT_PATH} element={<Compat />} />
                  <Route path={PAIR_PATH} element={<Pair />} />
                  <Route path={INVITE_PATH} element={<Invite />} />
                  <Route path={MATRIX_CALC_PATH} element={<MatrixCalc />} />
                  <Route path={NATAL_CALC_PATH} element={<NatalCalc />} />
                </Route>
                <Route path="*" element={<NotFound />} />
              </Routes>
            </Suspense>
          </BrowserRouter>
        </ToastProvider>
      </LazyMotion>
    </QueryClientProvider>
  );
}

/** Пока грузится чанк экрана. */
function RouteFallback() {
  return (
    <Screen top="none">
      <LoadingFill />
    </Screen>
  );
}
