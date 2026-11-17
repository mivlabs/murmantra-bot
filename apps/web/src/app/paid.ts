import type { SkuId } from '@ezokot/contracts';
import { getSku } from '@ezokot/core/browser';
import { useCallback, useMemo, useRef, useState } from 'react';
import { api } from '../api/client';
import { useToast } from '../components/Toast';
import { track } from '../lib/analytics';
import { browserKeyValue, createIntentStore, type ReadingIntent } from '../lib/paidIntent';
import { S } from '../lib/text';
import {
  runPaidReading,
  type PaidChoice,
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
  failed: 'Оплата не прошла. Звёзды не списались.',
  unsupported: 'Оплатить можно только внутри Telegram.',
  awaiting: 'Оплата прошла, покупка ещё в пути. Нажми ещё раз через минуту, она не пропадёт.',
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

/**
 * Талон покупки перед инвойсом как `confirm` для `run`: промис ждёт «Оплатить» (выбранный SKU:
 * тот, что предложил сервер, или другой пакет того же вида) или закрытие (false). Сам талон —
 * `PaywallSheet` с `sheet` из этого хука.
 */
export function usePaywallConfirm() {
  const [offer, setOffer] = useState<PaidOffer | null>(null);
  const resolver = useRef<((v: false | PaidChoice) => void) | null>(null);

  const settle = useCallback((v: false | PaidChoice) => {
    resolver.current?.(v);
    resolver.current = null;
    setOffer(null);
  }, []);

  const confirm = useCallback((o: PaidOffer) => {
    resolver.current?.(false);
    haptic.warning();
    setOffer(o);
    return new Promise<false | PaidChoice>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  return {
    confirm,
    sheet: {
      offer,
      onPay: (sku: SkuId) => settle({ sku }),
      onClose: () => settle(false),
    },
  };
}

/**
 * Покупка в запас без вопроса (кнопка «Пополнить»): талон → заказ → окно оплаты Telegram.
 * Кредит начисляет сервер по вебхуку оплаты, здесь только перезапрашиваем баланс.
 */
export function useBuyPack() {
  const toast = useToast();
  const invalidateMe = useInvalidateMe();
  const paywall = usePaywallConfirm();
  const [busy, setBusy] = useState(false);
  const { confirm } = paywall;

  const buy = useCallback(
    async (sku: SkuId): Promise<boolean> => {
      track('paywall_shown', { sku });
      const choice = await confirm({ sku, stars: getSku(sku).stars });
      if (!choice) {
        track('paywall_cancelled', { sku });
        return false;
      }
      setBusy(true);
      try {
        const { invoice_url } = await api.createOrder(choice.sku);
        track('invoice_opened', { sku: choice.sku });
        const status = await openInvoiceUrl(invoice_url);
        if (status === 'paid' || status === 'pending') {
          toast.show(S.purchase.success, 'success');
          invalidateMe();
          // Вебхук оплаты может прийти чуть позже колбэка: перезапросим баланс ещё раз.
          setTimeout(invalidateMe, 2500);
          return true;
        }
        if (status === 'cancelled') track('paywall_cancelled', { sku: choice.sku });
        else toast.show(PAID_MESSAGES[status], 'error');
        return false;
      } catch (err) {
        toast.show(err instanceof Error ? err.message : S.errors.generic, 'error');
        return false;
      } finally {
        setBusy(false);
      }
    },
    [confirm, invalidateMe, toast],
  );

  return { buy, busy, sheet: paywall.sheet };
}
