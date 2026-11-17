import type { Reading, ReadingResponse, SkuId } from '@ezokot/contracts';
import { getSku, isSkuId, READING_CREDIT_KIND, SKU_IDS } from '@ezokot/core/browser';
import { ApiRequestError } from '../api/client';
import type { InvoiceResult } from '../app/telegram';
import type { ClientEventName, EventProps } from './analytics';
import { intentId, type IntentStore, type ReadingIntent } from './paidIntent';

/**
 * Платный расклад (docs/business-processes.md 2.4): `POST /readings` с ключом намерения →
 * 402 → (шторка) → `openInvoice` → `paid` → ждём кредит → тот же POST с тем же ключом.
 * Вебхук `successful_payment` может прийти позже колбэка `paid`, поэтому с паузами опрашиваем
 * `GET /me` (POST на каждый повтор создавал бы на сервере новый order) и делаем один POST,
 * когда кредит на балансе. Новый инвойс по этому намерению и этому SKU пока не открываем.
 */

export interface PaidOffer {
  sku: string;
  /** Цена для показа в шторке. Списывает и проверяет сумму сервер. */
  stars: number;
}

export type PaidOutcome =
  /** `duplicate`: хорар на этот вопрос уже был за сутки, вернулся прошлый ответ. */
  | { status: 'created'; reading: Reading; duplicate: boolean }
  /** Закрыла нашу шторку до инвойса. */
  | { status: 'declined'; sku: string }
  /** Закрыла окно оплаты Telegram. */
  | { status: 'cancelled'; sku: string }
  | { status: 'failed'; sku: string }
  /** Оплатить негде: вне Telegram. */
  | { status: 'unsupported'; sku: string }
  /** Оплата прошла, кредит ещё не дошёл: ключ и отметка оплаты сохранены. */
  | { status: 'awaiting'; sku: string }
  /** Другая ошибка API или сети. */
  | { status: 'error'; error: unknown };

export interface PaidDeps {
  createReading(body: ReadingIntent & { idempotency_key: string }): Promise<ReadingResponse>;
  createOrder(sku: SkuId): Promise<{ invoice_url: string }>;
  openInvoice(url: string): Promise<InvoiceResult>;
  /** Балансы из `GET /me` (`credit_kind → количество`). */
  fetchBalances(): Promise<Readonly<Record<string, number>> | undefined>;
  sleep(ms: number): Promise<void>;
  track(name: ClientEventName, props: EventProps): void;
  store: IntentStore;
  /** Оплата прошла или reading создан: перезапросить баланс. */
  onBalanceChanged?(): void;
}

/** Выбор в шторке: другой SKU того же вида кредита (пакет `horary3` вместо `horary1`). */
export interface PaidChoice {
  sku: SkuId;
}

export interface PaidOptions {
  /**
   * Показать шторку перед инвойсом. Без неё инвойс открывается сразу (цена уже на кнопке).
   * `true` — оплатить предложенный сервером SKU, `{sku}` — другой SKU с тем же видом кредита.
   */
  confirm?: (offer: PaidOffer) => Promise<boolean | PaidChoice>;
}

/** Паузы между опросами `/me` после `paid`, мс: в сумме около 17 секунд. */
export const PAID_RETRY_DELAYS: readonly number[] = [600, 1000, 1500, 2500, 4000, 7000];

export function offerFrom402(err: ApiRequestError): PaidOffer & { invoiceUrl: string | null } {
  const sku = typeof err.extra.sku === 'string' ? err.extra.sku : '';
  const invoiceUrl = typeof err.extra.invoice_url === 'string' ? err.extra.invoice_url : null;
  return { sku, stars: isSkuId(sku) ? getSku(sku).stars : 0, invoiceUrl };
}

/** Два SKU кладут кредит одного вида (`horary1` и `horary3`). */
function sameCredit(a: string, b: string): boolean {
  return isSkuId(a) && isSkuId(b) && getSku(a).creditKind === getSku(b).creditKind;
}

/** Недавно оплачен этот SKU или любой другой с тем же видом кредита (купила пакет). */
function paidAnySkuOf(deps: PaidDeps, sku: string): boolean {
  if (deps.store.paidSkuRecently(sku)) return true;
  if (!isSkuId(sku)) return false;
  return SKU_IDS.some((s) => s !== sku && sameCredit(s, sku) && deps.store.paidSkuRecently(s));
}

const is402 = (e: unknown): e is ApiRequestError =>
  e instanceof ApiRequestError && e.code === 'payment_required';

type Attempt = { ok: true; res: ReadingResponse } | { ok: false; error: unknown };

export async function runPaidReading(
  deps: PaidDeps,
  intent: ReadingIntent,
  opts: PaidOptions = {},
): Promise<PaidOutcome> {
  const id = intentId(intent);
  const body = { ...intent, idempotency_key: deps.store.key(id) };

  const attempt = async (): Promise<Attempt> => {
    try {
      return { ok: true, res: await deps.createReading(body) };
    } catch (error) {
      return { ok: false, error };
    }
  };
  const created = (res: ReadingResponse): PaidOutcome => {
    deps.store.clear(id);
    // Потратили кредит этого вида: отметки оплаты его SKU больше не держат инвойс.
    const ck = READING_CREDIT_KIND[res.reading.kind];
    if (res.reading.source === 'credit' && ck) {
      for (const s of SKU_IDS) if (getSku(s).creditKind === ck) deps.store.clearPaidSku(s);
    }
    deps.onBalanceChanged?.();
    return { status: 'created', reading: res.reading, duplicate: res.duplicate === true };
  };
  const hasCredit = async (sku: string): Promise<boolean> => {
    if (!isSkuId(sku)) return true;
    try {
      return ((await deps.fetchBalances())?.[getSku(sku).creditKind] ?? 0) > 0;
    } catch {
      return false;
    }
  };
  /** После оплаты: опрашиваем баланс и делаем POST, только когда кредит дошёл. */
  const waitForCredit = async (sku: string): Promise<PaidOutcome> => {
    for (const ms of PAID_RETRY_DELAYS) {
      await deps.sleep(ms);
      if (!(await hasCredit(sku))) continue;
      const r = await attempt();
      if (r.ok) return created(r.res);
      if (!is402(r.error)) return { status: 'error', error: r.error };
    }
    return { status: 'awaiting', sku };
  };

  const first = await attempt();
  if (first.ok) return created(first.res);
  if (!is402(first.error)) return { status: 'error', error: first.error };

  const offer = offerFrom402(first.error);
  if (deps.store.paidRecently(id) || paidAnySkuOf(deps, offer.sku)) {
    return waitForCredit(offer.sku);
  }

  deps.track('paywall_shown', { sku: offer.sku });
  let sku = offer.sku;
  let url = offer.invoiceUrl;
  if (opts.confirm) {
    const answer = await opts.confirm({ sku, stars: offer.stars });
    if (!answer) {
      deps.track('paywall_cancelled', { sku });
      return { status: 'declined', sku };
    }
    // Другой SKU того же кредита (пакет): ссылка из 402 не подходит, нужен свой заказ.
    if (answer !== true && answer.sku !== sku && sameCredit(answer.sku, sku)) {
      sku = answer.sku;
      url = null;
    }
  }

  if (!url) {
    if (!isSkuId(sku)) return { status: 'error', error: first.error };
    try {
      url = (await deps.createOrder(sku)).invoice_url;
    } catch (error) {
      return { status: 'error', error };
    }
  }

  deps.track('invoice_opened', { sku });
  const status = await deps.openInvoice(url);
  if (status === 'cancelled') {
    deps.track('paywall_cancelled', { sku });
    return { status: 'cancelled', sku };
  }
  if (status === 'failed' || status === 'unsupported') return { status, sku };

  // paid или pending: деньги ушли, дальше только ждём кредит.
  deps.store.markPaid(id);
  deps.store.markPaidSku(sku);
  deps.onBalanceChanged?.();
  return waitForCredit(sku);
}
