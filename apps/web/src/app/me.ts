import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect } from 'react';
import { api } from '../api/client';
import { msUntilNextDay } from '../lib/day';

/** Профиль с балансами и лимитами на сегодня (`GET /me`). */
export const ME_KEY = ['me'] as const;

/**
 * `GET /me`: балансы и бесплатные лимиты. Перезапрашиваем при каждом открытии экрана, при
 * возвращении в приложение и сразу после полуночи в таймзоне пользовательницы: лимиты
 * обновляются со сменой суток, и считает их только сервер.
 */
export function useMe() {
  const q = useQuery({
    queryKey: ME_KEY,
    queryFn: ({ signal }) => api.me(signal),
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  });
  const tz = q.data?.tz;
  const { refetch } = q;
  useEffect(() => {
    const t = setTimeout(() => void refetch(), msUntilNextDay(new Date(), tz));
    return () => clearTimeout(t);
  }, [tz, refetch, q.dataUpdatedAt]);
  return q;
}

/** Сбросить кэш `/me` после того, как что-то потратило лимит или кредит. */
export function useInvalidateMe() {
  const qc = useQueryClient();
  return useCallback(() => void qc.invalidateQueries({ queryKey: ME_KEY }), [qc]);
}
