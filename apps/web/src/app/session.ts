import type { AuthResponse, Me, OnboardingResponse } from '@ezokot/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { api } from '../api/client';

/** Ключ кэша профиля из `POST /auth` (без балансов и лимитов, их отдаёт `GET /me`). */
export const SESSION_KEY = ['session'] as const;

/** Вход: `POST /auth` один раз за запуск. Дальше профиль обновляем из ответов API. */
export function useSession() {
  return useQuery<SessionMe>({
    queryKey: SESSION_KEY,
    queryFn: () => api.auth(),
    staleTime: Infinity,
    gcTime: Infinity,
  });
}

/**
 * Профиль сессии: ответ `/auth` (с итогом параметра запуска `start`) или онбординга (с
 * `compat_pair_id`, если она пришла по ссылке совместимости).
 */
export type SessionMe = Me &
  Partial<Pick<AuthResponse, 'start'>> &
  Partial<Pick<OnboardingResponse, 'compat_pair_id'>>;

/** Заменить профиль в кэше (ответ онбординга, PATCH /me). Итог `start` из `/auth` не теряем. */
export function useSetSession() {
  const qc = useQueryClient();
  return useCallback(
    (me: SessionMe) =>
      qc.setQueryData<SessionMe>(SESSION_KEY, (prev) =>
        prev?.start && !me.start ? { ...me, start: prev.start } : me,
      ),
    [qc],
  );
}

/** Нужен ли онбординг: сервер пускает к раскладам только с `onboarded` (и датой рождения). */
export function needsOnboarding(me: Me): boolean {
  return !me.onboarded || !me.birth_date;
}
