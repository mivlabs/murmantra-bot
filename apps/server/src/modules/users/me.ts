import type { Me } from '@ezokot/contracts';
import type { DbOrTx } from '../../db/client';
import { getBalances } from '../credits/credits';
import { freeLimitsView, freeUsageToday } from '../readings/readings';
import { toMe, type User } from './users';

/** `GET /me`: профиль + балансы кредитов + бесплатные лимиты на сегодня. */
export async function getMeFull(db: DbOrTx, user: User, now: Date = new Date()): Promise<Me> {
  const [balances, usage] = await Promise.all([
    getBalances(db, user.id),
    freeUsageToday(db, user, now),
  ]);
  return { ...toMe(user), balances, limits: freeLimitsView(usage) };
}
