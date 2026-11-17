import { REF_START_PREFIX, type ReferralsResponse } from '@ezokot/contracts';
import { REFERRAL_REWARD } from '@ezokot/core';
import { and, eq, gt, isNotNull, isNull, ne, sql } from 'drizzle-orm';
import type { DbOrTx, Tx } from '../../db/client';
import { referrals, users } from '../../db/schema';
import { grant, lockUser } from '../credits/credits';
import { track } from '../analytics/events';
import { refLink } from '../notify/links';

/**
 * Рефералка (docs/business-processes.md 2.7). Запись `referrals` появляется только при создании
 * пользователя (первый вход в бот), награда только после первого онбординга приглашённой.
 * Повторная награда невозможна: `invitee_id` первичный ключ, `rewarded_at` ставится в той же
 * транзакции, что и начисление, под блокировкой строки referrals.
 */

const REF_CODE = /^[A-Z2-9]{6,16}$/;

/** Код из `ref_<code>`; null, если параметр не реферальный или кривой. */
export function refCodeFromStart(startParam: string | null | undefined): string | null {
  if (!startParam?.startsWith(REF_START_PREFIX)) return null;
  const code = startParam.slice(REF_START_PREFIX.length);
  return REF_CODE.test(code) ? code : null;
}

/**
 * Только что созданная пользовательница пришла по `ref_<code>`: запоминаем пригласившую.
 * Себя пригласить нельзя (у новой ещё нет своего кода, но проверяем явно), удалённых не считаем.
 * Возвращает true, если запись создана.
 */
export async function recordReferralForNewUser(
  db: DbOrTx,
  inviteeId: number,
  startParam: string | null,
): Promise<boolean> {
  const code = refCodeFromStart(startParam);
  if (!code) return false;
  const [inviter] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.refCode, code), isNull(users.deletedAt), ne(users.id, inviteeId)));
  if (!inviter) return false;
  const rows = await db
    .insert(referrals)
    .values({ inviterId: inviter.id, inviteeId })
    .onConflictDoNothing()
    .returning({ id: referrals.inviteeId });
  if (rows.length === 0) return false;
  await track(db, inviteeId, 'gift_opened', { inviter_id: inviter.id });
  return true;
}

const windowStart = (now: Date) =>
  new Date(now.getTime() - REFERRAL_REWARD.windowDays * 24 * 60 * 60 * 1000);

/** Награждённых приглашений пригласившей за окно (`windowDays`). */
async function rewardedInWindow(db: DbOrTx, inviterId: number, now: Date): Promise<number> {
  const [row] = await db
    .select({ n: sql<string>`count(*)` })
    .from(referrals)
    .where(and(eq(referrals.inviterId, inviterId), gt(referrals.rewardedAt, windowStart(now))));
  return Number(row?.n ?? 0);
}

export interface ReferralReward {
  inviteeId: number;
  inviterId: number;
  /** false: у пригласившей исчерпан лимит за окно или аккаунт удалён, подарок только приглашённой. */
  inviterRewarded: boolean;
}

/**
 * Награда за приглашение. Вызывается в транзакции первого онбординга приглашённой (строка
 * приглашённой уже заблокирована). Блокирует строку referrals и пригласившую, чтобы лимит
 * считался без гонок. Без записи или при уже выданной награде ничего не делает.
 */
export async function rewardReferral(
  tx: Tx,
  inviteeId: number,
  now: Date,
): Promise<ReferralReward | null> {
  const [ref] = await tx
    .select()
    .from(referrals)
    .where(and(eq(referrals.inviteeId, inviteeId), isNull(referrals.rewardedAt)))
    .for('update');
  if (!ref) return null;

  const [inviter] = await tx
    .select({ deletedAt: users.deletedAt })
    .from(users)
    .where(eq(users.id, ref.inviterId));
  let inviterRewarded = false;
  if (inviter && !inviter.deletedAt) {
    await lockUser(tx, ref.inviterId);
    inviterRewarded =
      (await rewardedInWindow(tx, ref.inviterId, now)) < REFERRAL_REWARD.inviterLimit;
  }

  const { creditKind, amount } = REFERRAL_REWARD;
  await grant(tx, { userId: inviteeId, creditKind, amount, reason: 'referral' });
  if (inviterRewarded) {
    await grant(tx, { userId: ref.inviterId, creditKind, amount, reason: 'referral' });
  }
  await tx.update(referrals).set({ rewardedAt: now }).where(eq(referrals.inviteeId, inviteeId));
  await track(tx, inviteeId, 'referral_rewarded', {
    inviter_id: ref.inviterId,
    inviter_rewarded: inviterRewarded,
  });
  return { inviteeId, inviterId: ref.inviterId, inviterRewarded };
}

export const REFERRAL_SHARE_TEXT =
  'Дарю тебе расклад на три карты в Мурмантре. Это отрывной календарь: каждый день листок с картой, луной и приметой. Открой и оторви первый.';

/**
 * Имя подруги, чей подарок ждёт ещё не прошедшую онбординг: для строки «{Имя} дарит тебе расклад
 * на три карты» после первого листка. null: пришла сама, подарок уже выдан или подруга удалилась.
 */
export async function pendingGiftFrom(db: DbOrTx, inviteeId: number): Promise<string | null> {
  const [row] = await db
    .select({ displayName: users.displayName, firstName: users.firstName })
    .from(referrals)
    .innerJoin(users, eq(users.id, referrals.inviterId))
    .where(
      and(
        eq(referrals.inviteeId, inviteeId),
        isNull(referrals.rewardedAt),
        isNull(users.deletedAt),
      ),
    );
  if (!row) return null;
  return row.displayName ?? row.firstName;
}

/** `GET /referrals`: ссылка и счётчики пригласившей. */
export async function referralStats(
  db: DbOrTx,
  user: { id: number; refCode: string },
  miniAppLink: string,
  now: Date = new Date(),
): Promise<ReferralsResponse> {
  const [row] = await db
    .select({
      invited: sql<string>`count(*)`,
      rewarded: sql<string>`count(*) filter (where ${isNotNull(referrals.rewardedAt)})`,
      inWindow: sql<string>`count(*) filter (where ${referrals.rewardedAt} > ${windowStart(now).toISOString()}::timestamptz)`,
    })
    .from(referrals)
    .where(eq(referrals.inviterId, user.id));
  return {
    link: refLink(miniAppLink, user.refCode),
    share_text: REFERRAL_SHARE_TEXT,
    invited: Number(row?.invited ?? 0),
    rewarded: Number(row?.rewarded ?? 0),
    rewards_left: Math.max(0, REFERRAL_REWARD.inviterLimit - Number(row?.inWindow ?? 0)),
  };
}
