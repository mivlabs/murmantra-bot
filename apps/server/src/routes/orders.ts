import { CreateOrderRequest } from '@ezokot/contracts';
import { Hono } from 'hono';
import { authMiddleware, requireOnboarded, type AuthConfig } from '../auth/middleware';
import type { Db } from '../db/client';
import { AppError } from '../errors';
import type { PaymentsApi } from '../modules/payments/api';
import { createOrder } from '../modules/payments/payments';
import type { AppEnv } from '../types';
import { parseBody } from './parse';

export interface OrderRoutesDeps {
  db: Db;
  auth: AuthConfig;
  /** Без Bot API (бот не настроен) заказы не создаются: 503. */
  payments?: PaymentsApi;
}

/** `POST /orders {sku}` → `{order_id, invoice_url}`. Цену знает только сервер. */
export function orderRoutes(deps: OrderRoutesDeps) {
  const r = new Hono<AppEnv>();
  r.use('/orders', authMiddleware(deps.db, deps.auth), requireOnboarded);

  r.post('/orders', async (c) => {
    const req = await parseBody(c.req.raw, CreateOrderRequest);
    const api = deps.payments;
    if (!api) throw new AppError('unavailable', 'Оплата сейчас недоступна, попробуй позже', 503);
    let order;
    try {
      order = await createOrder({ db: deps.db, api }, c.var.user.id, req.sku);
    } catch (err) {
      if (err instanceof AppError) throw err;
      c.var.log.error(
        { sku: req.sku, err: err instanceof Error ? err.name : 'unknown' },
        'createInvoiceLink failed',
      );
      throw new AppError('unavailable', 'Не получилось открыть оплату, попробуй ещё раз', 503);
    }
    return c.json({ order_id: order.orderId, invoice_url: order.invoiceUrl }, 201);
  });

  return r;
}
