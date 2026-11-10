import { useCallback, useMemo, useRef, useState } from 'react';
import { api } from '../api/client';
import { useToast } from '../components/Toast';
import { track } from '../lib/analytics';
import { browserKeyValue, createIntentStore, type ReadingIntent } from '../lib/paidIntent';
import {
  runPaidReading,
  type PaidDeps,
  type PaidOffer,
  type PaidOptions,
  type PaidOutcome,
} from '../lib/paidReading';
import { useInvalidateMe } from './me';
import { haptic, openInvoiceUrl } from './telegram';

const store = createIntentStore(browserKeyValue());
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Тексты для итогов оплаты, которые экран сам не разбирает. */
export const PAID_MESSAGES = {
  failed: 'Оплата не прошла. Попробуй ещё раз чуть позже',
  unsupported: 'Оплатить можно только внутри Telegram',
  awaiting: 'Оплата прошла, звёзды ещё в пути. Нажми ещё раз через минуту, покупка не пропадёт',
} as const;

/**
 * Общий хук платного расклада: `run(intent)` создаёт reading, при 402 открывает инвойс и
 * после `paid` повторяет тот же POST. Повторный вызов, пока идёт первый, ничего не делает
 * (возвращает null): двойной тап не создаст второй order. Итоги оплаты (failed, unsupported,
 * awaiting) показывает тостом сам; `created`, `error` и отмены разбирает экран.
 */
export function usePaidReading() {
  const toast = useToast();
  const invalidateMe = useInvalidateMe();
  const [busy, setBusy] = useState(false);
  const inflight = useRef(false);

  const deps = useMemo<PaidDeps>(
    () => ({
      store,
      createReading: (body) => api.createReading(body),
      createOrder: (sku) => api.createOrder(sku),
      openInvoice: openInvoiceUrl,
      fetchBalances: async () => (await api.me()).balances,
      sleep,
      track,
      onBalanceChanged: invalidateMe,
    }),
    [invalidateMe],
  );

  const run = useCallback(
    async (intent: ReadingIntent, opts?: PaidOptions): Promise<PaidOutcome | null> => {
      if (inflight.current) return null;
      inflight.current = true;
      setBusy(true);
      try {
        const out = await runPaidReading(deps, intent, opts);
        if (out.status === 'created') haptic.success();
        else if (out.status === 'failed' || out.status === 'unsupported')
          toast.show(PAID_MESSAGES[out.status], 'error');
        else if (out.status === 'awaiting') toast.show(PAID_MESSAGES.awaiting, 'info', 6000);
        return out;
      } finally {
        inflight.current = false;
        setBusy(false);
      }
    },
    [deps, toast],
  );

  return { run, busy };
}

export interface PaywallState {
  offer: PaidOffer;
}

/**
 * Шторка перед инвойсом как `confirm` для `run`: промис ждёт «Оплатить» (true) или закрытие
 * (false). Сама шторка — `PaywallSheet` с `sheet` из этого хука.
 */
export function usePaywallConfirm() {
  const [state, setState] = useState<PaywallState | null>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);

  const settle = useCallback((ok: boolean) => {
    resolver.current?.(ok);
    resolver.current = null;
    setState(null);
  }, []);

  const confirm = useCallback((offer: PaidOffer) => {
    resolver.current?.(false);
    haptic.warning();
    setState({ offer });
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  return {
    confirm,
    sheet: {
      offer: state?.offer ?? null,
      onPay: () => settle(true),
      onClose: () => settle(false),
    },
  };
}
