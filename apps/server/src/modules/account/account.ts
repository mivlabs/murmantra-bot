import { and, eq, inArray, isNotNull, notInArray, or, sql } from 'drizzle-orm';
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
import type { Logger } from '../../logger';
import type { Storage } from '../storage/storage';

export interface DeleteAccountOptions {
  now?: Date;
  /** Картинки шеринга удалённых readings и readings её пар удаляются после коммита. */
  storage?: Pick<Storage, 'delete'>;
  logger?: Pick<Logger, 'warn'>;
}

/**
 * /deleteme (data-model.md, «Правила»). Строка users остаётся (на неё ссылаются payments и ledger),
 * но все персональные поля обнуляются и ставится deleted_at. payments не удаляются, а обезличиваются.
 * credit_ledger хранится как учёт денег, у записей обнуляется ссылка на удалённые readings.
 *
 * Пара по ссылке, которую держит полный разбор второй участницы, остаётся у неё одной: авторство
 * переходит к ней (`user_a := user_b`, `user_b := null`), удалённая (и вернувшаяся заново) пару
 * больше не видит. Картинки сторис с её именем (readings её пар) и её собственные удаляются.
 */
export async function deleteAccount(
  db: Db,
  userId: number,
  opts: DeleteAccountOptions = {},
): Promise<void> {
  const now = opts.now ?? new Date();
  const imageKeys = await db.transaction(async (tx) => {
    const keys: string[] = [];
    const myPairs = tx
      .select({ id: compatPairs.id })
      .from(compatPairs)
      .where(or(eq(compatPairs.userA, userId), eq(compatPairs.userB, userId)));
    // Карточки пар, где есть её имя: обнуляем кэш (перерисуются без неё), файлы удалим после коммита.
    // RETURNING после SET отдал бы уже null: ключи читаем до обнуления.
    const pairCards = await tx
      .select({ id: readings.id, key: readings.shareImageKey })
      .from(readings)
      .where(and(inArray(readings.pairId, myPairs), isNotNull(readings.shareImageKey)))
      .for('update');
    if (pairCards.length > 0) {
      await tx
        .update(readings)
        .set({ shareImageKey: null })
        .where(
          inArray(
            readings.id,
            pairCards.map((r) => r.id),
          ),
        );
    }

    await tx.delete(dailyCards).where(eq(dailyCards.userId, userId));
    // Ссылки учёта на удаляемые readings (и её собственные, и чужие: повтор упавшего разбора пары
    // переносит reading к купившей заново, а первое списание остаётся за первой покупательницей).
    await tx
      .update(creditLedger)
      .set({ readingId: null })
      .where(
        or(
          and(eq(creditLedger.userId, userId), isNotNull(creditLedger.readingId)),
          inArray(
            creditLedger.readingId,
            tx.select({ id: readings.id }).from(readings).where(eq(readings.userId, userId)),
          ),
        ),
      );

    await tx.delete(compatInvites).where(eq(compatInvites.ownerId, userId));
    await tx
      .update(compatInvites)
      .set({ inviteeId: null })
      .where(eq(compatInvites.inviteeId, userId));

    const own = await tx
      .delete(readings)
      .where(eq(readings.userId, userId))
      .returning({ key: readings.shareImageKey });
    for (const r of [...pairCards, ...own]) if (r.key) keys.push(r.key);

    // Пары, на которые ещё ссылаются чужие readings, не удаляем, но чистим данные партнёра.
    const stillUsed = tx
      .select({ id: readings.pairId })
      .from(readings)
      .where(isNotNull(readings.pairId));
    await tx
      .delete(compatPairs)
      .where(and(eq(compatPairs.userA, userId), notInArray(compatPairs.id, stillUsed)));
    // Пара по ссылке с её полным разбором у второй участницы: пара переходит к той целиком.
    await tx
      .update(compatPairs)
      .set({ userA: sql`${compatPairs.userB}`, userB: null })
      .where(and(eq(compatPairs.userA, userId), isNotNull(compatPairs.userB)));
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
    return keys;
  });

  // Файлы после коммита: откат транзакции не должен оставить reading без картинки.
  if (opts.storage) {
    for (const key of imageKeys) {
      try {
        await opts.storage.delete(key);
      } catch (err) {
        opts.logger?.warn(
          { userId, err: err instanceof Error ? err.name : 'unknown' },
          'share image delete failed',
        );
      }
    }
  }
}
