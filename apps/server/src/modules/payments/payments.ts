import { getSku, isOnSale, isSkuId, type SkuId } from '@ezokot/core';
import type { SuccessfulPayment } from 'grammy/types';
import { and, desc, eq, gt, lt } from 'drizzle-orm';
import { z } from 'zod';
import type { Db, DbOrTx } from '../../db/client';
import { orders, payments } from '../../db/schema';
import { AppError } from '../../errors';
import { debitForPaymentRefund, grant } from '../credits/credits';
import { track } from '../analytics/events';
import { STARS_CURRENCY, type PaymentsApi } from './api';

/**
 * Оплата Telegram Stars (docs/business-processes.md 2.5). Цена, количество кредитов и факт оплаты
 * определяет только сервер: клиент присылает лишь SKU. Начисление идемпотентно по
 * `telegram_payment_charge_id`.
 */

export type OrderRow = typeof orders.$inferSelect;
export type PaymentRow = typeof payments.$inferSelect;

/** Сколько живёт неоплаченный order: дольше pre_checkout его не примет, cron пометит `expired`. */
export const ORDER_TTL_MS = 24 * 60 * 60 * 1000;

const orderId = z.uuid();

// ---------- первая покупка ----------

export const STARTER_TAKEN_MESSAGE =
  'Стартовый набор бывает только к первой покупке. Возьми пакет: он тоже выгоднее поштучных.';

/**
 * Покупала ли она что-нибудь. Считается любой принятый платёж, в том числе возвращённый: купить
 * стартовый набор, вернуть его и купить снова нельзя.
 */
export async function hasPurchased(db: DbOrTx, userId: number): Promise<boolean> {
  const [row] = await db
    .select({ id: payments.id })
    .from(payments)
    .where(eq(payments.userId, userId))
    .limit(1);
  return row !== undefined;
}

// ---------- создание order ----------

export interface CreateOrderDeps {
  db: Db;
  api: PaymentsApi;
}

export interface CreatedOrder {
  orderId: string;
  invoiceUrl: string;
}

/** Свежий неоплаченный order на тот же SKU переиспользуем, а не плодим новый на каждый 402. */
export const ORDER_REUSE_MS = 15 * 60 * 1000;

/**
 * Order со статусом `created` + ссылка на инвойс. payload инвойса = order_id. Если у пользователя
 * есть `created` order на этот SKU моложе 15 минут и по текущей цене, берём его и выпускаем ссылку
 * заново. SKU не в продаже: 400 `validation_error`, order не создаётся.
 */
export async function createOrder(
  deps: CreateOrderDeps,
  userId: number,
  skuId: SkuId,
  now: Date = new Date(),
): Promise<CreatedOrder> {
  if (!isOnSale(skuId)) {
    throw new AppError('validation_error', 'Это пока нельзя купить', 400);
  }
  const sku = getSku(skuId);
  if (sku.firstPurchaseOnly && (await hasPurchased(deps.db, userId))) {
    throw new AppError('validation_error', STARTER_TAKEN_MESSAGE, 400);
  }
  const [fresh] = await deps.db
    .select({ id: orders.id })
    .from(orders)
    .where(
      and(
        eq(orders.userId, userId),
        eq(orders.sku, sku.id),
        eq(orders.status, 'created'),
        eq(orders.stars, sku.stars),
        gt(orders.createdAt, new Date(now.getTime() - ORDER_REUSE_MS)),
      ),
    )
    .orderBy(desc(orders.createdAt))
    .limit(1);
  const order =
    fresh ??
    (
      await deps.db
        .insert(orders)
        .values({ userId, sku: sku.id, stars: sku.stars, status: 'created' })
        .returning({ id: orders.id })
    )[0];
  if (!order) throw new Error('insert order returned nothing');
  // Если Telegram не ответил, order так и останется `created` и истечёт по cron.
  const invoiceUrl = await deps.api.createInvoiceLink({
    title: sku.title_ru,
    description: sku.description_ru,
    payload: order.id,
    stars: sku.stars,
  });
  return { orderId: order.id, invoiceUrl };
}

// ---------- pre_checkout_query ----------

export interface PreCheckoutInput {
  userId: number;
  currency: string;
  totalAmount: number;
  payload: string;
}

export type PreCheckoutResult = { ok: true } | { ok: false; message: string };

export const PRE_CHECKOUT_ERRORS = {
  notFound: 'Не нашла этот заказ. Вернись в приложение и открой оплату ещё раз.',
  notPayable: 'Этот заказ уже оплачен или закрыт. Вернись в приложение и открой оплату заново.',
  expired: 'Ссылка на оплату устарела. Вернись в приложение и открой оплату заново.',
  wrongUser: 'Этот заказ создан не для тебя. Открой оплату из своего приложения.',
  wrongAmount: 'Цена изменилась. Вернись в приложение и открой оплату заново.',
  starterTaken:
    'Стартовый набор бывает только к первой покупке. Вернись в приложение и выбери пакет.',
  notOnSale: 'Это пока нельзя купить. Вернись в приложение.',
  internal: 'Что-то пошло не так с оплатой. Попробуй ещё раз через минуту, звёзды не списались.',
} as const;

/**
 * Проверка перед списанием звёзд: order есть, `created`, тот же пользователь, SKU в продаже, сумма и валюта
 * совпадают с order и с каталогом, order не старше суток, стартовый набор только первой покупкой.
 * Только чтение, без блокировок:
 * ответить Telegram нужно за 10 секунд.
 */
export async function validatePreCheckout(
  db: DbOrTx,
  q: PreCheckoutInput,
  now: Date = new Date(),
): Promise<PreCheckoutResult> {
  const id = orderId.safeParse(q.payload);
  if (!id.success) return { ok: false, message: PRE_CHECKOUT_ERRORS.notFound };
  const [order] = await db.select().from(orders).where(eq(orders.id, id.data));
  if (!order) return { ok: false, message: PRE_CHECKOUT_ERRORS.notFound };
  if (order.userId !== q.userId) return { ok: false, message: PRE_CHECKOUT_ERRORS.wrongUser };
  if (!isOnSale(order.sku)) return { ok: false, message: PRE_CHECKOUT_ERRORS.notOnSale };
  if (order.status === 'expired') return { ok: false, message: PRE_CHECKOUT_ERRORS.expired };
  if (order.status !== 'created') return { ok: false, message: PRE_CHECKOUT_ERRORS.notPayable };
  if (now.getTime() - order.createdAt.getTime() > ORDER_TTL_MS) {
    return { ok: false, message: PRE_CHECKOUT_ERRORS.expired };
  }
  const catalogStars = isSkuId(order.sku) ? getSku(order.sku).stars : null;
  if (
    q.currency !== STARS_CURRENCY ||
    q.totalAmount !== order.stars ||
    catalogStars !== order.stars
  ) {
    return { ok: false, message: PRE_CHECKOUT_ERRORS.wrongAmount };
  }
  if (isSkuId(order.sku) && getSku(order.sku).firstPurchaseOnly) {
    if (await hasPurchased(db, q.userId)) {
      return { ok: false, message: PRE_CHECKOUT_ERRORS.starterTaken };
    }
  }
  return { ok: true };
}

// ---------- successful_payment ----------

export interface SuccessfulPaymentInput {
  userId: number;
  payment: SuccessfulPayment;
}

export type FulfillResult =
  | { status: 'paid'; orderId: string; paymentId: string; sku: SkuId; credits: number }
  | { status: 'duplicate' }
  /** Звёзды списаны, но платёж не сходится с order: кредиты не начисляем, звёзды надо вернуть. */
  | {
      status: 'rejected';
      reason: 'unknown_order' | 'wrong_user' | 'not_payable' | 'wrong_amount';
    };

/**
 * Одна транзакция: блокировка order, вставка `payments` (повтор с тем же charge_id ничего не
 * делает), `orders.status=paid`, +N кредитов по каталогу, событие `payment_succeeded`.
 * Order в статусе `expired` тоже принимаем: pre_checkout его пропустил, звёзды уже списаны.
 */
export async function fulfill(db: Db, input: SuccessfulPaymentInput): Promise<FulfillResult> {
  const p = input.payment;
  const chargeId = p.telegram_payment_charge_id;
  return db.transaction(async (tx): Promise<FulfillResult> => {
    const [existing] = await tx
      .select({ id: payments.id })
      .from(payments)
      .where(eq(payments.telegramPaymentChargeId, chargeId));
    if (existing) return { status: 'duplicate' };

    const id = orderId.safeParse(p.invoice_payload);
    if (!id.success) return { status: 'rejected', reason: 'unknown_order' };
    const [order] = await tx.select().from(orders).where(eq(orders.id, id.data)).for('update');
    if (!order || !isSkuId(order.sku)) return { status: 'rejected', reason: 'unknown_order' };

    // После блокировки order: параллельный повтор того же вебхука уже мог вставить платёж.
    const [again] = await tx
      .select({ id: payments.id })
      .from(payments)
      .where(eq(payments.telegramPaymentChargeId, chargeId));
    if (again) return { status: 'duplicate' };

    if (order.userId !== input.userId) return { status: 'rejected', reason: 'wrong_user' };
    if (order.status !== 'created' && order.status !== 'expired') {
      return { status: 'rejected', reason: 'not_payable' };
    }
    if (p.currency !== STARS_CURRENCY || p.total_amount !== order.stars) {
      return { status: 'rejected', reason: 'wrong_amount' };
    }

    const [payment] = await tx
      .insert(payments)
      .values({
        orderId: order.id,
        userId: order.userId,
        telegramPaymentChargeId: chargeId,
        stars: p.total_amount,
        status: 'paid',
        // Только объект successful_payment: имени и контактов в нём нет (order_info не запрашиваем).
        raw: p,
      })
      .onConflictDoNothing()
      .returning({ id: payments.id });
    if (!payment) return { status: 'duplicate' };

    await tx.update(orders).set({ status: 'paid' }).where(eq(orders.id, order.id));
    const sku = getSku(order.sku);
    await grant(tx, {
      userId: order.userId,
      creditKind: sku.creditKind,
      amount: sku.credits,
      reason: 'purchase',
      paymentId: payment.id,
    });
    await track(tx, order.userId, 'payment_succeeded', { sku: sku.id, stars: order.stars });
    return {
      status: 'paid',
      orderId: order.id,
      paymentId: payment.id,
      sku: sku.id,
      credits: sku.credits,
    };
  });
}

// ---------- возврат ----------

export interface RefundDeps {
  db: Db;
  api: PaymentsApi;
}

export type RefundResult =
  | { status: 'refunded'; userId: number; sku: string; stars: number; debited: number }
  | { status: 'not_found' }
  | { status: 'already_refunded' };

/** Telegram уже вернул звёзды по этому платежу (например, вручную): довершаем запись в БД. */
export function isAlreadyRefunded(err: unknown): boolean {
  return err instanceof Error && /CHARGE_ALREADY_REFUNDED/i.test(err.message);
}

/**
 * Возврат по `/refund <charge_id>`: `refundStarPayment`, `payments.status=refunded`,
 * `orders.status=refunded`, списание неиспользованных кредитов этой покупки (баланс в минус не
 * уходит: потраченное не забираем, решение в пользу клиента). Строка платежа заблокирована на
 * время вызова Telegram, поэтому двойной `/refund` не вернёт дважды.
 */
export async function refund(
  deps: RefundDeps,
  chargeId: string,
  adminId: number,
  now: Date = new Date(),
): Promise<RefundResult> {
  return deps.db.transaction(async (tx): Promise<RefundResult> => {
    const [row] = await tx
      .select({ payment: payments, order: orders })
      .from(payments)
      .innerJoin(orders, eq(orders.id, payments.orderId))
      .where(eq(payments.telegramPaymentChargeId, chargeId))
      .for('update', { of: payments });
    if (!row) return { status: 'not_found' };
    if (row.payment.status === 'refunded') return { status: 'already_refunded' };

    try {
      await deps.api.refundStarPayment(row.payment.userId, chargeId);
    } catch (err) {
      if (!isAlreadyRefunded(err)) throw err;
    }

    await tx
      .update(payments)
      .set({ status: 'refunded', refundedAt: now })
      .where(eq(payments.id, row.payment.id));
    await tx.update(orders).set({ status: 'refunded' }).where(eq(orders.id, row.order.id));
    const debited = isSkuId(row.order.sku)
      ? await debitForPaymentRefund(tx, {
          userId: row.payment.userId,
          creditKind: getSku(row.order.sku).creditKind,
          paymentId: row.payment.id,
        })
      : 0;
    await track(tx, row.payment.userId, 'payment_refunded', {
      sku: row.order.sku,
      stars: row.payment.stars,
      credits_debited: debited,
      admin_id: adminId,
    });
    return {
      status: 'refunded',
      userId: row.payment.userId,
      sku: row.order.sku,
      stars: row.payment.stars,
      debited,
    };
  });
}

// ---------- cron ----------

/** Неоплаченные orders старше суток → `expired`. Возвращает число помеченных. */
export async function expireOrders(tx: DbOrTx, now: Date = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - ORDER_TTL_MS);
  const rows = await tx
    .update(orders)
    .set({ status: 'expired' })
    .where(and(eq(orders.status, 'created'), lt(orders.createdAt, cutoff)))
    .returning({ id: orders.id });
  return rows.length;
}

// ---------- для админа ----------

export interface UserPaymentView {
  chargeId: string;
  sku: string;
  stars: number;
  status: string;
  createdAt: Date;
}

/** Последние покупки пользователя (для `/user`). */
export async function listUserPayments(
  db: DbOrTx,
  userId: number,
  limit = 10,
): Promise<UserPaymentView[]> {
  return db
    .select({
      chargeId: payments.telegramPaymentChargeId,
      sku: orders.sku,
      stars: payments.stars,
      status: payments.status,
      createdAt: payments.createdAt,
    })
    .from(payments)
    .innerJoin(orders, eq(orders.id, payments.orderId))
    .where(eq(payments.userId, userId))
    .orderBy(desc(payments.createdAt))
    .limit(limit);
}
