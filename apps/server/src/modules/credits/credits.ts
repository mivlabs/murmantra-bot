import { DEFAULT_SKU_FOR_CREDIT, WELCOME_GIFT, type CreditKind } from '@ezokot/core';
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { DbOrTx, Tx } from '../../db/client';
import { creditLedger, readings, users } from '../../db/schema';
import { AppError } from '../../errors';

/**
 * Кредиты. `credit_ledger` единственный источник правды: баланс = sum(delta) по виду.
 * Любое изменение баланса идёт строкой в ledger, отдельного поля «баланс» нет.
 */

export type GrantReason = 'purchase' | 'referral' | 'admin' | 'welcome';

/** Причины начислений, из которых складывается «купленное и подаренное» (для возврата платежа). */
const GRANT_REASONS: readonly GrantReason[] = ['purchase', 'referral', 'admin', 'welcome'];

/** Строки ledger одного reading: списание и возвраты по нему. */
const READING_REASONS = ['consume', 'refund_failed', 'refund_unclear'] as const;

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

/**
 * Подарок к первому листку: расклад на три карты в запас, один раз на аккаунт. Только в
 * транзакции первого онбординга (строка users уже заблокирована). Строки ledger переживают
 * `/deleteme`, поэтому вернувшаяся после удаления второй подарок не получит.
 */
export async function grantWelcomeGift(tx: Tx, userId: number): Promise<boolean> {
  await lockUser(tx, userId);
  const [had] = await tx
    .select({ id: creditLedger.id })
    .from(creditLedger)
    .where(and(eq(creditLedger.userId, userId), eq(creditLedger.reason, 'welcome')))
    .limit(1);
  if (had) return false;
  await grant(tx, { userId, ...WELCOME_GIFT, reason: 'welcome' });
  return true;
}

/**
 * Этим списанием потрачен подарок к первому листку: он был, а до этого расклада она ничего этого
 * вида не тратила (возвращённые списания не в счёт). Вызывать после `consume` в той же транзакции.
 */
export async function isWelcomeGiftSpend(tx: Tx, userId: number): Promise<boolean> {
  const { creditKind } = WELCOME_GIFT;
  const [row] = await tx
    .select({
      welcome: sql<string>`count(*) filter (where ${creditLedger.reason} = 'welcome')`,
      spent: sql<string>`coalesce(-sum(${creditLedger.delta}) filter (where ${creditLedger.reason} in ('consume', 'refund_failed', 'refund_unclear')), 0)`,
    })
    .from(creditLedger)
    .where(and(eq(creditLedger.userId, userId), eq(creditLedger.creditKind, creditKind)));
  return Number(row?.welcome ?? 0) > 0 && Number(row?.spent ?? 0) === 1;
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
 * списано под этот reading (consume минус уже сделанные возвраты), повторный вызов ничего
 * не делает. Строка reading блокируется, поэтому runner и sweeper не вернут дважды.
 * Возвращает число возвращённых кредитов.
 */
export async function refundForFailed(tx: Tx, readingId: string): Promise<number> {
  return refundReading(tx, readingId, 'refund_failed');
}

/**
 * Хорар с вердиктом «небо молчит»: расклад возвращается в запас (`refund_unclear`). Та же
 * идемпотентность, что у возврата за упавший: если генерация потом упадёт, второго возврата не будет.
 */
export async function refundUnclear(tx: Tx, readingId: string): Promise<number> {
  return refundReading(tx, readingId, 'refund_unclear');
}

async function refundReading(
  tx: Tx,
  readingId: string,
  reason: 'refund_failed' | 'refund_unclear',
): Promise<number> {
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
        inArray(creditLedger.reason, [...READING_REASONS]),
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
      reason,
      readingId,
    });
    refunded += owed;
  }
  return refunded;
}

/**
 * Сколько кредитов одного начисления ещё не потрачено. Тратится сначала старое (FIFO), поэтому
 * текущий баланс «держат» самые новые начисления: идём от нового к старому и раздаём баланс.
 * `grants` — положительные начисления этого вида за вычетом уже сделанных по ним возвратов.
 * Чистая функция, баланс не уходит в минус.
 */
export function unusedOfGrant(
  grants: readonly { id: number; amount: number }[],
  balance: number,
  targetId: number,
): number {
  let remaining = Math.max(balance, 0);
  for (const g of [...grants].sort((a, b) => b.id - a.id)) {
    const take = Math.min(Math.max(g.amount, 0), remaining);
    if (g.id === targetId) return take;
    remaining -= take;
  }
  return 0;
}

/**
 * Возврат покупки: списывает неиспользованный остаток кредитов этого платежа (`payment_refund`).
 * Только в транзакции: блокирует пользователя, баланс не уходит в минус. Возвращает, сколько списано.
 */
export async function debitForPaymentRefund(
  tx: Tx,
  args: { userId: number; creditKind: CreditKind; paymentId: string },
): Promise<number> {
  await lockUser(tx, args.userId);
  const rows = await tx
    .select({
      id: creditLedger.id,
      delta: creditLedger.delta,
      reason: creditLedger.reason,
      paymentId: creditLedger.paymentId,
    })
    .from(creditLedger)
    .where(
      and(
        eq(creditLedger.userId, args.userId),
        eq(creditLedger.creditKind, args.creditKind),
        inArray(creditLedger.reason, [...GRANT_REASONS, 'payment_refund']),
      ),
    );
  // Начисления: строки без платежа по одной, строки платежа (покупка и уже сделанные возвраты)
  // сворачиваем в одно начисление на платёж.
  const grants: { id: number; amount: number }[] = [];
  const byPayment = new Map<string, { id: number; amount: number }>();
  for (const r of rows) {
    if (r.paymentId) {
      const g = byPayment.get(r.paymentId) ?? { id: 0, amount: 0 };
      if (r.reason !== 'payment_refund') g.id = Math.max(g.id, r.id);
      g.amount += r.delta;
      byPayment.set(r.paymentId, g);
    } else if (r.reason !== 'payment_refund' && r.delta > 0) {
      grants.push({ id: r.id, amount: r.delta });
    }
  }
  grants.push(...byPayment.values());
  const target = byPayment.get(args.paymentId);
  if (!target) return 0;
  const balance = await getBalance(tx, args.userId, args.creditKind);
  const total = unusedOfGrant(grants, balance, target.id);
  if (total <= 0) return 0;
  await tx.insert(creditLedger).values({
    userId: args.userId,
    creditKind: args.creditKind,
    delta: -total,
    reason: 'payment_refund',
    paymentId: args.paymentId,
  });
  return total;
}
