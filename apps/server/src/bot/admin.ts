import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import { users } from '../db/schema';
import type { Logger } from '../logger';

export type AdminDeps = {
  db: Db;
  /** ADMIN_TELEGRAM_IDS из конфига. */
  adminIds: readonly number[];
  api: { sendMessage(chatId: number, text: string): Promise<unknown> };
  logger: Logger;
};

/** Админ: id в ADMIN_TELEGRAM_IDS или users.is_admin. */
export async function isAdmin(
  db: Db,
  adminIds: readonly number[],
  userId: number,
): Promise<boolean> {
  if (adminIds.includes(userId)) return true;
  const [row] = await db
    .select({ isAdmin: users.isAdmin })
    .from(users)
    .where(eq(users.id, userId));
  return row?.isAdmin ?? false;
}

export async function listAdminIds(db: Db, adminIds: readonly number[]): Promise<number[]> {
  const rows = await db.select({ id: users.id }).from(users).where(eq(users.isAdmin, true));
  return [...new Set([...adminIds, ...rows.map((r) => r.id)])];
}

/**
 * Рассылает текст всем админам. Ошибка доставки одному админу (например, он не открывал чат с ботом)
 * не мешает остальным и не пробрасывается: алерт не должен ронять вызывающий код.
 * Возвращает число доставленных.
 */
export async function notifyAdmins(deps: AdminDeps, text: string): Promise<number> {
  const ids = await listAdminIds(deps.db, deps.adminIds);
  if (ids.length === 0) deps.logger.warn('notifyAdmins: нет ни одного админа');
  let sent = 0;
  for (const id of ids) {
    try {
      await deps.api.sendMessage(id, text);
      sent++;
    } catch (err) {
      deps.logger.warn({ adminId: id, err: err instanceof Error ? err.name : 'unknown' }, 'notifyAdmins: не доставлено');
    }
  }
  return sent;
}
