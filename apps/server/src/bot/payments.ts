import type { Bot } from 'grammy';
import { InlineKeyboard } from 'grammy';
import type { Db } from '../db/client';
import type { Logger } from '../logger';
import type { PaymentsApi } from '../modules/payments/api';
import {
  fulfill,
  isAlreadyRefunded,
  PRE_CHECKOUT_ERRORS,
  validatePreCheckout,
  type PreCheckoutResult,
} from '../modules/payments/payments';
import { OPEN_APP, PAYMENT_DONE, PAYMENT_REJECTED } from './texts';

export interface PaymentHandlersDeps {
  db: Db;
  logger: Logger;
  api: PaymentsApi;
  /** Mini App для кнопки «вернуться»; null — без кнопки (PUBLIC_URL не https). */
  appUrl: string | null;
  notify: (text: string) => Promise<number>;
  /** Сколько ждать проверку до ответа `ok=false`. Telegram даёт 10 секунд. */
  preCheckoutTimeoutMs?: number;
}

const PRE_CHECKOUT_TIMEOUT_MS = 8_000;

function withTimeout<T>(p: Promise<T>, ms: number, onTimeout: T): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const t = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(onTimeout), ms);
  });
  return Promise.race([p, t]).finally(() => clearTimeout(timer));
}

/** `pre_checkout_query` и `message:successful_payment` (docs/business-processes.md 2.5). */
export function registerPaymentHandlers(bot: Bot, deps: PaymentHandlersDeps): void {
  const { db, logger } = deps;

  bot.on('pre_checkout_query', async (ctx) => {
    const q = ctx.preCheckoutQuery;
    const timeoutMs = deps.preCheckoutTimeoutMs ?? PRE_CHECKOUT_TIMEOUT_MS;
    const failed: PreCheckoutResult = { ok: false, message: PRE_CHECKOUT_ERRORS.internal };
    const res = await withTimeout(
      validatePreCheckout(db, {
        userId: q.from.id,
        currency: q.currency,
        totalAmount: q.total_amount,
        payload: q.invoice_payload,
      }).catch((err: unknown) => {
        logger.error(
          { userId: q.from.id, err: err instanceof Error ? err.name : 'unknown' },
          'pre_checkout validation failed',
        );
        return failed;
      }),
      timeoutMs,
      failed,
    );
    if (!res.ok)
      logger.warn({ userId: q.from.id, orderId: q.invoice_payload }, 'pre_checkout rejected');
    await ctx.answerPreCheckoutQuery(res.ok, res.ok ? undefined : { error_message: res.message });
  });

  bot.on('message:successful_payment', async (ctx) => {
    const payment = ctx.message.successful_payment;
    const userId = ctx.from.id;
    const chargeId = payment.telegram_payment_charge_id;
    let res;
    try {
      res = await fulfill(db, { userId, payment });
    } catch (err) {
      // Звёзды списаны, а запись не прошла: без админа пользователь останется без кредитов.
      logger.error(
        {
          userId,
          orderId: payment.invoice_payload,
          err: err instanceof Error ? err.name : 'unknown',
        },
        'fulfill failed',
      );
      try {
        await deps.notify(
          `Ошибка оплаты: платёж не записан\nПользователь: ${userId}\nOrder: ${payment.invoice_payload}\n` +
            `Charge: ${chargeId}\nЗвёзд: ${payment.total_amount}`,
        );
      } catch {
        logger.error({ userId }, 'fulfill failed: admin notify failed');
      }
      // Пробрасываем исходную ошибку: вебхук ответит 5xx, и Telegram пришлёт successful_payment
      // повторно. Повтор безопасен: fulfill идемпотентен по telegram_payment_charge_id.
      throw err;
    }

    if (res.status === 'duplicate') {
      logger.info({ userId }, 'successful_payment duplicate ignored');
      return;
    }
    if (res.status === 'rejected') {
      // Платёж не сходится с order: кредиты не начисляем, звёзды сразу возвращаем.
      logger.error(
        { userId, orderId: payment.invoice_payload, reason: res.reason },
        'payment rejected',
      );
      let refunded = false;
      try {
        await deps.api.refundStarPayment(userId, chargeId);
        refunded = true;
      } catch (err) {
        // Звёзды уже вернули (повтор апдейта после нашего же возврата или вручную): это успех.
        if (isAlreadyRefunded(err)) {
          refunded = true;
        } else {
          logger.error(
            { userId, err: err instanceof Error ? err.name : 'unknown' },
            'auto refund failed',
          );
        }
      }
      await deps.notify(
        `Платёж не сошёлся с заказом (${res.reason})\nПользователь: ${userId}\n` +
          `Order: ${payment.invoice_payload}\nCharge: ${chargeId}\nЗвёзд: ${payment.total_amount}\n` +
          (refunded ? 'Звёзды возвращены автоматически.' : 'Автовозврат не прошёл, верни вручную.'),
      );
      if (refunded) await ctx.reply(PAYMENT_REJECTED);
      return;
    }

    logger.info({ userId, orderId: res.orderId, sku: res.sku }, 'payment fulfilled');
    await ctx.reply(
      PAYMENT_DONE,
      deps.appUrl ? { reply_markup: new InlineKeyboard().webApp(OPEN_APP, deps.appUrl) } : {},
    );
  });
}
