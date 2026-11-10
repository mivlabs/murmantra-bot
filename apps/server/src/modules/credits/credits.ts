import { DEFAULT_SKU_FOR_CREDIT, type CreditKind } from '@ezokot/core';
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { DbOrTx, Tx } from '../../db/client';
import { creditLedger, readings, users } from '../../db/schema';
import { AppError } from '../../errors';

/**
 * Кредиты. `credit_ledger` единственный источник правды: баланс = sum(delta) по виду.
 * Любое изменение баланса идёт строкой в ledger, отдельного поля «баланс» нет.
 */

export type GrantReason = 'purchase' | 'referral' | 'admin';

/** Балансы по видам, только положительные. */
export async function getBalances(db: DbOrTx, userId: number): Promise<Record<string, number>> {
  const rows = await db
    .select({
      kind: creditLedger.creditKind,
      balance: sql<string>`sum(${creditLedger.delta})`,
    })
    .from(creditLedger)
    .where(eq(creditLedger.userId, userId))
    .groupBy(creditLedger.creditKind);
  const out: Record<string, number> = {};
  for (const r of rows) {
    const n = Number(r.balance);
    if (n > 0) out[r.kind] = n;
  }
  return out;
}

export async function getBalance(db: DbOrTx, userId: number, kind: CreditKind): Promise<number> {
  const [row] = await db
    .select({ balance: sql<string>`coalesce(sum(${creditLedger.delta}), 0)` })
    .from(creditLedger)
    .where(and(eq(creditLedger.userId, userId), eq(creditLedger.creditKind, kind)));
  return Number(row?.balance ?? 0);
}

/**
 * Блокирует строку пользователя до конца транзакции. Все операции, которые решают «можно ли
 * списать / есть ли бесплатный лимит», идут после неё: параллельные запросы одного пользователя
 * выстраиваются в очередь.
 */
export async function lockUser(tx: Tx, userId: number): Promise<void> {
  const rows = await tx
    .select({ id: users.id })
    .from(users)
    .where(eq(users.id, userId))
    .for('update');
  if (rows.length === 0) throw new AppError('not_found', 'Пользователь не найден', 404);
}

/** Начисление (покупка, награда, админ). Платёж привязывается через `paymentId`. */
export async function grant(
  tx: DbOrTx,
  args: {
    userId: number;
    creditKind: CreditKind;
    amount: number;
    reason: GrantReason;
    paymentId?: string;
  },
): Promise<void> {
  if (!Number.isInteger(args.amount) || args.amount <= 0) {
    throw new RangeError(`grant amount must be a positive integer, got ${args.amount}`);
  }
  await tx.insert(creditLedger).values({
    userId: args.userId,
    creditKind: args.creditKind,
    delta: args.amount,
    reason: args.reason,
    paymentId: args.paymentId ?? null,
  });
}

export function paymentRequired(creditKind: CreditKind, invoiceUrl: string | null = null) {
  return new AppError('payment_required', 'Нужна оплата', 402, {
    sku: DEFAULT_SKU_FOR_CREDIT[creditKind],
    invoice_url: invoiceUrl,
  });
}

/**
 * Списывает один кредит под reading. Только внутри транзакции: сначала `select … for update`
 * на users, потом проверка баланса и запись `-1`. При нуле бросает `402 payment_required`
 * (транзакция откатывается вместе с вставленным reading).
 */
export async function consume(
  tx: Tx,
  userId: number,
  creditKind: CreditKind,
  readingId: string,
): Promise<void> {
  await lockUser(tx, userId);
  const balance = await getBalance(tx, userId, creditKind);
  if (balance < 1) throw paymentRequired(creditKind);
  await tx.insert(creditLedger).values({
    userId,
    creditKind,
    delta: -1,
    reason: 'consume',
    readingId,
  });
}

/**
 * Возврат кредита за упавший reading. Идемпотентно: возвращает ровно столько, сколько чистыми
 * списано под этот reading (consume минус уже сделанные refund_failed), повторный вызов ничего
 * не делает. Строка reading блокируется, поэтому runner и sweeper не вернут дважды.
 * Возвращает число возвращённых кредитов.
 */
export async function refundForFailed(tx: Tx, readingId: string): Promise<number> {
  const [reading] = await tx
    .select({ id: readings.id })
    .from(readings)
    .where(eq(readings.id, readingId))
    .for('update');
  if (!reading) return 0;
  const rows = await tx
    .select({
      userId: creditLedger.userId,
      kind: creditLedger.creditKind,
      net: sql<string>`sum(${creditLedger.delta})`,
    })
    .from(creditLedger)
    .where(
      and(
        eq(creditLedger.readingId, readingId),
        inArray(creditLedger.reason, ['consume', 'refund_failed']),
      ),
    )
    .groupBy(creditLedger.userId, creditLedger.creditKind);
  let refunded = 0;
  for (const r of rows) {
    const owed = -Number(r.net);
    if (owed <= 0) continue;
    await tx.insert(creditLedger).values({
      userId: r.userId,
      creditKind: r.kind,
      delta: owed,
      reason: 'refund_failed',
      readingId,
    });
    refunded += owed;
  }
  return refunded;
}
