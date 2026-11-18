import type { NatalRequest } from '@ezokot/contracts';
import { useCallback } from 'react';
import { useNavigate } from 'react-router';
import { usePaidReading, usePaywallConfirm } from '../../app/paid';
import { useToast } from '../../components/Toast';
import { toPortraitError } from '../portrait/flow';
import { readingNavState } from '../paths';

/**
 * Толкование натальной карты: `POST /readings {kind: natal_full, natal}`. Карту сервер считает
 * заново по тем же данным, клиентскому расчёту не доверяет. Та же карта уже открыта — сервер
 * вернёт её без списания. Нет кредита — шторка 499 ★ и оплата. Экран сам рисует
 * `<PaywallSheet {...sheet} />`.
 */
export function useNatalReading() {
  const paid = usePaidReading();
  const paywall = usePaywallConfirm();
  const navigate = useNavigate();
  const toast = useToast();
  const { run } = paid;
  const { confirm } = paywall;

  const start = useCallback(
    async (natal: NatalRequest) => {
      const out = await run({ kind: 'natal_full', natal }, { confirm });
      if (!out) return;
      if (out.status === 'created') {
        void navigate(`/readings/${out.reading.id}`, { state: readingNavState({ fresh: true }) });
      } else if (out.status === 'error') {
        toast.show(toPortraitError(out.error).message, 'error');
      }
    },
    [run, confirm, navigate, toast],
  );

  return { start, busy: paid.busy, sheet: paywall.sheet };
}
