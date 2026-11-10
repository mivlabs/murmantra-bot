import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { domAnimation, LazyMotion } from 'framer-motion';
import { lazy, Suspense } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router';
import { ApiRequestError } from '../api/client';
import { ToastProvider } from '../components/Toast';
import { Home } from '../screens/Home';
import { NotFound } from '../screens/NotFound';
import { Onboarding } from '../screens/Onboarding';
import { Portrait } from '../screens/portrait/Portrait';
import { TelegramBackButton } from './BackButton';
import { Gate, ONBOARDING_PATH, PORTRAIT_PATH } from './Gate';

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
            <Suspense fallback={null}>
              <Routes>
                {DevKit && <Route path="/dev/kit" element={<DevKit />} />}
                <Route element={<Gate />}>
                  <Route path="/" element={<Home />} />
                  <Route path={ONBOARDING_PATH} element={<Onboarding />} />
                  <Route path={PORTRAIT_PATH} element={<Portrait />} />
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
