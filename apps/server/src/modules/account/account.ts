import { and, eq, isNotNull, notInArray, sql } from 'drizzle-orm';
import type { Db } from '../../db/client';
import {
  compatInvites,
  compatPairs,
  creditLedger,
  dailyCards,
  events,
  payments,
  questions,
  readings,
  users,
} from '../../db/schema';

/**
 * /deleteme (data-model.md, «Правила»). Строка users остаётся (на неё ссылаются payments и ledger),
 * но все персональные поля обнуляются и ставится deleted_at. payments не удаляются, а обезличиваются.
 * credit_ledger хранится как учёт денег, у записей обнуляется ссылка на удалённые readings.
 */
export async function deleteAccount(db: Db, userId: number, now: Date = new Date()): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.delete(dailyCards).where(eq(dailyCards.userId, userId));
    await tx
      .update(creditLedger)
      .set({ readingId: null })
      .where(and(eq(creditLedger.userId, userId), isNotNull(creditLedger.readingId)));

    await tx.delete(compatInvites).where(eq(compatInvites.ownerId, userId));
    await tx
      .update(compatInvites)
      .set({ inviteeId: null })
      .where(eq(compatInvites.inviteeId, userId));

    await tx.delete(readings).where(eq(readings.userId, userId));

    // Пары, на которые ещё ссылаются чужие readings, не удаляем, но чистим данные партнёра.
    const stillUsed = tx
      .select({ id: readings.pairId })
      .from(readings)
      .where(isNotNull(readings.pairId));
    await tx
      .delete(compatPairs)
      .where(and(eq(compatPairs.userA, userId), notInArray(compatPairs.id, stillUsed)));
    await tx
      .update(compatPairs)
      .set({ partnerName: null, partnerBirth: null })
      .where(eq(compatPairs.userA, userId));
    await tx.update(compatPairs).set({ userB: null }).where(eq(compatPairs.userB, userId));

    // referrals не удаляем: там только id, а запись держит «одна приглашённая = одна награда»
    // (иначе /deleteme и повторный вход по ссылке давали бы пригласившей новую награду).
    await tx.delete(events).where(eq(events.userId, userId));
    await tx.delete(questions).where(eq(questions.userId, userId));

    await tx
      .update(payments)
      .set({
        raw: sql`${payments.raw} - 'first_name' - 'last_name' - 'username' - 'from' - 'name' - 'order_info'`,
      })
      .where(eq(payments.userId, userId));

    await tx
      .update(users)
      .set({
        firstName: '',
        username: null,
        languageCode: null,
        displayName: null,
        birthDate: null,
        cityId: null,
        refCode: `deleted_${userId}`,
        startParam: null,
        pushEnabled: false,
        lastPushOn: null,
        onboardedAt: null,
        deletedAt: now,
      })
      .where(eq(users.id, userId));
  });
}
