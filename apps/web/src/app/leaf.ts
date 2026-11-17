import type { LeafResponse } from '@ezokot/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { api } from '../api/client';
import { msUntilNextDay } from '../lib/day';
import { ME_KEY } from './me';

/** Листок дня (`GET /leaf`): сегодня, вчера и серия. */
export const LEAF_KEY = ['leaf'] as const;

/**
 * Листок дня. Перезапрашиваем при открытии экрана и сразу после полуночи в таймзоне
 * пользователя: новый день приносит новый листок, вчерашний ложится сверху.
 */
export function useLeaf(tz?: string) {
  const q = useQuery({
    queryKey: LEAF_KEY,
    queryFn: ({ signal }) => api.leaf(signal),
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  });
  const { refetch } = q;
  useEffect(() => {
    const t = setTimeout(() => void refetch(), msUntilNextDay(new Date(), tz));
    return () => clearTimeout(t);
  }, [tz, refetch, q.dataUpdatedAt]);
  return q;
}

/** Оторвать листок: сервер тянет карту дня и возвращает обновлённый листок. */
export function useTearLeaf() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.tearLeaf(),
    onSuccess: (res) => {
      qc.setQueryData<LeafResponse>(LEAF_KEY, res);
      void qc.invalidateQueries({ queryKey: ME_KEY });
    },
  });
}
