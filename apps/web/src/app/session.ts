import type { Me } from '@ezokot/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { api } from '../api/client';

/** Ключ кэша профиля из `POST /auth` (без балансов и лимитов, их отдаёт `GET /me`). */
export const SESSION_KEY = ['session'] as const;

/** Вход: `POST /auth` один раз за запуск. Дальше профиль обновляем из ответов API. */
export function useSession() {
  return useQuery({
    queryKey: SESSION_KEY,
    queryFn: () => api.auth(),
    staleTime: Infinity,
    gcTime: Infinity,
  });
}

/** Заменить профиль в кэше (ответ онбординга, PATCH /me). */
export function useSetSession() {
  const qc = useQueryClient();
  return useCallback((me: Me) => qc.setQueryData(SESSION_KEY, me), [qc]);
}

/** Нужен ли онбординг: сервер пускает к раскладам только с `onboarded` (и датой рождения). */
export function needsOnboarding(me: Me): boolean {
  return !me.onboarded || !me.birth_date;
}
