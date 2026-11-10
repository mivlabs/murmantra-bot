import type { OnboardingRequest, OnboardingResponse } from '@ezokot/contracts';
import type { Db } from '../../db/client';
import { acceptCompatStart, pairClaimedInvites } from '../compat/compat';
import { recordEvent } from '../events/events';
import { sendAll, type UserMessenger } from '../notify/messenger';
import { OPEN_APP_BUTTON, REFERRAL_INVITEE_GIFT, REFERRAL_INVITER_GIFT } from '../notify/texts';
import { rewardReferral } from '../referrals/referrals';
import { completeOnboardingTx, toMe, type User } from './users';

export interface OnboardDeps {
  db: Db;
  runner: { start(readingId: string): void };
  messenger?: UserMessenger;
  now?: () => Date;
}

/**
 * `POST /me/onboarding` (docs/business-processes.md 2.1 п. 4–5). Первый онбординг пишет событие
 * `onboarding_completed` и в той же транзакции выдаёт реферальную награду (идемпотентно, см.
 * referrals.ts). После коммита: ссылка совместимости из этого запуска (`compat_<code>`) и
 * занятые раньше invite превращаются в пары с тизером; сообщения бота про подарок.
 */
export async function onboard(
  deps: OnboardDeps,
  current: User,
  req: OnboardingRequest,
  startParam: string | null,
): Promise<OnboardingResponse> {
  const now = deps.now?.() ?? new Date();
  const { user, reward } = await deps.db.transaction(async (tx) => {
    const res = await completeOnboardingTx(tx, current.id, req, now);
    if (!res.first) return { user: res.user, reward: null };
    await recordEvent(tx, res.user.id, 'onboarding_completed');
    return { user: res.user, reward: await rewardReferral(tx, res.user.id, now) };
  });

  const start = await acceptCompatStart(deps, user, startParam);
  const claimed = await pairClaimedInvites(deps, user);
  const pairId = (start?.status === 'paired' ? start.pair_id : null) ?? claimed;

  if (reward) {
    const button = { text: OPEN_APP_BUTTON };
    await sendAll(deps.messenger, [
      { userId: reward.inviteeId, text: REFERRAL_INVITEE_GIFT, button },
      ...(reward.inviterRewarded
        ? [{ userId: reward.inviterId, text: REFERRAL_INVITER_GIFT, button }]
        : []),
    ]);
  }
  return { ...toMe(user), compat_pair_id: pairId };
}
