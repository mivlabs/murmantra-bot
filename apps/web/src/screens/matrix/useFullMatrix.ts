import { useCallback } from 'react';
import { useNavigate } from 'react-router';
import { usePaidReading, usePaywallConfirm } from '../../app/paid';
import { useToast } from '../../components/Toast';
import { toPortraitError } from '../portrait/flow';
import { readingNavState } from '../paths';

/**
 * Полная матрица: `POST /readings {kind: matrix_full}`. Уже куплена или есть кредит — сразу
 * открываем расклад (сервер вернёт существующий). Нет — шторка 99 ★ и оплата. Экран сам рисует
 * `<PaywallSheet {...sheet} />`.
 */
export function useFullMatrix() {
  const paid = usePaidReading();
  const paywall = usePaywallConfirm();
  const navigate = useNavigate();
  const toast = useToast();
  const { run } = paid;
  const { confirm } = paywall;

  const start = useCallback(async () => {
    const out = await run({ kind: 'matrix_full' }, { confirm });
    if (!out) return;
    if (out.status === 'created') {
      void navigate(`/readings/${out.reading.id}`, { state: readingNavState({ fresh: true }) });
    } else if (out.status === 'error') {
      toast.show(toPortraitError(out.error).message, 'error');
    }
  }, [run, confirm, navigate, toast]);

  return { start, busy: paid.busy, sheet: paywall.sheet };
}
