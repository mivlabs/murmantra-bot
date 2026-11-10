import { eq } from 'drizzle-orm';
import type { DbOrTx } from '../../db/client';
import { compatPairs, users } from '../../db/schema';
import { pairStartParam } from '../notify/links';
import type { UserMessenger } from '../notify/messenger';
import { COMPAT_FULL_OPENED, OPEN_PAIR_BUTTON } from '../notify/texts';
import { otherMember } from './compat';

/**
 * Полный разбор пары готов: второй участнице (не той, что купила) сообщение от бота с кнопкой
 * на экран пары. Ручная пара (второго человека нет в боте) и удалённый аккаунт пропускаются.
 * Вызывается один раз на успешную генерацию (хук runner `onDone`).
 */
export async function notifyPairFullOpened(
  deps: { db: DbOrTx; messenger: UserMessenger },
  row: { kind: string; pairId: string | null; userId: number },
): Promise<void> {
  if (row.kind !== 'compat_full' || !row.pairId) return;
  const [pair] = await deps.db
    .select({ userA: compatPairs.userA, userB: compatPairs.userB })
    .from(compatPairs)
    .where(eq(compatPairs.id, row.pairId));
  if (!pair) return;
  const other = otherMember(pair, row.userId);
  if (other === null) return;
  const [u] = await deps.db
    .select({ deletedAt: users.deletedAt })
    .from(users)
    .where(eq(users.id, other));
  if (!u || u.deletedAt) return;
  await deps.messenger.send(other, COMPAT_FULL_OPENED, {
    text: OPEN_PAIR_BUTTON,
    startParam: pairStartParam(row.pairId),
  });
}
