import type { DbOrTx } from '../../db/client';
import { events } from '../../db/schema';

/**
 * Имена событий из docs/business-processes.md раздел 4, которые пишет сервер.
 * В props только id, виды и коды: никаких текстов вопросов, имён и дат (CLAUDE.md, правило 4).
 */
export type ServerEventName =
  | 'reading_created'
  | 'reading_failed'
  | 'safety_refusal'
  | 'safety_crisis'
  | 'llm_fallback'
  | 'payment_succeeded'
  | 'payment_refunded'
  | 'admin_grant'
  | 'onboarding_completed'
  | 'referral_rewarded'
  | 'compat_invite_created'
  | 'compat_paired'
  | 'push_sent';

export async function recordEvent(
  db: DbOrTx,
  userId: number | null,
  name: ServerEventName,
  props: Record<string, string | number | boolean> = {},
): Promise<void> {
  await db.insert(events).values({ userId, name, props });
}
