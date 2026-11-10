import type { Me } from '@ezokot/contracts';
import type { DbOrTx } from '../../db/client';
import { getCity } from '../cities/cities';
import { getBalances } from '../credits/credits';
import { freeLimitsView, freeUsageToday } from '../readings/readings';
import { toMe, type User } from './users';

/** `GET /me`: профиль + балансы кредитов + бесплатные лимиты на сегодня. */
export async function getMeFull(db: DbOrTx, user: User, now: Date = new Date()): Promise<Me> {
  const [balances, usage, city] = await Promise.all([
    getBalances(db, user.id),
    freeUsageToday(db, user, now),
    user.cityId === null ? Promise.resolve(null) : getCity(db, user.cityId),
  ]);
  return {
    ...toMe(user),
    balances,
    limits: freeLimitsView(usage),
    city: city
      ? { id: city.id, name_ru: city.nameRu, admin1_ru: city.admin1Ru, country: city.country }
      : null,
  };
}
